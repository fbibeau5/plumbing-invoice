// Finances: ventes (courriels Sage), relevés bancaires et Visa (PDF téléversés), données du tableau de bord.
// Appelé par api/catalog-data.js (?fin=1), donc protégé par requireAuth. Aucune donnée financière n'est dans le code.
// Redis (compact): ventes { f, d, cl, s, tp, tq, tt, mo, ma, h (heures-plombier), hq (heures facturées) }  ·  banque { d, t, a }  ·  visa { d, t, a, k }
const SALES_KEY = 'plombinvoice_fin_sales_v1';
const BANK_KEY = 'plombinvoice_fin_bank_v1';
const VISA_KEY = 'plombinvoice_fin_visa_v1';
const META_KEY = 'plombinvoice_fin_meta_v1'; // { cheque:[mois], visa:[mois], balance:{cheque,marge}, salesDone:[ids], salesAt, reminded:[clés] }
const VENTES_TOKEN_KEY = 'google_gmail_refresh_token_ventes';
const MODEL = 'claude-sonnet-5-5';
const TIME_BUDGET_MS = 42000;

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const num = (x) => { const n = parseFloat(String(x ?? '').replace(',', '.').replace(/[^0-9.-]/g, '')); return Number.isFinite(n) ? n : 0; };
const r2 = (n) => Math.round(n * 100) / 100;
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

// ── Catégories (recalculées à la lecture: changer une règle corrige tout l'historique) ─────────────
export function catBank(desc, amt) {
  const d = norm(desc);
  if (amt > 0) {
    if (/marge de credit|marge visa/.test(d)) return 'marge';
    if (/revenu quebec|agence du revenu|remboursement.*(tps|tvq)|gouvernement/.test(d)) return 'remb_taxes';
    return 'client';
  }
  if (/visa/.test(d)) return 'visa';
  if (/tps-tvq|tps tvq|rapport t/.test(d)) return 'taxes';
  if (/remise gouvernementale|\bdas\b/.test(d)) return 'retenues';
  if (/commission const/.test(d)) return 'ccq';
  if (/rbc loan|\bpret\b/.test(d)) return 'pret';
  if (/assurance|cooperators|insurance/.test(d)) return 'assurance';
  if (/loyer|bail/.test(d)) return 'loyer';
  if (/virement.*eop|francis godin/.test(d)) return 'paie';
  if (/emco|noble|main mat|wolseley|desch|materiaux|sutton/.test(d)) return 'fournisseur';
  if (/rona|canac|home depot|canadian tire|bmr|hemming|gregoire|pierre berger|acrylibain|quincaillerie/.test(d)) return 'comptoir';
  if (/pneus|essence|petro|shell|esso|ultramar|couche|garage|saaq|mecanique|concession/.test(d)) return 'vehicule';
  return 'autre';
}

export function catVisa(desc, amt) {
  const d = norm(desc);
  if (/avance de fonds/.test(d)) return 'marge';
  if (/^paiement|paiement caisse|payment/.test(d)) return 'paiement';
  if (/^frais|interet/.test(d)) return 'frais';
  if (/rona|canac|home depot|bmr|quincaillerie|ferr a|emco|noble|wolseley|desch|pierre berger|hemming|plomberie|matco|agua|materiaux/.test(d)) return 'materiel';
  if (/petro|esso|ultramar|couche-tard|couche tard|shell|irving|pioneer|depanneur|proxi|sonic/.test(d)) return 'essence';
  if (/pneus|concession|mecanique|garage|saaq|tecman/.test(d)) return 'vehicule';
  if (/sage|google|bell |securitas|mini-entrepots|cmmtq|workspace/.test(d)) return 'abonnements';
  if (/restaurant|tim hortons|mcdonald|subway|a&w|pizza|cafe/.test(d)) return 'repas';
  return 'autre';
}

const withCats = (bank, visa) => ({
  bank: bank.map((t) => ({ ...t, c: catBank(t.t, t.a) })),
  visa: visa.map((t) => ({ ...t, c: catVisa(t.t, t.a) })),
});

