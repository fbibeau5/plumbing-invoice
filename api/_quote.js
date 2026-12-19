// Soumissions au client (demande de Bibe, déc. 2026).
// - Créée et envoyée seulement quand Bibe touche « Envoyer » dans l'app (POST /api/send-agreement?quote=1, session requise).
// - Le client reçoit un courriel avec le résumé et un lien vers une page publique (/api/sign-agreement?quote=<jeton>):
//   tableau des items avec prix, TPS, TVQ, total, bouton « Imprimer / PDF » et « J'accepte la soumission ». Valide 30 jours.
// - Acceptation: statut « accepted », courriel à info@ et notification push aux deux téléphones (envoyée par pushcheck).
// Redis: plombinvoice_quote_<jeton> (la soumission), plombinvoice_quote_entry_<id de liste> (dernier jeton de cette liste),
//        plombinvoice_quote_notify_v1 (acceptations à annoncer par push).
import crypto from 'crypto';
import nodemailer from 'nodemailer';

const TPS = 0.05, TVQ = 0.09975;
const VALID_DAYS = 30;
const APP_URL = process.env.APP_URL || 'https://plumbing-invoice.vercel.app';
const FROM_NAME = process.env.RESEND_FROM_NAME || 'Plomberie Révolution';
const NOTIFY_KEY = 'plombinvoice_quote_notify_v1';
const qKey = (t) => 'plombinvoice_quote_' + String(t || '').replace(/[^a-z0-9]/gi, '');
const eKey = (id) => 'plombinvoice_quote_entry_' + String(id || '').replace(/[^a-z0-9_-]/gi, '');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' $';
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dateFr = (iso) => new Date(iso).toLocaleDateString('fr-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Toronto' });

const mailer = () => {
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) return null;
  return nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });
};

// Le client ne voit PAS le prix de chaque item (choix de Bibe, 19 déc. 2026): quantité + description seulement,
// puis les totaux en bas. Option « split » (choisie par Bibe pour certains clients): main-d'œuvre et matériaux séparés.
function itemsTable(q) {
  const rows = q.items.map((i) => `<tr><td style="padding:8px;border-bottom:1px solid #eee;text-align:center;width:60px">${esc(i.qty)}</td><td style="padding:8px;border-bottom:1px solid #eee">${esc(i.name)}${i.dim && i.dim !== 'n/a' ? ` <span style="color:#777">(${esc(i.dim)})</span>` : ''}</td></tr>`).join('');
  const tot = (l, v, b) => `<tr><td style="padding:6px 8px;text-align:right;${b ? 'font-weight:700;font-size:16px' : 'color:#555'}">${l}</td><td style="padding:6px 8px;text-align:right;white-space:nowrap;width:130px;${b ? 'font-weight:700;font-size:16px' : ''}">${money(v)}</td></tr>`;
  const split = q.split ? tot('Main-d’œuvre', q.labor) + tot('Matériaux', q.material) : '';
  // Rabais de volume (rabais de marge de la liste): montré au client, avant les taxes
  const disc = q.discAmt > 0 ? tot('Sous-total avant rabais', q.gross) + `<tr><td style="padding:6px 8px;text-align:right;color:#b91c1c;font-weight:700">Rabais de volume (${Math.round((q.disc || 0) * 100)} %)</td><td style="padding:6px 8px;text-align:right;white-space:nowrap;width:130px;color:#b91c1c;font-weight:700">−${money(q.discAmt)}</td></tr>` : '';
  return `<table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="background:#0d47a1;color:#fff"><th style="padding:8px">Qté</th><th style="padding:8px;text-align:left">Description</th></tr></thead><tbody>${rows}</tbody></table>
<table style="width:100%;border-collapse:collapse;font-size:14px;margin-top:10px;border-top:2px solid #0d47a1">${split}${disc}${tot('Sous-total', q.subtotal)}${tot('TPS (5 %)', q.tps)}${tot('TVQ (9,975 %)', q.tvq)}${tot('TOTAL', q.total, true)}</table>`;
}

