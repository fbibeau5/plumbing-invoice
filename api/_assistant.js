// Assistant de bureau (déc. 2026, demande de Bibe)
// 1) Suivi des courriels: lit la boîte info@ (jeton Gmail existant), repère les conversations dont le DERNIER message
//    vient de quelqu'un d'autre (donc pas encore répondu), Claude les trie (client / fournisseur / pub…) et résume.
// 2) Brouillon de réponse: écrit un BROUILLON dans Gmail (permission gmail.compose). Jamais d'envoi automatique.
// 3) Questions (texte ou voix côté app): Claude répond avec l'horaire, À facturer, À commander, les courriels en attente,
//    et peut chercher/lire des courriels. Lecture seulement: il ne modifie rien.
// Appelé par api/catalog-data.js?assist=1 (requireAuth) et par pushcheck (api/schedule-data.js) deux fois par jour.
import { lateToInvoice } from './_invoiceRemind.js';

const TOKEN_KEY = 'google_gmail_refresh_token';
const STATE_KEY = 'plombinvoice_assist_v1';
const SCHEDULE_KEY = 'plombinvoice_schedule_v1';
const ORDERS_KEY = 'plombinvoice_order_list_v1';
const FAST_MODEL = 'claude-haiku-4-5-20251001'; // tri des courriels (peu coûteux)
const MODEL = 'claude-sonnet-5-5'; // brouillons + questions
const WAIT_ALERT_MS = 24 * 3600 * 1000; // alerte après 24 h sans réponse
const SUPPLIERS = (process.env.SUPPLIER_SENDERS || 'mainmateriaux@gmail.com,nobleqc.ca,deschenes.ca,emcoltd.com,suttonplumbing.ca,wolseley,homedepot,outilspierreberger.com,pierreberger,pierre-berger').split(',').map((s) => s.trim()).filter(Boolean);