// ── Fusion sans doublons: même (date, montant, texte) = même ligne; on compte les occurrences ──────
const baseKey = (t) => `${t.d}|${t.a}|${norm(t.t).slice(0, 30)}|${t.k || ''}`;
function mergeTx(existing, incoming) {
  const have = new Map();
  existing.forEach((t) => have.set(baseKey(t), (have.get(baseKey(t)) || 0) + 1));
  const seen = new Map();
  const out = [...existing];
  let added = 0;
  for (const t of incoming) {
    const k = baseKey(t);
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    if (n > (have.get(k) || 0)) { out.push(t); added++; }
  }
  out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  return { out, added };
}
const cleanBank = (t) => ({ d: String(t.d), t: String(t.t || '').slice(0, 90), a: r2(num(t.a)) });
const cleanVisa = (t) => ({ d: String(t.d), t: String(t.t || '').slice(0, 90), a: r2(num(t.a)), k: String(t.k || '').slice(-4) });
const SKIP_VISA = /^(francis godin|felix bibeau|total|solde|sous-total)/i;

// ── Appels Claude (PDF) ───────────────────────────────────────────────────────────────────────────
async function askClaude(base64Pdf, prompt, timeoutMs = 50000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      signal: ctl.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 12000,
        messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64Pdf } }, { type: 'text', text: prompt }] }],
      }),
    });
    const d = await r.json();
    if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
    const raw = (d.content || []).map((i) => i.text || '').join('');
    return JSON.parse(raw.replace(/```json|```/g, '').trim());
  } finally { clearTimeout(timer); }
}

const STATEMENT_PROMPT = `Tu lis un relevé Desjardins en PDF d'une entreprise de plomberie au Québec: soit un compte chèques, soit une carte Visa / marge de crédit.
Retourne UNIQUEMENT un objet JSON (sans texte autour, sans backticks):
{
  "type": "cheque" ou "visa",
  "account": "4 derniers chiffres du compte principal",
  "periodStart": "YYYY-MM-DD", "periodEnd": "YYYY-MM-DD",
  "closingBalance": solde de fermeture (chèques) OU solde de la marge de crédit/Visa à la fin (nombre positif), sinon null,
  "creditLimit": limite de crédit si indiquée, sinon null,
  "transactions": [{"date": "YYYY-MM-DD", "description": "texte complet de la ligne", "amount": nombre, "card": "4 derniers chiffres de la carte ou du compte pour Visa, sinon \\"\\""}]
}
Signes: compte chèques → dépôt/entrée = nombre positif, retrait/sortie = négatif. Visa → achat, frais, intérêts, avance de fonds = positif; paiement ou crédit = négatif.
Déduis l'année avec la période du relevé. Ne mets PAS les lignes de solde, de totaux, ni les sous-totaux par titulaire de carte. N'invente jamais un chiffre ou une ligne.`;