function infoBlock(q) {
  const row = (l, v) => (v ? `<tr><td style="padding:4px 12px 4px 0;color:#555;font-size:13px;vertical-align:top">${l}</td><td style="padding:4px 0;font-size:13px;color:#111">${esc(v)}</td></tr>` : '');
  return `<table style="border-collapse:collapse">${row('Client', q.clientName)}${row('Adresse', q.address)}${row('Travaux', q.jobDesc)}${row('Soumission du', dateFr(q.sentAt))}${row('Valide jusqu’au', dateFr(q.expires))}</table>`;
}

export function quotePage(q, token) {
  const expired = Date.now() > new Date(q.expires).getTime() && q.status !== 'accepted';
  const accepted = q.status === 'accepted';
  const action = accepted
    ? `<div style="background:#e8f5e9;color:#1b5e20;padding:16px;border-radius:8px;text-align:center;font-weight:700">✅ Soumission acceptée le ${esc(dateFr(q.acceptedAt))}${q.acceptedName ? ' par ' + esc(q.acceptedName) : ''}. Merci!</div>`
    : expired
      ? `<div style="background:#fff3e0;color:#b45309;padding:16px;border-radius:8px;text-align:center">Cette soumission est expirée. Communiquez avec nous pour une mise à jour : info@plomberierevolution.ca</div>`
      : `<div class="noprint" style="text-align:center"><input id="nm" placeholder="Votre nom (facultatif)" style="padding:12px;border:1px solid #ccc;border-radius:8px;font-size:15px;width:100%;max-width:320px;margin-bottom:12px"><br><button id="ok" style="background:#1b5e20;color:#fff;border:none;padding:16px 36px;border-radius:8px;font-size:16px;font-weight:700;cursor:pointer">✅ J’accepte la soumission</button><p id="msg" style="margin-top:12px;color:#555;font-size:13px"></p><p style="color:#777;font-size:12px;margin-top:8px">En cliquant, vous acceptez les travaux et les prix ci-dessus. Les prix sont sujets à modification si des travaux imprévus sont découverts; nous vous en aviserons avant de procéder.</p></div>`;
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Soumission – Plomberie Révolution</title>
<style>body{margin:0;background:#f0f4f8;font-family:Arial,sans-serif}.wrap{max-width:760px;margin:24px auto;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,.12)}.pad{padding:24px 28px}@media print{body{background:#fff}.wrap{box-shadow:none;margin:0}.noprint{display:none!important}}</style></head><body>
<div class="wrap"><div style="background:#0d47a1;color:#fff;padding:24px 28px"><div style="font-size:22px;font-weight:700">SOUMISSION</div><div style="opacity:.85;font-size:14px;margin-top:4px">Plomberie Révolution Inc. · info@plomberierevolution.ca</div></div>
<div class="pad">${infoBlock(q)}</div><div class="pad" style="padding-top:0">${itemsTable(q)}</div>
<div class="pad" style="padding-top:0"><div class="noprint" style="text-align:right;margin-bottom:16px"><button onclick="window.print()" style="background:#fff;border:1px solid #0d47a1;color:#0d47a1;padding:10px 18px;border-radius:8px;font-size:14px;cursor:pointer">🖨️ Imprimer / PDF</button></div>${action}</div></div>
${!accepted && !expired ? `<script>document.getElementById('ok').onclick=async function(){var b=this;b.disabled=true;b.textContent='Envoi…';try{var r=await fetch(location.pathname+'?quote=${esc(token)}',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'accept',name:document.getElementById('nm').value})});var j=await r.json();if(j.ok){location.reload()}else{document.getElementById('msg').textContent=j.error||'Erreur';b.disabled=false;b.textContent='✅ J’accepte la soumission'}}catch(e){document.getElementById('msg').textContent='Erreur réseau, réessayez.';b.disabled=false;b.textContent='✅ J’accepte la soumission'}}</script>` : ''}
</body></html>`;
}

// Création + envoi (appelé par send-agreement.js?quote=1, session vérifiée avant)
export async function createQuote(redis, body) {
  const email = String(body.clientEmail || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { status: 400, error: 'Courriel invalide' };
  const items = (Array.isArray(body.items) ? body.items : []).map((i) => ({ name: String(i.name || '').slice(0, 200), dim: String(i.dim || '').slice(0, 40), qty: Number(i.qty) || 0, price: r2(i.price), lab: !!i.lab })).filter((i) => i.qty > 0 && i.name);
  if (!items.length) return { status: 400, error: 'La liste est vide' };
  const gross = r2(items.reduce((s, i) => s + i.qty * i.price, 0));
  const disc = Math.min(0.5, Math.max(0, Number(body.discount) || 0)); // rabais de volume (0 à 50 %)
  const discAmt = r2(gross * disc);
  const subtotal = r2(gross - discAmt);
  const tps = r2(subtotal * TPS), tvq = r2(subtotal * TVQ);
  const labor = r2(items.filter((i) => i.lab).reduce((s, i) => s + i.qty * i.price, 0));
  const now = new Date();
  const token = crypto.randomBytes(18).toString('hex');
  const q = {
    token, entryId: String(body.entryId || ''), eventId: String(body.eventId || ''),
    clientName: String(body.clientName || '').slice(0, 120), clientEmail: email,
    address: String(body.address || '').slice(0, 200), jobDesc: String(body.jobDesc || '').slice(0, 500),
    items, subtotal, tps, tvq, split: !!body.split, labor, material: r2(gross - labor), gross, disc, discAmt, total: r2(subtotal + tps + tvq),
    status: 'sent', sentAt: now.toISOString(), expires: new Date(now.getTime() + VALID_DAYS * 86400000).toISOString(), by: String(body.by || ''),
  };
  const t = mailer();
  if (!t) return { status: 500, error: 'Envoi de courriel non configuré (GMAIL_USER / GMAIL_APP_PASSWORD dans Vercel)' };
  const url = `${APP_URL}/api/sign-agreement?quote=${token}`;
  const html = `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#f0f4f8;font-family:Arial,sans-serif"><div style="max-width:700px;margin:24px auto;background:#fff;border-radius:10px;overflow:hidden">
<div style="background:#0d47a1;color:#fff;padding:22px 28px"><div style="font-size:20px;font-weight:700">Votre soumission</div><div style="opacity:.85;font-size:13px">Plomberie Révolution Inc.</div></div>
<div style="padding:22px 28px"><p style="font-size:14px;color:#333">Bonjour${q.clientName ? ' ' + esc(q.clientName) : ''},</p><p style="font-size:14px;color:#333">Voici notre soumission pour les travaux. Elle est valide pendant ${VALID_DAYS} jours.</p>${infoBlock(q)}<div style="margin-top:16px">${itemsTable(q)}</div>
<div style="text-align:center;margin:24px 0 8px"><a href="${url}" style="display:inline-block;background:#1b5e20;color:#fff;padding:14px 32px;border-radius:8px;text-decoration:none;font-size:16px;font-weight:700">Voir et accepter la soumission</a></div>
<p style="font-size:12px;color:#888;text-align:center">Plomberie Révolution Inc. · info@plomberierevolution.ca</p></div></div></body></html>`;
  await t.sendMail({ from: `${FROM_NAME} <${process.env.GMAIL_USER}>`, to: email, replyTo: 'info@plomberierevolution.ca', subject: 'Soumission – Plomberie Révolution', html });
  await redis.set(qKey(token), q, { ex: (VALID_DAYS + 335) * 86400 }); // gardée environ 1 an
  if (q.entryId) await redis.set(eKey(q.entryId), { token, status: 'sent', sentAt: q.sentAt, clientEmail: email, total: q.total }, { ex: 365 * 86400 });
  return { status: 200, ok: true, token, url, total: q.total };
}

// État de la soumission d'une liste (pour l'app)
export async function quoteStatus(redis, entryId) {
  const s = await redis.get(eKey(entryId));
  if (!s) return null;
  const q = await redis.get(qKey(s.token));
  return q ? { token: q.token, status: q.status, sentAt: q.sentAt, acceptedAt: q.acceptedAt || null, acceptedName: q.acceptedName || '', expires: q.expires, total: q.total, clientEmail: q.clientEmail } : s;
}

// Page publique et acceptation (appelé par sign-agreement.js?quote=<jeton>, sans session)
export async function handleQuotePublic(req, res, redis) {
  const token = String(req.query.quote || '');
  const q = await redis.get(qKey(token));
  res.setHeader('Cache-Control', 'no-store');
  if (!q) {
    if (req.method === 'GET') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.status(404).send('<!DOCTYPE html><html lang="fr"><meta charset="UTF-8"><body style="font-family:Arial;padding:40px;text-align:center"><h2>Lien invalide ou expiré</h2><p>Communiquez avec Plomberie Révolution : info@plomberierevolution.ca</p></body></html>'); }
    return res.status(404).json({ error: 'Soumission introuvable' });
  }
  if (req.method === 'GET') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.status(200).send(quotePage(q, token)); }
  if (req.method !== 'POST') return res.status(405).end();
  let body = req.body; if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  if (!body || body.action !== 'accept') return res.status(400).json({ error: 'Requête invalide' });
  if (q.status === 'accepted') return res.status(200).json({ ok: true, already: true });
  if (Date.now() > new Date(q.expires).getTime()) return res.status(410).json({ error: 'Soumission expirée' });
  q.status = 'accepted';
  q.acceptedAt = new Date().toISOString();
  q.acceptedName = String((body && body.name) || '').slice(0, 80);
  q.acceptedIp = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  await redis.set(qKey(token), q, { ex: 365 * 86400 });
  if (q.entryId) await redis.set(eKey(q.entryId), { token, status: 'accepted', sentAt: q.sentAt, acceptedAt: q.acceptedAt, clientEmail: q.clientEmail, total: q.total }, { ex: 365 * 86400 });
  const pending = (await redis.get(NOTIFY_KEY)) || [];
  await redis.set(NOTIFY_KEY, [...pending, { token, name: q.clientName || q.acceptedName || q.clientEmail, total: q.total, eventId: q.eventId }].slice(-50));
  try {
    const t = mailer();
    if (t) await t.sendMail({ from: `${FROM_NAME} <${process.env.GMAIL_USER}>`, to: 'info@plomberierevolution.ca', subject: `✅ Soumission acceptée – ${q.clientName || q.clientEmail} (${money(q.total)})`, html: `<div style="font-family:Arial"><h2 style="color:#1b5e20">✅ Soumission acceptée</h2>${infoBlock(q)}<p>Accepté le ${esc(new Date(q.acceptedAt).toLocaleString('fr-CA', { timeZone: 'America/Toronto' }))}${q.acceptedName ? ' par ' + esc(q.acceptedName) : ''} · IP ${esc(q.acceptedIp)}</p>${itemsTable(q)}</div>` });
  } catch (e) { console.error('quote accept mail error:', e.message); }
  return res.status(200).json({ ok: true });
}

// Appelé par pushcheck (schedule-data.js): annonce les soumissions acceptées aux deux téléphones
export async function quoteNotify(redis, sendAll) {
  const pending = (await redis.get(NOTIFY_KEY)) || [];
  if (!pending.length) return 0;
  await redis.set(NOTIFY_KEY, []);
  for (const p of pending) {
    await sendAll({ title: '✅ Soumission acceptée', body: `${p.name || 'Client'} a accepté la soumission (${money(p.total)})`, tag: 'quote-' + p.token, url: p.eventId ? '/?open=' + encodeURIComponent(p.eventId) : '/?tab=schedule' });
  }
  return pending.length;
}