// ---------- Gmail ----------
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
async function gmail(token, path, opts = {}) {
  const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/' + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + token, ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!r.ok) { const e = new Error('Gmail ' + r.status); e.status = r.status; throw e; }
  return r.json();
}
const hdr = (msg, name) => (((msg.payload || {}).headers || []).find((h) => h.name.toLowerCase() === name.toLowerCase()) || {}).value || '';
const emailOf = (from) => { const m = String(from || '').match(/<([^>]+)>/); return (m ? m[1] : String(from || '')).trim().toLowerCase(); };
const nameOf = (from) => { const s = String(from || '').replace(/<[^>]+>/, '').replace(/"/g, '').trim(); return s || emailOf(from); };
const b64url = (s) => Buffer.from(String(s || '').replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
function textOf(part) {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body && part.body.data) return b64url(part.body.data);
  let html = '';
  for (const p of part.parts || []) {
    const t = textOf(p);
    if (t && p.mimeType !== 'text/html') return t;
    if (t && !html) html = t;
  }
  if (!html && part.mimeType === 'text/html' && part.body && part.body.data) html = b64url(part.body.data);
  return html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
}
// Retire les citations de l'ancien message (« Le … a écrit : » / lignes « > »)
const cleanBody = (t) => String(t || '').split(/\n(?:Le .{5,120}a écrit ?:|On .{5,120}wrote:|-{2,} ?Original Message|De ?: .+\n)/)[0].split('\n').filter((l) => !/^\s*>/.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();

async function inChunks(list, n, fn) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(...(await Promise.all(list.slice(i, i + n).map(fn))));
  return out;
}

// ---------- Claude ----------
async function claude(body, timeoutMs = 50000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      signal: ctl.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) throw new Error('Claude: ' + ((d.error && d.error.message) || r.status));
    return d;
  } finally { clearTimeout(timer); }
}
const textOut = (d) => (d.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
const parseJson = (t) => { const m = String(t || '').match(/[[{][\s\S]*[\]}]/); return m ? JSON.parse(m[0]) : null; };

const CONTEXT = `Entreprise: Plomberie Révolution, entrepreneur plombier au Québec (résidentiel et commercial). Deux personnes: Bibe et son associé. Langue: français québécois, ton poli et simple.`;

// ---------- 1) Suivi des courriels ----------
async function classify(rows) {
  if (!rows.length) return {};
  const prompt = `${CONTEXT}
Voici des conversations de la boîte courriel de l'entreprise dont le DERNIER message vient de l'extérieur (personne n'a répondu après).
Pour chacune, dis si quelqu'un de l'entreprise doit répondre ou agir.
Retourne UNIQUEMENT un tableau JSON, un objet par conversation, dans le même ordre:
[{"i": index, "cat": "client" | "fournisseur" | "admin" | "pub" | "autre", "need": true si une personne attend une réponse ou une action de l'entreprise (demande de service, soumission, question, rendez-vous, plainte, document à signer…), false pour une infolettre, publicité, notification automatique, reçu, facture fournisseur déjà envoyée, confirmation sans question, "sum": résumé en une phrase courte (max 18 mots), "act": action suggérée en quelques mots (ex. « Appeler pour fixer un rendez-vous », « Envoyer une soumission »), "urg": 1 (peut attendre) à 3 (urgent: fuite, dégât d'eau, pas d'eau chaude, client fâché)}]

${rows.map((r, i) => `#${i} De: ${r.from} | Sujet: ${r.subject} | ${r.count} message(s)\n${r.snippet}`).join('\n\n')}`;
  const d = await claude({ model: FAST_MODEL, max_tokens: 4000, messages: [{ role: 'user', content: prompt }] }, 40000);
  const arr = parseJson(textOut(d)) || [];
  const out = {};
  for (const x of Array.isArray(arr) ? arr : []) {
    const r = rows[Number(x.i)];
    if (r) out[r.key] = { cat: String(x.cat || 'autre'), need: !!x.need, sum: String(x.sum || '').slice(0, 200), act: String(x.act || '').slice(0, 120), urg: Math.min(3, Math.max(1, Number(x.urg) || 1)) };
  }
  return out;
}

export async function scanInbox(redis) {
  const token = await getAccessToken(redis);
  const state = (await redis.get(STATE_KEY)) || {};
  let me = state.me;
  if (!me) { const p = await gmail(token, 'profile'); me = String(p.emailAddress || '').toLowerCase(); }
  const supQ = SUPPLIERS.map((s) => (s.includes('.') || s.includes('@') ? s : `*${s}*`)).filter((s) => !s.startsWith('*')).join(' OR ');
  const q = `in:inbox newer_than:14d -category:promotions -category:social -category:forums${supQ ? ` -from:(${supQ})` : ''}`;
  const list = await gmail(token, 'threads?maxResults=40&q=' + encodeURIComponent(q));
  const threads = await inChunks((list.threads || []).map((t) => t.id), 10, (id) =>
    gmail(token, `threads/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`).catch(() => null));

  const rows = [];
  for (const t of threads) {
    if (!t || !(t.messages || []).length) continue;
    const msgs = t.messages.filter((m) => !(m.labelIds || []).includes('DRAFT'));
    const last = msgs[msgs.length - 1];
    if (!last) continue;
    const from = hdr(last, 'From');
    const fromEmail = emailOf(from);
    const mine = (last.labelIds || []).includes('SENT') || (me && fromEmail === me) || /plomberierevolution/i.test(fromEmail);
    if (mine) continue; // dernier message = nous → répondu
    if (SUPPLIERS.some((s) => fromEmail.includes(s.toLowerCase()))) continue;
    const firstSubject = hdr(msgs[0], 'Subject') || hdr(last, 'Subject');
    rows.push({
      key: t.id + ':' + last.id, tid: t.id, mid: last.id, from: nameOf(from), fromEmail,
      subject: firstSubject.slice(0, 160), snippet: String(last.snippet || '').slice(0, 300),
      at: Number(last.internalDate) || Date.now(), count: msgs.length,
      unread: (last.labelIds || []).includes('UNREAD'),
    });
  }

  const cls = state.cls || {};
  const fresh = rows.filter((r) => !cls[r.key]);
  if (fresh.length) {
    try { Object.assign(cls, await classify(fresh.slice(0, 30))); } catch (e) { console.error('assistant classify:', e.message); }
  }
  const keep = {};
  for (const r of rows) if (cls[r.key]) keep[r.key] = cls[r.key];
  const done = state.done || {};
  const items = rows.map((r) => ({ ...r, ...(keep[r.key] || { cat: 'autre', need: true, sum: r.snippet.slice(0, 140), act: '', urg: 1, pending: true }) }))
    .filter((r) => r.need && done[r.tid] !== r.mid)
    .sort((a, b) => b.urg - a.urg || a.at - b.at);
  const next = { ...state, me, at: Date.now(), items, cls: keep, ignored: rows.length - items.length };
  await redis.set(STATE_KEY, next);
  return next;
}

export async function getState(redis) {
  const s = (await redis.get(STATE_KEY)) || {};
  return { at: s.at || 0, me: s.me || '', items: s.items || [], ignored: s.ignored || 0 };
}

export async function markDone(redis, tid, undo) {
  const s = (await redis.get(STATE_KEY)) || {};
  const done = s.done || {};
  const it = (s.items || []).find((x) => x.tid === tid);
  if (undo) delete done[tid]; else if (it) done[tid] = it.mid;
  // garde seulement les 300 derniers
  const keys = Object.keys(done); if (keys.length > 300) keys.slice(0, keys.length - 300).forEach((k) => delete done[k]);
  const items = undo ? s.items : (s.items || []).filter((x) => x.tid !== tid);
  await redis.set(STATE_KEY, { ...s, done, items });
  return { ok: true, items };
}

// Deux fois par jour (8 h et 13 h, Toronto) depuis pushcheck: relit la boîte et avertit pour les courriels sans réponse depuis 24 h
export async function mailWatch(redis, sendAll, date, min) {
  const slot = min >= 13 * 60 ? 'pm' : min >= 8 * 60 ? 'am' : '';
  if (!slot || min > 21 * 60) return false;
  const s0 = (await redis.get(STATE_KEY)) || {};
  if (s0.slot === date + slot) return false;
  await redis.set(STATE_KEY, { ...s0, slot: date + slot }); // pas de 2e essai dans ce créneau même en cas d'erreur
  const s = await scanInbox(redis);
  const pushed = s.pushed || {};
  const late = (s.items || []).filter((x) => Date.now() - x.at >= WAIT_ALERT_MS && !pushed[x.key]);
  if (!late.length) return false;
  late.forEach((x) => { pushed[x.key] = date; });
  const pk = Object.keys(pushed); if (pk.length > 300) pk.slice(0, pk.length - 300).forEach((k) => delete pushed[k]);
  await redis.set(STATE_KEY, { ...s, slot: date + slot, pushed });
  const n = late.length;
  await sendAll({
    title: `📬 ${n} courriel${n > 1 ? 's' : ''} sans réponse depuis plus de 24 h`,
    body: late.slice(0, 3).map((x) => `${x.from}: ${x.sum || x.subject}`).join('\n') + (n > 3 ? `\n… et ${n - 3} autre(s)` : ''),
    tag: 'mail-wait', url: '/?tab=schedule&mail=1',
  });
  return true;
}

// ---------- 2) Brouillon de réponse dans Gmail ----------
const mimeWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=');

export async function draftReply(redis, tid, hint, who) {
  const token = await getAccessToken(redis);
  const t = await gmail(token, `threads/${encodeURIComponent(tid)}?format=full`);
  const msgs = (t.messages || []).filter((m) => !(m.labelIds || []).includes('DRAFT'));
  if (!msgs.length) throw new Error('Conversation introuvable');
  const last = msgs[msgs.length - 1];
  const convo = msgs.slice(-5).map((m) => `--- De: ${hdr(m, 'From')} | Date: ${hdr(m, 'Date')}\n${cleanBody(textOf(m.payload)).slice(0, 2500)}`).join('\n\n');
  const subject = hdr(msgs[0], 'Subject') || hdr(last, 'Subject');
  const events = (await redis.get(SCHEDULE_KEY)) || [];
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
  const soon = events.filter((e) => e && e.date >= today && e.status !== 'cancelled').sort((a, b) => (a.date + (a.time || '') < b.date + (b.time || '') ? -1 : 1)).slice(0, 25)
    .map((e) => `${e.date}${e.endDate && e.endDate !== e.date ? '→' + e.endDate : ''} ${e.allDay ? 'journée' : e.time || ''} ${e.title || e.clientName || ''}`).join('\n');
  const prompt = `${CONTEXT}
Écris une RÉPONSE au dernier message de cette conversation courriel, au nom de Plomberie Révolution${who ? ` (rédigée pour ${who})` : ''}.
Règles: courte et claire, polie, en français (en anglais seulement si le client écrit en anglais). Ne promets pas de prix précis ni de date précise sauf si la consigne le dit; propose plutôt de fixer un moment ou de passer voir. N'invente rien. Termine par « Merci,\\nPlomberie Révolution ». Pas d'objet, pas de « Bonjour [nom] » inventé si le nom est inconnu.
${hint ? `Consigne de ${who || "l'utilisateur"}: ${hint}\n` : ''}
Prochains rendez-vous à l'horaire (pour savoir quand on est occupé, ne pas les dévoiler):
${soon || '(aucun)'}

Conversation (du plus ancien au plus récent):
${convo}

Réponds avec le TEXTE du courriel seulement.`;
  const d = await claude({ model: MODEL, max_tokens: 1200, messages: [{ role: 'user', content: prompt }] }, 45000);
  const body = textOut(d);
  if (!body) throw new Error('Réponse vide');
  const replyTo = hdr(last, 'Reply-To') || hdr(last, 'From');
  const msgId = hdr(last, 'Message-ID') || hdr(last, 'Message-Id');
  const refs = [hdr(last, 'References'), msgId].filter(Boolean).join(' ');
  const subj = /^re\s*:/i.test(subject) ? subject : 'Re: ' + subject;
  const mime = [
    `To: ${replyTo}`,
    `Subject: ${mimeWord(subj)}`,
    ...(msgId ? [`In-Reply-To: ${msgId}`, `References: ${refs}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(body, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n'),
  ].join('\r\n');
  const raw = Buffer.from(mime, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  try {
    const dr = await gmail(token, 'drafts', { method: 'POST', body: JSON.stringify({ message: { raw, threadId: tid } }) });
    return { ok: true, draftId: dr.id, body, to: replyTo };
  } catch (e) {
    if (e.status === 403 || e.status === 401) return { ok: false, needScope: true, body, to: replyTo };
    throw e;
  }
}

// ---------- 3) Questions à l'assistant ----------
const evLine = (e) => [e.date + (e.endDate && e.endDate !== e.date ? '→' + e.endDate : ''), e.allDay ? 'journée' : e.time || '', e.title || '', e.clientName && e.clientName !== e.title ? 'client: ' + e.clientName : '', e.address ? 'adr: ' + e.address : '', e.type ? 'type: ' + e.type : '', e.status && e.status !== 'scheduled' ? 'statut: ' + e.status : '', e.invoiced ? 'facturé' : '', e.clientEmail ? 'courriel: ' + e.clientEmail : '', e.clientPhone ? 'tél: ' + e.clientPhone : '', e.notes ? 'notes: ' + String(e.notes).replace(/\s+/g, ' ').slice(0, 140) : ''].filter(Boolean).join(' | ');

const TOOLS = [
  { name: 'search_emails', description: "Cherche dans la boîte courriel de l'entreprise (syntaxe de recherche Gmail: from:, to:, subject:, newer_than:7d, in:sent, etc.). Retourne jusqu'à 10 courriels (id, de, à, sujet, date, extrait).", input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'read_email', description: "Lit le texte complet d'un courriel par son id (obtenu avec search_emails).", input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'search_schedule', description: "Cherche dans TOUT l'horaire (y compris les anciens rendez-vous) par mot (nom de client, adresse, titre). Retourne jusqu'à 25 rendez-vous.", input_schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
];
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

async function runTool(name, input, ctx) {
  try {
    if (name === 'search_schedule') {
      const words = norm(input.text).split(/\s+/).filter(Boolean);
      const hits = ctx.events.filter((e) => { const h = norm([e.title, e.clientName, e.address, e.notes, e.clientEmail].join(' ')); return words.every((w) => h.includes(w)); })
        .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 25);
      return hits.length ? hits.map(evLine).join('\n') : 'Aucun rendez-vous trouvé.';
    }
    if (!ctx.token) ctx.token = await getAccessToken(ctx.redis);
    if (name === 'search_emails') {
      const l = await gmail(ctx.token, 'messages?maxResults=10&q=' + encodeURIComponent(String(input.query || '')));
      const msgs = await inChunks((l.messages || []).map((m) => m.id), 10, (id) =>
        gmail(ctx.token, `messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`).catch(() => null));
      const rows = msgs.filter(Boolean).map((m) => `id: ${m.id} | De: ${hdr(m, 'From')} | À: ${hdr(m, 'To')} | Sujet: ${hdr(m, 'Subject')} | ${hdr(m, 'Date')}${(m.labelIds || []).includes('SENT') ? ' | (envoyé par nous)' : ''}\n  ${m.snippet || ''}`);
      return rows.length ? rows.join('\n') : 'Aucun courriel trouvé.';
    }
    if (name === 'read_email') {
      const m = await gmail(ctx.token, `messages/${encodeURIComponent(String(input.id || ''))}?format=full`);
      return `De: ${hdr(m, 'From')}\nÀ: ${hdr(m, 'To')}\nSujet: ${hdr(m, 'Subject')}\nDate: ${hdr(m, 'Date')}\n\n${cleanBody(textOf(m.payload)).slice(0, 5000)}`;
    }
  } catch (e) { return 'Erreur: ' + e.message; }
  return 'Outil inconnu';
}

export async function ask(redis, question, history, who) {
  const started = Date.now();
  const [events, orders, st] = await Promise.all([redis.get(SCHEDULE_KEY), redis.get(ORDERS_KEY), redis.get(STATE_KEY)]);
  const evs = Array.isArray(events) ? events.filter(Boolean) : [];
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
  const time = now.toLocaleTimeString('fr-CA', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit' });
  const shift = (n) => new Date(new Date(today + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
  const near = evs.filter((e) => (e.endDate || e.date) >= shift(-21) && e.date <= shift(45)).sort((a, b) => (a.date + (a.time || '') < b.date + (b.time || '') ? -1 : 1));
  const late = lateToInvoice(evs, today);
  const mails = ((st && st.items) || []);
  const system = `${CONTEXT}
Tu es l'assistant de bureau de l'entreprise, dans leur application de gestion. Tu parles à ${who || "l'utilisateur"}. Nous sommes le ${today} (${now.toLocaleDateString('fr-CA', { timeZone: 'America/Toronto', weekday: 'long' })}), il est ${time} (heure de Montréal).
Réponds en français, court et concret (souvent lu sur un téléphone ou à voix haute): quelques phrases ou une petite liste. Pas de tableaux Markdown.
Tu peux consulter l'horaire, la liste À facturer, la liste À commander, les courriels en attente de réponse, et chercher/lire des courriels avec les outils. Tu ne peux RIEN modifier ni envoyer: si on te demande d'agir (ajouter un rendez-vous, envoyer un courriel…), explique où le faire dans l'app (ex. « Agenda → + », « 📬 Courriels à répondre → ✍️ Préparer une réponse »). N'invente jamais un rendez-vous, un montant ou un courriel.

HORAIRE (21 jours passés → 45 jours à venir; plus ancien: outil search_schedule):
${near.map(evLine).join('\n') || '(vide)'}

À FACTURER (chantiers finis depuis ≥ 3 jours, pas encore facturés dans Sage): ${late.length ? late.map((e) => `${e.date} ${e.clientName || e.title}`).join('; ') : 'aucun'}

À COMMANDER: ${(orders || []).filter((o) => !o.ordered).map((o) => `${o.qty ? o.qty + '× ' : ''}${o.text}${o.sup ? ' (' + o.sup + ')' : ''}`).join('; ') || 'rien'}

COURRIELS SANS RÉPONSE (dernière vérification ${st && st.at ? new Date(st.at).toLocaleString('fr-CA', { timeZone: 'America/Toronto' }) : 'jamais'}):
${mails.map((m) => `- ${m.from} <${m.fromEmail}> | ${m.subject} | reçu ${new Date(m.at).toLocaleString('fr-CA', { timeZone: 'America/Toronto' })} | ${m.sum}`).join('\n') || 'aucun'}`;

  const msgs = [];
  for (const h of (Array.isArray(history) ? history : []).slice(-10)) {
    if (h && (h.role === 'user' || h.role === 'assistant') && h.text) msgs.push({ role: h.role, content: String(h.text).slice(0, 3000) });
  }
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  msgs.push({ role: 'user', content: String(question).slice(0, 2000) });
  const ctx = { redis, events: evs, token: null };
  for (let round = 0; round < 6; round++) {
    const left = 55000 - (Date.now() - started);
    if (left < 8000) break;
    const d = await claude({ model: MODEL, max_tokens: 1500, system, tools: TOOLS, messages: msgs }, left - 2000);
    if (d.stop_reason !== 'tool_use') return { answer: textOut(d) || '(pas de réponse)' };
    msgs.push({ role: 'assistant', content: d.content });
    const uses = d.content.filter((c) => c.type === 'tool_use');
    const results = await Promise.all(uses.map(async (u) => ({ type: 'tool_result', tool_use_id: u.id, content: String(await runTool(u.name, u.input || {}, ctx)).slice(0, 12000) })));
    msgs.push({ role: 'user', content: results });
  }
  return { answer: "Désolé, la recherche a pris trop de temps. Essaie une question plus précise." };
}

// ---------- Routeur (api/catalog-data.js?assist=1) ----------
export async function handleAssistant(req, res, redis) {
  if (req.method === 'GET') return res.status(200).json(await getState(redis));
  let b = req.body; if (typeof b === 'string') b = JSON.parse(b || '{}');
  b = b || {};
  const who = String(b.by || '').slice(0, 40);
  try {
    if (b.action === 'scan') { const s = await scanInbox(redis); return res.status(200).json({ at: s.at, me: s.me, items: s.items, ignored: s.ignored }); }
    if (b.action === 'done') return res.status(200).json(await markDone(redis, String(b.tid || ''), !!b.undo));
    if (b.action === 'draft') return res.status(200).json(await draftReply(redis, String(b.tid || ''), String(b.hint || '').slice(0, 600), who));
    if (b.action === 'ask') {
      if (!String(b.question || '').trim()) return res.status(400).json({ error: 'Question vide' });
      return res.status(200).json(await ask(redis, b.question, b.history, who));
    }
  } catch (e) {
    console.error('assistant error:', e);
    const msg = /non connecté/i.test(e.message) ? 'Gmail n’est pas connecté.' : e.message;
    return res.status(500).json({ error: msg });
  }
  return res.status(400).json({ error: 'Action invalide' });
}