async function importStatement(redis, body) {
  if (!body.pdf) return { status: 400, json: { error: 'PDF manquant' } };
  if (!process.env.ANTHROPIC_API_KEY) return { status: 500, json: { error: 'ANTHROPIC_API_KEY manquante dans Vercel' } };
  const x = await askClaude(String(body.pdf), STATEMENT_PROMPT);
  const txs = (Array.isArray(x.transactions) ? x.transactions : []).filter((t) => isDate(t.date) && Number.isFinite(num(t.amount)));
  if (!txs.length || !isDate(x.periodEnd)) return { status: 422, json: { error: "Je n'ai pas pu lire ce relevé (aucune transaction trouvée)." } };
  const meta = (await redis.get(META_KEY)) || {};
  const month = x.periodEnd.slice(0, 7);
  let added;
  if (x.type === 'visa') {
    const cur = (await redis.get(VISA_KEY)) || [];
    const inc = txs.filter((t) => !SKIP_VISA.test(String(t.description || '').trim())).map((t) => cleanVisa({ d: t.date, t: t.description, a: t.amount, k: t.card }));
    const m = mergeTx(cur, inc);
    await redis.set(VISA_KEY, m.out);
    added = m.added;
    meta.visa = [...new Set([...(meta.visa || []), month])].sort();
    if (x.closingBalance != null) meta.balance = { ...(meta.balance || {}), marge: { date: x.periodEnd, amt: num(x.closingBalance), limit: num(x.creditLimit) || (meta.balance && meta.balance.marge && meta.balance.marge.limit) || 70000 } };
  } else {
    const cur = (await redis.get(BANK_KEY)) || [];
    const m = mergeTx(cur, txs.map((t) => cleanBank({ d: t.date, t: t.description, a: t.amount })));
    await redis.set(BANK_KEY, m.out);
    added = m.added;
    meta.cheque = [...new Set([...(meta.cheque || []), month])].sort();
    const old = meta.balance && meta.balance.cheque;
    if (x.closingBalance != null && (!old || x.periodEnd >= old.date)) meta.balance = { ...(meta.balance || {}), cheque: { date: x.periodEnd, amt: num(x.closingBalance) } };
  }
  await redis.set(META_KEY, meta);
  return { status: 200, json: { ok: true, type: x.type, month, read: txs.length, added, name: body.name || '' } };
}

// ── Ventes: courriels Sage (boîte service.plomberierevolution@gmail.com) ───────────────────────────
const LAB = /plombier|[ée]quipe|appel de service|d[ée]placement|inspection|d[ée]mo\b|takeoff|take-off|main[- ]d|heure/i;
const MATWORD = /mat[ée]ri/i;
// h = heures-plombier (une heure facturée à 200 $/h ou plus = 2 plombiers = 2 heures-plombier), hq = heures facturées
function splitLines(lines, sub) {
  let mo = 0, hq = 0, hp = 0;
  for (const l of lines) {
    const q = num(l.quantity), p = num(l.unitPrice), a = num(l.amount);
    const labour = LAB.test(l.description || '') || (q !== 1 && p >= 40 && !MATWORD.test(l.description || ''));
    if (labour) { mo += a; if (p >= 40) { hq += q; hp += q * (p >= 200 ? 2 : 1); } }
  }
  mo = r2(mo);
  return { mo, ma: r2(sub - mo), h: r2(hp), hq: r2(hq) };
}

const SALES_PROMPT = `Tu lis une facture de vente PDF (Sage) de Plomberie Révolution. Retourne UNIQUEMENT un objet JSON (sans backticks):
{"isInvoice": true si c'est une facture ou note de crédit de vente (false sinon), "number": "FAC-1234" ou numéro tel qu'écrit, "date": "YYYY-MM-DD" (date d'émission), "client": nom du client, "subtotal": sous-total avant taxes (négatif pour une note de crédit), "tps": nombre, "tvq": nombre, "total": total avec taxes,
"lines": [{"description": texte, "quantity": nombre, "unitPrice": prix unitaire avant taxes, "amount": total de la ligne avant taxes}]}
Les lignes = articles ou services seulement (pas les taxes ni les sous-totaux). N'invente jamais un chiffre.`;

async function ventesAccessToken(redis) {
  const refresh = await redis.get(VENTES_TOKEN_KEY);
  if (!refresh) { const e = new Error('Boîte des ventes non connectée'); e.code = 'NOT_CONNECTED'; throw e; }
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: refresh, grant_type: 'refresh_token' }).toString(),
  });
  const d = await r.json();
  if (!d.access_token) { const e = new Error('Jeton Google refusé: ' + (d.error_description || d.error)); e.code = 'NOT_CONNECTED'; throw e; }
  return d.access_token;
}
async function gmail(token, path) {
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error('Gmail ' + r.status);
  return r.json();
}
function findPdfParts(part, out = []) {
  if (!part) return out;
  if (part.filename && /\.pdf$/i.test(part.filename) && part.body && part.body.attachmentId) out.push(part);
  (part.parts || []).forEach((p) => findPdfParts(p, out));
  return out;
}

