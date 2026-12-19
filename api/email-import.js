import { Redis } from '@upstash/redis';
import { isAuthed } from './_auth.js';
import { runNormalize, canonSupplier, loadCatalog } from './_normalize.js';
import { runStatementsAuto } from './_statements.js';
import { hdBatch } from './_hdref.js';
// Recherche Home Depot de tout le catalogue ARRÊTÉE (demande de Bibe, 19 déc. 2026: quota CPU Vercel à 90 %). Remettre à false pour relancer.
const HD_PAUSED = true;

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
const IMPORT_LOCK_KEY = 'plombinvoice_import_lock_v1';
const TOKEN_KEY = 'google_gmail_refresh_token';
const DONE_KEY = 'email_import_done_v1';
const ITEMS_DONE_KEY = 'supplier_items_done_v1';
const SUP_INDEX_KEY = 'plombinvoice_supplier_index_v1';
const supItemsKey = (slug) => `plombinvoice_supplier_items_v1_${slug}`;
const CATEGORIES = ['Matériaux', 'Outils', "Location d'équipement", 'Essence / véhicule', 'Sous-traitance', 'Autre'];
const SENDERS = (process.env.SUPPLIER_SENDERS || 'mainmateriaux@gmail.com,nobleqc.ca,deschenes.ca,emcoltd.com,suttonplumbing.ca,wolseley,homedepot,outilspierreberger.com,pierreberger,pierre-berger')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const TIME_BUDGET_MS = 20000;
let PDF_TIMEOUT_MS = 30000;
let PDF_MODEL = 'claude-sonnet-5-5';
const MAX_PDF_BYTES = 8 * 1024 * 1024;

const toNum = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.').replace(/[^0-9.-]/g, ''));
  return isNaN(n) ? 0 : n;
};

