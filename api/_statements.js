import { canonSupplier } from './_normalize.js';

// États de compte des fournisseurs (PDF reçus par courriel) → met à jour « À payer ».
// Règle de Bibe: une facture qui ne figure PLUS sur l'état de compte est payée; si elle y figure encore, elle reste due.
// Garde-fous: relevé lu au complet, facture datée au plus tard à la date du relevé, solde cohérent.
const INDEX_KEY = 'plombinvoice_receipts_v1';
const TOKEN_KEY = 'google_gmail_refresh_token';
const DONE_KEY = 'plombinvoice_statements_done_v1'; // ids de courriels déjà appliqués
export const LAST_KEY = 'plombinvoice_statements_last_v1'; // dernier rapport (affiché dans À payer)
const MAX_PDF_BYTES = 8 * 1024 * 1024;

const slugOf = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'inconnu';
const numKey = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^0+/, '');
const toNum = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.').replace(/[^0-9.-]/g, '')); return isNaN(n) ? 0 : n; };

async function getAccessToken(redis) {
  const refresh = await redis.get(TOKEN_KEY);
  if (!refresh) throw new Error('Gmail non connecté');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: refresh, grant_type: 'refresh_token' }).toString(),
  });
  const d = await r.json();
  if (!d.access_token) throw new Error('Jeton Google refusé: ' + (d.error_description || d.error));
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
const header = (msg, name) => ((msg.payload.headers || []).find((h) => h.name.toLowerCase() === name.toLowerCase()) || {}).value || '';

async function readStatement(b64) {
  const prompt = `Tu lis un PDF reçu par courriel d'un fournisseur d'un entrepreneur plombier au Québec. Ça peut être un ÉTAT DE COMPTE / relevé (liste des factures encore dues) ou autre chose.
ATTENTION aux dates: les relevés Emco et Noble utilisent le format américain MM/JJ/AA (ex.: « 11/09/26 » = 9 novembre 2026, « 11/30/26 » = 30 novembre 2026). Les relevés Main utilisent JJ/MM/AAAA. Convertis TOUTES les dates en "YYYY-MM-DD".
Retourne UNIQUEMENT un objet JSON (sans texte autour, sans backticks):
{
  "isStatement": true seulement si c'est un état de compte / relevé de compte (false pour une facture, un bon de livraison, une soumission, une liste de comptes clients d'une autre entreprise, etc.),
  "supplier": nom court du fournisseur qui envoie le relevé (ex: "Noble", "Emco", "Main", "Deschênes", "Wolseley", "Sutton"),
  "account": numéro de compte client (« N° de compte ») ou "",
  "statementDate": "YYYY-MM-DD" = la date imprimée sur le relevé (« Date: » / « au » / « as of »), PAS la date d'envoi du courriel; "" si introuvable,
  "openInvoices": tableau des factures qui ont ENCORE un solde dû sur ce relevé: [{"number": numéro de facture complet, "date": "YYYY-MM-DD" ou "", "amount": solde restant dû de cette facture (nombre)}]. N'inclus PAS les factures payées ou à solde zéro, ni les paiements, ni les crédits, ni les lignes de sous-total,
  "balanceTotal": solde total dû indiqué sur le relevé (nombre) ou null,
  "complete": true si tu as pu lire TOUTES les lignes du relevé; false si le PDF est illisible, tronqué ou si tu as un doute
}
N'invente jamais un numéro ou un chiffre.`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 50000);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    signal: ctl.signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 6000,
      messages: [{ role: 'user', content: [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b64 } }, { type: 'text', text: prompt }] }],
    }),
  });
  clearTimeout(timer);
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
  return JSON.parse((d.content || []).map((i) => i.text || '').join('').replace(/```json|```/g, '').trim());
}

const addDaysIso = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Compare tous les relevés lus aux factures de l'app. parsed: [{msgId, supplier, account, statementDate, isStatement, complete, balanceTotal, openInvoices}]
// Plusieurs comptes d'un même fournisseur: on garde le relevé le plus récent de chaque compte et on regroupe leurs factures ouvertes.
export function compareAll(parsed, receipts) {
  const bySup = {};
  for (const st of parsed) {
    if (!st || !st.isStatement || !st.supplier) continue;
    const slug = slugOf(canonSupplier(st.supplier));
    (bySup[slug] = bySup[slug] || { name: canonSupplier(st.supplier), list: [] }).list.push(st);
  }
  const suppliers = [], proposals = [];
  for (const [slug, g] of Object.entries(bySup)) {
    const row = { slug, supplier: g.name, accounts: [], stmtDate: '', openOnStatement: 0, stillOpen: 0, proposals: [], skip: '' };
    suppliers.push(row);
    // relevé le plus récent par compte
    const perAcc = {};
    for (const st of g.list) {
      const acc = String(st.account || '?');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(st.statementDate || '')) continue;
      if (!perAcc[acc] || st.statementDate > perAcc[acc].statementDate) perAcc[acc] = st;
    }
    const cur = Object.values(perAcc);
    if (!cur.length) { row.skip = 'Date du relevé introuvable.'; continue; }
    const L = cur.reduce((m, x) => (x.statementDate > m ? x.statementDate : m), '');
    const min = cur.reduce((m, x) => (x.statementDate < m ? x.statementDate : m), L);
    row.accounts = Object.keys(perAcc);
    row.stmtDate = min;
    if (cur.some((x) => x.statementDate < addDaysIso(L, -10))) { row.skip = 'Un autre compte de ce fournisseur n’a pas de relevé récent: rien changé.'; continue; }
    if (cur.some((x) => x.complete !== true)) { row.skip = 'Relevé pas lu au complet: rien changé.'; continue; }
    const open = cur.flatMap((x) => (Array.isArray(x.openInvoices) ? x.openInvoices : [])).map((o) => ({ k: numKey(o.number), amount: toNum(o.amount) }));
    const sum = open.reduce((t, o) => t + o.amount, 0);
    const balKnown = cur.every((x) => x.balanceTotal != null);
    const bal = cur.reduce((t, x) => t + toNum(x.balanceTotal), 0);
    if (!open.length && balKnown && bal > 0.01) { row.skip = 'Solde dû sur le relevé mais aucune facture lue: rien changé.'; continue; }
    if (open.length && balKnown && bal > 0.01 && Math.abs(sum - bal) / bal > 0.05) { row.skip = 'Les factures lues ne correspondent pas au solde du relevé: rien changé.'; continue; }
    row.openOnStatement = open.length;
    const mine = receipts.filter((r) => r.source === 'email' && r.status !== 'pending' && !r.paid && toNum(r.total) > 0 && slugOf(canonSupplier(r.supplier)) === slug && r.date && r.date <= min);
    for (const r of mine) {
      const k = numKey(r.invoiceNumber);
      const total = toNum(r.total);
      // encore due si le numéro correspond (même partiel) OU si un montant identique figure au relevé (prudent: on laisse due)
      const found = open.some((o) => (k && o.k && (o.k === k || (k.length >= 4 && o.k.length >= 4 && (o.k.endsWith(k) || k.endsWith(o.k))))) || Math.abs(o.amount - total) < 0.015);
      if (found) row.stillOpen++;
      else { const p = { id: r.id, supplier: r.supplier, invoiceNumber: r.invoiceNumber || '', date: r.date, total, stmtDate: min }; row.proposals.push(p); proposals.push(p); }
    }
  }
  return { suppliers, proposals };
}