async function syncSales(redis, body) {
  const started = Date.now();
  let token;
  try { token = await ventesAccessToken(redis); }
  catch (e) { if (e.code === 'NOT_CONNECTED') return { status: 200, json: { ok: false, notConnected: true, error: e.message } }; throw e; }
  if (!process.env.ANTHROPIC_API_KEY) return { status: 500, json: { error: 'ANTHROPIC_API_KEY manquante dans Vercel' } };

  const since = /^\d{4}\/\d{2}\/\d{2}$/.test(String(body.since || '')) ? body.since : '';
  const days = Math.min(400, Math.max(1, parseInt(body.days, 10) || 45));
  const q = `from:sbc.sage.com subject:Facture has:attachment filename:pdf ${since ? 'after:' + since : 'newer_than:' + days + 'd'}`;
  const ids = [];
  let pageToken = '';
  do {
    const l = await gmail(token, 'messages?maxResults=100&q=' + encodeURIComponent(q) + (pageToken ? '&pageToken=' + pageToken : ''));
    (l.messages || []).forEach((m) => ids.push(m.id));
    pageToken = l.nextPageToken || '';
  } while (pageToken && ids.length < 500);

  const meta = (await redis.get(META_KEY)) || {};
  const done = new Set(meta.salesDone || []);
  const todo = ids.filter((id) => !done.has(id));
  const sales = (await redis.get(SALES_KEY)) || [];
  const byFac = new Map(sales.map((s) => [s.f, s]));
  const out = { ok: true, found: ids.length, added: 0, updated: 0, skipped: 0, errors: [], remaining: 0 };

  for (const id of todo) {
    if (Date.now() - started > TIME_BUDGET_MS) break;
    try {
      const msg = await gmail(token, 'messages/' + id + '?format=full');
      const pdfs = findPdfParts(msg.payload);
      if (!pdfs.length) { done.add(id); continue; }
      const att = await gmail(token, `messages/${id}/attachments/${pdfs[0].body.attachmentId}`);
      const b64 = String(att.data || '').replace(/-/g, '+').replace(/_/g, '/');
      const x = await askClaude(b64, SALES_PROMPT, 40000);
      done.add(id);
      if (!x.isInvoice || !x.number || !isDate(x.date)) { out.skipped++; continue; }
      const sub = r2(num(x.subtotal));
      const row = { f: String(x.number).trim(), d: x.date, cl: String(x.client || '').slice(0, 60), s: sub, tp: r2(num(x.tps)), tq: r2(num(x.tvq)), tt: r2(num(x.total)), ...splitLines(Array.isArray(x.lines) ? x.lines : [], sub) };
      if (byFac.has(row.f)) out.updated++; else out.added++;
      byFac.set(row.f, row);
    } catch (e) { out.errors.push(String(e.message || e).slice(0, 120)); if (out.errors.length >= 3) break; }
  }
  out.remaining = todo.filter((id) => !done.has(id)).length;
  await redis.set(SALES_KEY, [...byFac.values()].sort((a, b) => (a.d < b.d ? -1 : 1)));
  meta.salesDone = [...done].slice(-900);
  meta.salesAt = new Date().toISOString();
  await redis.set(META_KEY, meta);
  return { status: 200, json: out };
}

