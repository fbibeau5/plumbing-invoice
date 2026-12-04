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
Retourne UNIQUEMENT un objet JSON (sans texte autour, sans backticks):
{
  "isStatement": true seulement si c'est un état de compte / relevé de compte (false pour une facture, un bon de livraison, une soumission, etc.),
  "supplier": nom court du fournisseur (ex: "Noble", "Emco", "Main", "Deschênes", "Wolseley", "Sutton"),
  "statementDate": "YYYY-MM-DD" date du relevé (date d'émission ou « au / as of »), "" si introuvable,
  "openInvoices": tableau des factures qui ont ENCORE un solde dû sur ce relevé: [{"number": numéro de facture, "date": "YYYY-MM-DD" ou "", "amount": solde restant dû de cette facture (nombre)}]. N'inclus PAS les factures payées ou à solde zéro, ni les paiements, ni les crédits,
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

// Compare un relevé aux factures du supplier dans l'app. Retourne { proposals, stillOpen, note }.
export function compareStatement(st, receipts) {
  const slug = slugOf(canonSupplier(st.supplier));
  const open = (Array.isArray(st.openInvoices) ? st.openInvoices : []).map((o) => ({ k: numKey(o.number), amount: toNum(o.amount) }));
  const sum = open.reduce((t, o) => t + o.amount, 0);
  const bal = st.balanceTotal == null ? null : toNum(st.balanceTotal);
  if (!st.isStatement) return { skip: 'Ce PDF n’est pas un état de compte.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(st.statementDate || '')) return { skip: 'Date du relevé introuvable.' };
  if (st.complete !== true) return { skip: 'Relevé pas lu au complet: rien changé.' };
  if (!open.length && bal != null && bal > 0.01) return { skip: 'Solde dû sur le relevé mais aucune facture lue: rien changé.' };
  if (open.length && bal != null && bal > 0.01 && Math.abs(sum - bal) / bal > 0.15) return { skip: 'Les factures lues ne correspondent pas au solde du relevé: rien changé.' };
  const mine = receipts.filter((r) => r.source === 'email' && r.status !== 'pending' && !r.paid && toNum(r.total) > 0 && slugOf(canonSupplier(r.supplier)) === slug && r.date && r.date <= st.statementDate);
  const proposals = [];
  let stillOpen = 0;
  for (const r of mine) {
    const k = numKey(r.invoiceNumber);
    const total = toNum(r.total);
    const found = k ? open.some((o) => o.k && o.k === k) : open.some((o) => Math.abs(o.amount - total) < 0.015);
    if (found) stillOpen++;
    else proposals.push({ id: r.id, supplier: r.supplier, invoiceNumber: r.invoiceNumber || '', date: r.date, total, stmtDate: st.statementDate });
  }
  return { slug, proposals, stillOpen, openOnStatement: open.length };
}

const STMT_Q = 'has:attachment filename:pdf -in:sent newer_than:45d (subject:("état de compte" OR "etat de compte" OR statement OR relevé OR releve) OR filename:(statement OR etat OR releve OR relevé OR état))';

// Lit le prochain état de compte non traité. opts: { seen: [slugs déjà évalués], skip: [ids de courriels], apply }
// Retourne { done, msgId, subject, from, supplier, stmtDate, proposals, stillOpen, skip?, seen, skipMsgs }
export async function statementsStep(redis, opts = {}) {
  const token = await getAccessToken(redis);
  const seen = new Set(opts.seen || []);
  const skip = new Set(opts.skip || []);
  const doneSet = opts.apply ? new Set((await redis.smembers(DONE_KEY)) || []) : new Set();
  const list = await gmail(token, 'messages?maxResults=30&q=' + encodeURIComponent(STMT_Q));
  const ids = (list.messages || []).map((m) => m.id).filter((id) => !skip.has(id) && !doneSet.has(id));
  if (!ids.length) return { done: true, seen: [...seen], skipMsgs: [...skip] };
  const id = ids[0];
  const msg = await gmail(token, 'messages/' + id + '?format=full');
  const out = { done: false, remaining: ids.length - 1, msgId: id, subject: header(msg, 'Subject').slice(0, 120), from: header(msg, 'From').slice(0, 100), seen: [...seen], skipMsgs: [...skip, id] };
  const pdfs = findPdfParts(msg.payload).filter((p) => p.body.size <= MAX_PDF_BYTES);
  if (!pdfs.length) return { ...out, skip: 'Pas de PDF lisible.' };
  const att = await gmail(token, `messages/${id}/attachments/${pdfs[0].body.attachmentId}`);
  const st = await readStatement(att.data.replace(/-/g, '+').replace(/_/g, '/'));
  const index = (await redis.get(INDEX_KEY)) || [];
  const cmp = compareStatement(st, index);
  if (cmp.skip) return { ...out, supplier: st.supplier || '', stmtDate: st.statementDate || '', skip: cmp.skip };
  if (seen.has(cmp.slug)) return { ...out, supplier: st.supplier, stmtDate: st.statementDate, skip: 'Un relevé plus récent de ce fournisseur est déjà traité.' };
  seen.add(cmp.slug);
  return { ...out, seen: [...seen], supplier: st.supplier, stmtDate: st.statementDate, proposals: cmp.proposals, stillOpen: cmp.stillOpen, openOnStatement: cmp.openOnStatement };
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

// Passage complet (cron du dernier jour du mois): lit tous les relevés récents et applique. Budget de temps en ms.
export async function runStatementsAuto(redis, started, budgetMs = 50000) {
  const report = { at: new Date().toISOString(), auto: true, statements: [], paid: 0, errors: [] };
  let seen = [], skip = [], guard = 0;
  while (Date.now() - started < budgetMs - 25000 && guard++ < 12) {
    let step;
    try { step = await statementsStep(redis, { seen, skip, apply: true }); } catch (e) { report.errors.push(e.message); break; }
    if (step.done) { report.finished = true; break; }
    seen = step.seen; skip = step.skipMsgs;
    const entry = { supplier: step.supplier || '', stmtDate: step.stmtDate || '', subject: step.subject, skip: step.skip || '', paid: 0, stillOpen: step.stillOpen || 0 };
    if (step.proposals && step.proposals.length) entry.paid = await applyPaid(redis, step.proposals.map((p) => ({ id: p.id, d: p.stmtDate })), [step.msgId]);
    else await redis.sadd(DONE_KEY, step.msgId);
    report.paid += entry.paid;
    report.statements.push(entry);
  }
  await redis.set(LAST_KEY, report);
  return report;
}