const STMT_Q = 'has:attachment filename:pdf -in:sent newer_than:45d (subject:("état de compte" OR "etat de compte" OR statement OR relevé OR releve OR "DFL-STM") OR filename:(statement OR etat OR releve OR relevé OR état OR statements) OR "STATEMENTS_")';

// Lit le prochain courriel d'état de compte non traité. opts: { skip: [ids déjà lus dans cette vérification], apply: ignore ceux déjà appliqués }
// Retourne { done } ou { done:false, remaining, msgId, subject, from, st?, skip?, skipMsgs }
export async function statementsRead(redis, opts = {}) {
  const token = await getAccessToken(redis);
  const skip = new Set(opts.skip || []);
  const doneSet = opts.apply ? new Set((await redis.smembers(DONE_KEY)) || []) : new Set();
  const list = await gmail(token, 'messages?maxResults=30&q=' + encodeURIComponent(STMT_Q));
  const ids = (list.messages || []).map((m) => m.id).filter((id) => !skip.has(id) && !doneSet.has(id));
  if (!ids.length) return { done: true, skipMsgs: [...skip] };
  const id = ids[0];
  const msg = await gmail(token, 'messages/' + id + '?format=full');
  const out = { done: false, remaining: ids.length - 1, msgId: id, subject: header(msg, 'Subject').slice(0, 120), from: header(msg, 'From').slice(0, 100), skipMsgs: [...skip, id] };
  const pdfs = findPdfParts(msg.payload).filter((p) => p.body.size <= MAX_PDF_BYTES);
  if (!pdfs.length) return { ...out, skip: 'Pas de PDF lisible.' };
  const att = await gmail(token, `messages/${id}/attachments/${pdfs[0].body.attachmentId}`);
  const st = await readStatement(att.data.replace(/-/g, '+').replace(/_/g, '/'));
  return { ...out, st: { ...st, msgId: id } };
}

// Marque les factures payées (date de paiement = date du relevé). items: [{id, d}], msgs: ids de courriels traités
export async function applyPaid(redis, items, msgs = []) {
  const idx = (await redis.get(INDEX_KEY)) || [];
  const map = new Map(items.map((x) => [x.id, x.d]));
  let n = 0;
  const next = idx.map((r) => {
    if (!map.has(r.id) || r.paid) return r;
    n++;
    return { ...r, paid: true, paidDate: map.get(r.id), paidBy: 'statement' };
  });
  if (n) await redis.set(INDEX_KEY, next);
  if (msgs.length) await redis.sadd(DONE_KEY, ...msgs);
  return n;
}

// Passage complet (cron du dernier jour du mois): lit tous les relevés récents, compare et applique.
export async function runStatementsAuto(redis, started, budgetMs = 55000) {
  const report = { at: new Date().toISOString(), auto: true, suppliers: [], paid: 0, errors: [], finished: false };
  const parsed = [], msgs = [];
  let skip = [], guard = 0;
  while (Date.now() - started < budgetMs - 20000 && guard++ < 16) {
    let step;
    try { step = await statementsRead(redis, { skip, apply: true }); } catch (e) { report.errors.push(e.message); break; }
    if (step.done) { report.finished = true; break; }
    skip = step.skipMsgs; msgs.push(step.msgId);
    if (step.st) parsed.push(step.st);
  }
  if (parsed.length || report.finished) {
    const index = (await redis.get(INDEX_KEY)) || [];
    const cmp = compareAll(parsed, index);
    report.suppliers = cmp.suppliers.map((x) => ({ supplier: x.supplier, stmtDate: x.stmtDate, accounts: x.accounts, paid: x.proposals.length, stillOpen: x.stillOpen, skip: x.skip }));
    if (cmp.proposals.length) report.paid = await applyPaid(redis, cmp.proposals.map((p) => ({ id: p.id, d: p.stmtDate })), []);
    if (msgs.length) await redis.sadd(DONE_KEY, ...msgs);
  }
  await redis.set(LAST_KEY, report);
  return report;
}