// ── Point d'entrée: /api/catalog-data?fin=1 ─────────────────────────────────────────────────────────
export async function handleFinance(req, res, redis) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const [sales, bank, visa, meta] = await Promise.all([redis.get(SALES_KEY), redis.get(BANK_KEY), redis.get(VISA_KEY), redis.get(META_KEY)]);
    const { salesDone, reminded, ...pubMeta } = meta || {};
    return res.status(200).json({ sales: sales || [], ...withCats(bank || [], visa || []), meta: pubMeta });
  }
  if (req.method !== 'POST') return res.status(405).end();
  let body = req.body;
  if (typeof body === 'string') body = JSON.parse(body);
  const { action } = body || {};

  let r;
  if (action === 'statement') r = await importStatement(redis, body);
  else if (action === 'salesSync') r = await syncSales(redis, body);
  else if (action === 'seed') {
    // Chargement de données déjà lues (historique): { sales, bank, visa, meta }, sans doublons
    const meta = (await redis.get(META_KEY)) || {};
    const res2 = {};
    if (Array.isArray(body.sales)) {
      const cur = (await redis.get(SALES_KEY)) || [];
      const m = new Map(cur.map((s) => [s.f, s]));
      body.sales.forEach((s) => s && s.f && isDate(s.d) && m.set(String(s.f), { f: String(s.f), d: s.d, cl: String(s.cl || '').slice(0, 60), s: r2(num(s.s)), tp: r2(num(s.tp)), tq: r2(num(s.tq)), tt: r2(num(s.tt)), mo: r2(num(s.mo)), ma: r2(num(s.ma)), h: r2(num(s.h)), hq: r2(num(s.hq)) }));
      await redis.set(SALES_KEY, [...m.values()].sort((a, b) => (a.d < b.d ? -1 : 1)));
      res2.sales = m.size;
    }
    if (Array.isArray(body.bank)) { const m = mergeTx((await redis.get(BANK_KEY)) || [], body.bank.filter((t) => isDate(t.d)).map(cleanBank)); await redis.set(BANK_KEY, m.out); res2.bank = m.out.length; }
    if (Array.isArray(body.visa)) { const m = mergeTx((await redis.get(VISA_KEY)) || [], body.visa.filter((t) => isDate(t.d)).map(cleanVisa)); await redis.set(VISA_KEY, m.out); res2.visa = m.out.length; }
    if (body.meta && typeof body.meta === 'object') {
      const b = body.meta;
      if (Array.isArray(b.cheque)) meta.cheque = [...new Set([...(meta.cheque || []), ...b.cheque])].sort();
      if (Array.isArray(b.visa)) meta.visa = [...new Set([...(meta.visa || []), ...b.visa])].sort();
      if (b.balance && typeof b.balance === 'object') meta.balance = { ...(meta.balance || {}), ...b.balance };
      await redis.set(META_KEY, meta);
    }
    r = { status: 200, json: { ok: true, ...res2 } };
  } else if (action === 'clear' && body.confirm === 'EFFACER') {
    await Promise.all([SALES_KEY, BANK_KEY, VISA_KEY, META_KEY].map((k) => redis.del(k)));
    r = { status: 200, json: { ok: true } };
  } else r = { status: 400, json: { error: 'Action invalide' } };
  return res.status(r.status).json(r.json);
}

// ── Rappel mensuel (appelé par le déclencheur existant, api/schedule-data.js?pushcheck=1) ───────────
// Le 2 de chaque mois (puis le 7 si les relevés du mois précédent ne sont toujours pas ajoutés), après 8 h.
export async function financeReminder(redis, sendAll, date, min) {
  if (min < 8 * 60) return false;
  const [y, m, d] = date.split('-').map(Number);
  const slot = d >= 7 ? 'd7' : d >= 2 ? 'd2' : '';
  if (!slot) return false;
  const meta = (await redis.get(META_KEY)) || {};
  const tag = `${date.slice(0, 7)}:${slot}`;
  const reminded = meta.reminded || [];
  if (reminded.includes(tag)) return false;
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const haveChq = (meta.cheque || []).includes(prev), haveVisa = (meta.visa || []).includes(prev);
  if (slot === 'd7' && haveChq && haveVisa) return false;
  if (slot === 'd2' && haveChq && haveVisa) { meta.reminded = [...reminded, tag].slice(-24); await redis.set(META_KEY, meta); return false; }
  await sendAll({ title: '💰 Relevés du mois', body: 'Ajoute les relevés (chèques + Visa) pour mettre les finances à jour.', tag: 'fin-releves', url: '/?tab=finances' });
  meta.reminded = [...reminded, tag].slice(-24);
  await redis.set(META_KEY, meta);
  return true;
}