const slugOf = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'inconnu';
const normText = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Ajoute les lignes de factures au catalogue fournisseur (un fichier Redis par fournisseur)
async function saveItems(batches) {
  const bySupplier = {};
  for (const b of batches) (bySupplier[b.supplier] = bySupplier[b.supplier] || []).push(b);
  const sIndex = (await redis.get(SUP_INDEX_KEY)) || {};
  for (const [supplier, list] of Object.entries(bySupplier)) {
    const slug = slugOf(supplier);
    const items = (await redis.get(supItemsKey(slug))) || [];
    const map = new Map(items.map((it) => [it.k, it]));
    for (const b of list) {
      for (const l of b.lines) {
        const code = String(l.code || '').trim();
        const desc = String(l.description || '').trim().slice(0, 140);
        if (!desc && !code) continue;
        let price = toNum(l.unitPrice);
        const qty = toNum(l.quantity) || 1;
        const lt = toNum(l.lineTotal);
        // Le total de la ligne fait foi: prix par douzaine/centaine ou prix mal lu -> total ÷ quantité
        if (lt && qty > 0) {
          const per = lt / qty;
          if (!price || Math.abs(price - per) / per > 0.03) price = +per.toFixed(4);
        }
        if (!price) continue;
        const k = code ? 'c:' + normText(code).replace(/ /g, '') : 'd:' + normText(desc).slice(0, 60);
        const it = map.get(k) || { k, c: code, d: desc, u: '', p: 0, dt: '', n: 0, h: [] };
        if (it.pd > 1) price = +(price / it.pd).toFixed(4); // correction d'unité faite par Bibe (ex.: prix facturé par 100 pi)
        if (it.pm > 1) price = +(price * it.pm).toFixed(4); // prix au pied → prix de la longueur (ex. × 12)
        it.n += 1;
        if (!it.c && code) it.c = code;
        if (desc && (!it.d || desc.length > it.d.length)) it.d = desc;
        if (l.unit) it.u = String(l.unit).slice(0, 12);
        it.h = [[b.date, +price.toFixed(4), qty, b.invoiceNumber || ''], ...it.h].sort((a, c) => (a[0] < c[0] ? 1 : -1)).slice(0, 10);
        if (!it.dt || b.date >= it.dt) { it.dt = b.date; it.p = +price.toFixed(4); }
        map.set(k, it);
      }
    }
    const out = [...map.values()];
    await redis.set(supItemsKey(slug), out);
    sIndex[slug] = { name: supplier, count: out.length };
  }
  await redis.set(SUP_INDEX_KEY, sIndex);
}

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
  "dueDate": date d'échéance de paiement "YYYY-MM-DD" si indiquée (ou calculée avec les termes, ex: Net 30 = date de facture + 30 jours), sinon "",
  "terms": termes de paiement courts (ex: "Net 30") ou "",
  "subtotal": nombre ou null,
  "tps": nombre ou null,
  "tvq": nombre ou null,
  "total": total avec taxes (nombre) ou null,
  "category": une de ${JSON.stringify(CATEGORIES)},
  "notes": courte description (max 80 caractères),
  "lines": tableau des lignes d'items facturés (produits ou services seulement, PAS les taxes ni les sous-totaux): [{"code": code/SKU de l'article ou "", "description": description, "quantity": nombre, "unit": unité (ex: "ea","pi","m") ou "", "unitPrice": prix pour UNE seule unité avant taxes (nombre; si la facture donne un prix par douzaine, centaine ou boîte, ou si quantité × prix ≠ total de la ligne, calcule total de la ligne ÷ quantité), "lineTotal": total de la ligne (nombre)}]
}
Fournisseurs déjà connus: ${JSON.stringify(knownSuppliers)}. Si c'est le même, réutilise EXACTEMENT le même nom.
N'invente jamais un chiffre: mets null si tu ne le vois pas.`;

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), PDF_TIMEOUT_MS);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    signal: ctl.signal,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: PDF_MODEL,
      max_tokens: 8000,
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
  clearTimeout(timer);
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
  const raw = (d.content || []).map((i) => i.text || '').join('');
  return JSON.parse(raw.replace(/```json|```/g, '').trim());
}

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.authorization || '';
  const ok = (secret && (auth === 'Bearer ' + secret || (req.query && req.query.key === secret))) || isAuthed(req); // cron / lien secret, ou session de l'app (bouton « Actualiser » dans Achats)
  if (!ok) return res.status(401).json({ error: 'Non autorisé (CRON_SECRET requis)' });

  const started = Date.now();
  PDF_MODEL = req.query && req.query.slow ? 'claude-haiku-4-5-20251001' : 'claude-sonnet-5-5'; // mode lent: modèle plus rapide pour les très longues factures
  PDF_TIMEOUT_MS = req.query && req.query.slow ? 52000 : 30000; // ?slow=1: un seul gros PDF à la fois
  const summary = { scanned: 0, added: 0, skipped: 0, errors: [], leftover: 0 };

  // Prix de référence Home Depot de tout le catalogue: ?hdall=1&chain=1 (se relance seul jusqu'à la fin).
  // Lancé par le bouton de l'onglet 🏠 Home Depot et chaque soir par la chaîne normalize (ne fait que les prix absents ou vieux de 30 jours).
  if (req.query && req.query.hdall) {
    if (HD_PAUSED) return res.status(200).json({ hd: true, paused: true });
    try {
      const n = (parseInt(req.query.n, 10) || 0) + 1;
      const lock = await redis.set('plombinvoice_hd_lock_v1', String(Date.now()), { nx: true, ex: 65 });
      if (!lock && !req.query.n) return res.status(200).json({ hd: true, busy: true });
      const r = await hdBatch(redis, await loadCatalog(redis));
      await redis.set('plombinvoice_hd_status_v1', { ...r, pass: n, at: new Date().toISOString(), running: r.remaining > 0 && r.done > 0 && n < 200 });
      let chained = false;
      if (req.query.chain && r.remaining > 0 && r.done > 0 && n < 200 && secret) {
        await redis.del('plombinvoice_hd_lock_v1');
        const c = new AbortController();
        setTimeout(() => c.abort(), 2500);
        await fetch(`https://${req.headers.host}/api/email-import?hdall=1&chain=1&n=${n}`, { headers: { Authorization: 'Bearer ' + secret }, signal: c.signal }).catch(() => {});
        chained = true;
      } else await redis.del('plombinvoice_hd_lock_v1');
      return res.status(200).json({ hd: true, pass: n, ...r, chained });
    } catch (e) {
      console.error('hdall error:', e);
      try { await redis.del('plombinvoice_hd_lock_v1'); } catch (x) { /* ignore */ }
      return res.status(500).json({ error: e.message });
    }
  }

  // Mode catalogue: ?normalize=1 donne un nom standard à chaque item (se relance seul avec chain=1)
  if (req.query && req.query.normalize) {
    try {
      const n = (parseInt(req.query.n, 10) || 0) + 1;
      // Le 4 de chaque mois (Toronto; les relevés des fournisseurs arrivent le 2–3): vérifie les états de compte → factures payées.
      // Les jours 5 à 7 = reprise si le passage du 4 n'a pas fini. Une seule fois par mois.
      if (n === 1 && req.query.chain && !req.query.auto) {
        try {
          const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
          const dd = +today.slice(8);
          const force = req.query.statements === 'force';
          if (force || (dd >= 4 && dd <= 7)) {
            const mk = 'plombinvoice_statements_cron_' + today.slice(0, 7);
            if (force || !(await redis.get(mk))) {
              const rep = await runStatementsAuto(redis, started, 55000);
              if (rep.finished) await redis.set(mk, today, { ex: 40 * 86400 });
              console.log('statements:', JSON.stringify({ paid: rep.paid, n: rep.suppliers.length, errors: rep.errors }));
            }
          }
        } catch (e) { console.error('statements error:', e.message); }
      }
      if (n === 1 && req.query.chain && !req.query.auto && secret && !HD_PAUSED) {
        // Prix Home Depot: chaîne séparée (ne cherche que les prix absents ou vieux de 30 jours)
        const c = new AbortController();
        setTimeout(() => c.abort(), 2500);
        await fetch(`https://${req.headers.host}/api/email-import?hdall=1&chain=1`, { headers: { Authorization: 'Bearer ' + secret }, signal: c.signal }).catch(() => {});
      }
      const r = await runNormalize(redis, started);
      let chained = false;
      if (req.query.chain && !req.query.auto && !r.busy && r.remaining > 0 && r.processed > 0 && n < 8 && secret) { /* 8 passages max par soir (avant 80): économise le CPU Vercel, le reste continue le lendemain */
        // Relance du prochain passage depuis le serveur: aucun onglet à garder ouvert
        const url = `https://${req.headers.host}/api/email-import?normalize=1&chain=1&n=${n}`;
        const c = new AbortController();
        setTimeout(() => c.abort(), 2500);
        await fetch(url, { headers: { Authorization: 'Bearer ' + secret }, signal: c.signal }).catch(() => {});
        chained = true;
      }
      if (req.query.auto) {
        const u = new URL(req.url, 'https://x.local');
        u.searchParams.set('n', String(n));
        const again = r.remaining !== 0 && (r.busy || r.processed > 0) && n < 120;
        const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${again ? `<meta http-equiv="refresh" content="${r.busy ? 8 : 1};url=${esc(u.pathname + u.search)}">` : ''}<title>Catalogue</title></head><body style="font-family:system-ui;padding:24px;max-width:560px;margin:auto"><h2>${again ? '⏳ Normalisation des noms…' : r.remaining === 0 ? '✅ Terminé' : '⚠️ Arrêté'}</h2><p>Passage ${n} : ${r.processed || 0} items nommés.</p><p><b>Reste : ${r.remaining < 0 ? '…' : r.remaining}</b></p>${r.errors && r.errors.length ? `<p style="color:#b45309">Erreurs : ${esc(r.errors.join(' | ')).slice(0, 400)}</p>` : ''}</body></html>`);
      }
      return res.status(200).json({ normalize: true, pass: n, ...r, chained });
    } catch (e) {
      console.error('normalize error:', e);
      return res.status(500).json({ error: e.message });
    }
  }

  // Diagnostic: ?diag=<mot d'expéditeur> liste les courriels trouvés (pièces jointes, déjà traités ou non, reçus créés)
  if (req.query && req.query.diag) {
    try {
      const token = await getAccessToken();
      const w = String(req.query.diag).replace(/[^a-zA-Z0-9@._-]/g, '');
      const days = Math.min(365, Math.max(1, parseInt(req.query.days, 10) || 120));
      const list = await gmail(token, 'messages?maxResults=40&q=' + encodeURIComponent(`from:(${w}) newer_than:${days}d`));
      const done = new Set((await redis.smembers(DONE_KEY)) || []);
      const index = (await redis.get(INDEX_KEY)) || [];
      const rows = [];
      for (const m of list.messages || []) {
        const msg = await gmail(token, 'messages/' + m.id + '?format=full');
        const atts = [];
        const walk = (p) => { if (!p) return; if (p.filename) atts.push({ name: p.filename, type: p.mimeType, size: p.body && p.body.size, att: !!(p.body && p.body.attachmentId) }); (p.parts || []).forEach(walk); };
        walk(msg.payload);
        rows.push({ id: m.id, date: new Date(Number(msg.internalDate)).toISOString().slice(0, 10), from: header(msg, 'From'), subject: header(msg, 'Subject'), attachments: atts, done: done.has(m.id), receipts: index.filter((r) => r.gmailMessageId === m.id).map((r) => ({ n: r.invoiceNumber, total: r.total, status: r.status })) });
      }
      return res.status(200).json({ query: `from:(${w})`, senders: SENDERS, total: rows.length, rows });
    } catch (e) { return res.status(500).json({ error: e.message }); }
  }

  let lockHeld = false;
  try {
    // Un seul import à la fois (cron + bouton « Actualiser » en même temps = factures en double)
    lockHeld = !!(await redis.set(IMPORT_LOCK_KEY, String(started), { nx: true, ex: 120 }));
    if (!lockHeld) return res.status(200).json({ ...summary, busy: true });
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

    if (req.query && req.query.rebuild) {
      // Repart de zéro pour le catalogue seulement (les reçus ne sont pas touchés)
      const idx = (await redis.get(SUP_INDEX_KEY)) || {};
      for (const slug of Object.keys(idx)) await redis.del(supItemsKey(slug));
      await redis.del(SUP_INDEX_KEY);
      await redis.del(ITEMS_DONE_KEY);
    }
    const done = new Set((await redis.smembers(DONE_KEY)) || []);
    const itemsDone = new Set((await redis.smembers(ITEMS_DONE_KEY)) || []);
    const todo = ids.filter((id) => !done.has(id) || !itemsDone.has(id));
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
    const itemBatches = [];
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
            const supplierName = canonSupplier((read.supplier || '').trim()) || 'Fournisseur inconnu';
            const msgDate = new Date(Number(msg.internalDate)).toISOString().slice(0, 10);
            const invDate = /^\d{4}-\d{2}-\d{2}$/.test(read.date || '') ? read.date : msgDate;
            if (!itemsDone.has(id) && Array.isArray(read.lines) && read.lines.length) {
              itemBatches.push({ supplier: supplierName, date: invDate, invoiceNumber: read.invoiceNumber || '', lines: read.lines });
            }
            if (done.has(id)) continue;
            const cand = {
              supplier: canonSupplier((read.supplier || '').trim()) || 'Fournisseur inconnu',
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
              dueDate: /^\d{4}-\d{2}-\d{2}$/.test(read.dueDate || '') ? read.dueDate : '',
              terms: String(read.terms || '').slice(0, 30),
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
    await Promise.all((req.query && req.query.slow ? [worker()] : [worker(), worker(), worker(), worker(), worker()]));

    let addedFinal = 0;
    if (added.length) {
      const fresh = (await redis.get(INDEX_KEY)) || [];
      // L'id d'un reçu courriel contient la fin de l'id de la pièce jointe, qui change à chaque lecture du courriel:
      // la vraie clé = même courriel + même n° de facture + même total
      const keyOf = (r) => (r.gmailMessageId ? r.gmailMessageId + '|' + String(r.invoiceNumber || '').trim() + '|' + toNum(r.total).toFixed(2) : 'id:' + r.id);
      const have = new Set(fresh.map(keyOf));
      const toAdd = added.filter((a) => !have.has(keyOf(a)) && have.add(keyOf(a))); // jamais deux fois le même reçu
      addedFinal = toAdd.length;
      if (toAdd.length) await redis.set(INDEX_KEY, [...toAdd, ...fresh]);
    }
    if (itemBatches.length) await saveItems(itemBatches);
    if (finished.length) {
      await redis.sadd(DONE_KEY, ...finished);
      await redis.sadd(ITEMS_DONE_KEY, ...finished);
    }

    summary.added = addedFinal;
    summary.leftover = queue.length;
    if (req.query && req.query.auto) {
      // Page qui se recharge toute seule tant qu'il reste des factures (max 40 passages)
      const n = (parseInt(req.query.n, 10) || 0) + 1;
      const u = new URL(req.url, 'https://x.local');
      u.searchParams.delete('rebuild'); // le nettoyage ne doit se faire qu'au premier passage
      u.searchParams.set('n', String(n));
      let next = u.pathname + u.search;
      const finishedAll = summary.leftover === 0 && summary.errors.length === 0;
      if (finishedAll) {
        const v = new URL(req.url, 'https://x.local');
        ['since', 'rebuild', 'n', 'days', 'slow'].forEach((k) => v.searchParams.delete(k));
        v.searchParams.set('normalize', '1');
        v.searchParams.set('auto', '1');
        next = v.pathname + v.search;
      }
      const billing = summary.errors.some((e) => /credit balance|billing/i.test(e));
      const slowRetry = !!req.query.slow && summary.errors.length > 0 && summary.scanned > 0 && n < 8;
      const again = !billing && ((summary.leftover > 0 && summary.scanned > 0 && n < 40) || (finishedAll && n < 40) || slowRetry);
      const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${again ? `<meta http-equiv="refresh" content="1;url=${esc(next)}">` : ''}<title>Import</title></head><body style="font-family:system-ui;padding:24px;max-width:560px;margin:auto"><h2>${again ? '⏳ Lecture en cours…' : summary.leftover === 0 && summary.errors.length === 0 ? '✅ Terminé' : '⚠️ Arrêté — ' + summary.errors.length + ' erreur(s)'}</h2><p>Passage ${n} : ${summary.scanned} courriels lus, ${summary.added} factures ajoutées.</p><p><b>Reste à lire : ${summary.leftover}</b></p>${summary.errors.length ? `<p style="color:#b45309">Erreurs (réessayées au prochain passage) : ${summary.errors.length}<br>${esc(summary.errors.join(' | ')).slice(0, 600)}</p>` : ''}${again ? '<p>Ne ferme pas cette page, elle se recharge toute seule.</p>' : ''}</body></html>`);
    }
    return res.status(200).json(summary);
  } catch (e) {
    console.error('email-import error:', e);
    return res.status(500).json({ error: e.message, ...summary });
  } finally {
    if (lockHeld) { try { await redis.del(IMPORT_LOCK_KEY); } catch (e) { /* expire seul après 2 min */ } }
  }
}
