import { Redis } from '@upstash/redis';

// Vérifie Gmail (lecture seule) tous les 2 jours, lit les factures PDF des fournisseurs
// et les ajoute dans l'onglet Achats avec le statut « à vérifier ».
// Déclenché par le cron de vercel.json (Vercel envoie Authorization: Bearer CRON_SECRET)
// ou à la main: /api/email-import?key=<CRON_SECRET>

export const config = { maxDuration: 60 };

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

const INDEX_KEY = 'plombinvoice_receipts_v1';
const TOKEN_KEY = 'google_gmail_refresh_token';
const DONE_KEY = 'email_import_done_v1';
const CATEGORIES = ['Matériaux', 'Outils', "Location d'équipement", 'Essence / véhicule', 'Sous-traitance', 'Autre'];
const SENDERS = (process.env.SUPPLIER_SENDERS || 'mainmateriaux@gmail.com,nobleqc.ca,deschenes.ca,emcoltd.com,suttonplumbing.ca,wolseley')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const TIME_BUDGET_MS = 48000;
const MAX_PDF_BYTES = 8 * 1024 * 1024;

const toNum = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.').replace(/[^0-9.-]/g, ''));
  return isNaN(n) ? 0 : n;
};

async function getAccessToken() {
  const refresh = await redis.get(TOKEN_KEY);
  if (!refresh) throw new Error('Gmail non connecté: ouvre /api/google-auth une fois.');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }).toString(),
  });
  const d = await r.json();
  if (!d.access_token) throw new Error('Jeton Google refusé: ' + (d.error_description || d.error));
  return d.access_token;
}

async function gmail(token, path) {
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, {
    headers: { Authorization: 'Bearer ' + token },
  });
  if (!r.ok) throw new Error('Gmail ' + r.status + ' ' + path.slice(0, 40));
  return r.json();
}

function findPdfParts(part, out = []) {
  if (!part) return out;
  if (part.filename && /\.pdf$/i.test(part.filename) && part.body && part.body.attachmentId) out.push(part);
  (part.parts || []).forEach((p) => findPdfParts(p, out));
  return out;
}

const header = (msg, name) =>
  ((msg.payload.headers || []).find((h) => h.name.toLowerCase() === name.toLowerCase()) || {}).value || '';

async function readInvoicePdf(base64Pdf, knownSuppliers) {
  const prompt = `Tu lis un PDF reçu par courriel d'un fournisseur d'un entrepreneur plombier au Québec.
Retourne UNIQUEMENT un objet JSON (sans texte autour, sans backticks):
{
  "isInvoice": true si c'est une facture ou un reçu payable/payé (false pour soumission, relevé de compte, bon de livraison, catalogue, etc.),
  "supplier": nom court du fournisseur (ex: "Wolseley", "Emco", "Noble", "Deschênes"),
  "date": "YYYY-MM-DD" ou "",
  "invoiceNumber": numéro de facture ou "",
  "subtotal": nombre ou null,
  "tps": nombre ou null,
  "tvq": nombre ou null,
  "total": total avec taxes (nombre) ou null,
  "category": une de ${JSON.stringify(CATEGORIES)},
  "notes": courte description (max 80 caractères)
}
Fournisseurs déjà connus: ${JSON.stringify(knownSuppliers)}. Si c'est le même, réutilise EXACTEMENT le même nom.
N'invente jamais un chiffre: mets null si tu ne le vois pas.`;

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-5',
      max_tokens: 800,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64Pdf } },
            { type: 'text', text: prompt },
          ],
        },
      ],
    }),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
  const raw = (d.content || []).map((i) => i.text || '').join('');
  return JSON.parse(raw.replace(/```json|```/g, '').trim());
}

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.authorization || '';
  const ok = secret && (auth === 'Bearer ' + secret || (req.query && req.query.key === secret));
  if (!ok) return res.status(401).json({ error: 'Non autorisé (CRON_SECRET requis)' });

  const started = Date.now();
  const summary = { scanned: 0, added: 0, skipped: 0, errors: [], leftover: 0 };

  try {
    const token = await getAccessToken();
    const since = req.query && /^\d{4}\/\d{2}\/\d{2}$/.test(req.query.since || '') ? req.query.since : '';
    const days = Math.min(90, Math.max(1, parseInt(req.query && req.query.days, 10) || 7));
    const range = since ? `after:${since}` : `newer_than:${days}d`;
    const q = `from:(${SENDERS.join(' OR ')}) has:attachment filename:pdf ${range}`;
    const ids = [];
    let pageToken = '';
    do {
      const list = await gmail(token, 'messages?maxResults=100&q=' + encodeURIComponent(q) + (pageToken ? '&pageToken=' + pageToken : ''));
      ids.push(...(list.messages || []).map((m) => m.id));
      pageToken = list.nextPageToken || '';
    } while (pageToken && ids.length < 600);

    const done = new Set((await redis.smembers(DONE_KEY)) || []);
    const todo = ids.filter((id) => !done.has(id));
    const index = (await redis.get(INDEX_KEY)) || [];
    const known = [...new Set(index.map((r) => r.supplier).filter(Boolean))].slice(0, 60);
    const isDup = (c) =>
      index.some(
        (r) =>
          r.supplier.toLowerCase() === c.supplier.toLowerCase() &&
          ((c.invoiceNumber && r.invoiceNumber === c.invoiceNumber) ||
            (r.date === c.date && Math.abs(toNum(r.total) - c.total) < 0.01))
      );

    const added = [];
    const finished = [];
    const queue = [...todo];

    const worker = async () => {
      while (queue.length && Date.now() - started < TIME_BUDGET_MS) {
        const id = queue.shift();
        summary.scanned++;
        try {
          const msg = await gmail(token, 'messages/' + id + '?format=full');
          const pdfs = findPdfParts(msg.payload);
          for (const part of pdfs) {
            if (part.body.size > MAX_PDF_BYTES) continue;
            const att = await gmail(token, `messages/${id}/attachments/${part.body.attachmentId}`);
            const b64 = att.data.replace(/-/g, '+').replace(/_/g, '/');
            const read = await readInvoicePdf(b64, known);
            if (!read.isInvoice) { summary.skipped++; continue; }
            const cand = {
              supplier: (read.supplier || '').trim() || 'Fournisseur inconnu',
              date: /^\d{4}-\d{2}-\d{2}$/.test(read.date || '') ? read.date : new Date(Number(msg.internalDate)).toISOString().slice(0, 10),
              invoiceNumber: read.invoiceNumber || '',
              total: toNum(read.total),
            };
            if (isDup(cand) || added.some((a) => a.supplier === cand.supplier && a.invoiceNumber && a.invoiceNumber === cand.invoiceNumber)) {
              summary.skipped++;
              continue;
            }
            let total = toNum(read.total);
            const subtotal = toNum(read.subtotal);
            const tps = toNum(read.tps);
            const tvq = toNum(read.tvq);
            if (!total && subtotal) total = +(subtotal + tps + tvq).toFixed(2);
            added.push({
              id: 'e_' + id + '_' + part.body.attachmentId.slice(-6),
              status: 'pending',
              source: 'email',
              gmailMessageId: id,
              gmailFrom: header(msg, 'From'),
              gmailSubject: header(msg, 'Subject'),
              supplier: cand.supplier,
              date: cand.date,
              invoiceNumber: cand.invoiceNumber,
              subtotal,
              tps,
              tvq,
              total,
              category: CATEGORIES.includes(read.category) ? read.category : 'Autre',
              notes: read.notes || '',
              createdAt: new Date().toISOString(),
            });
          }
          finished.push(id);
        } catch (e) {
          summary.errors.push(id + ': ' + e.message); // pas marqué « fait »: réessayé au prochain passage
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);

    if (added.length) {
      const fresh = (await redis.get(INDEX_KEY)) || [];
      await redis.set(INDEX_KEY, [...added, ...fresh]);
    }
    if (finished.length) await redis.sadd(DONE_KEY, ...finished);

    summary.added = added.length;
    summary.leftover = queue.length;
    return res.status(200).json(summary);
  } catch (e) {
    console.error('email-import error:', e);
    return res.status(500).json({ error: e.message, ...summary });
  }
}
