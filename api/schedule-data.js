import { Redis } from '@upstash/redis';
import { isAuthed } from './_auth.js';
import { sendReminderEmail } from './_reminder.js';
import { financeReminder } from './_finance.js';
import { savingsAlert } from './_savings.js';
import { invoiceReminder } from './_invoiceRemind.js';
import { quoteNotify } from './_quote.js';
import { mailWatch } from './_assistant.js';
import { findOverlaps, diffEvent, buildMessage } from './_schedule-changes.js';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

const SCHEDULE_KEY = 'plombinvoice_schedule_v1';
const VAPID_KEY = 'plombinvoice_vapid_v1';
const PUSH_SUBS_KEY = 'plombinvoice_push_subs_v1';
const CLIENT_REM_KEY = 'plombinvoice_client_reminders_sent_v1'; // « id:date » des rappels clients déjà envoyés
const PUSH_SENT_KEY = 'plombinvoice_push_sent_v1'; // ids de rendez-vous déjà notifiés
const LOG_KEY = 'plombinvoice_schedule_log_v1'; // journal des modifications de l'horaire (300 max, le plus récent d'abord)
const ORDERS_KEY = 'plombinvoice_order_list_v1'; // liste « à commander » partagée: [{id,text,qty,sup,by,at,ordered,orderedBy,orderedAt}]
const DEFAULT_REM = ['eve']; // rappels par défaut d'un rendez-vous: la veille à 17 h
const LEAD_MIN = 15; // on prévient jusqu'à 15 min avant le début

// Clés VAPID générées une seule fois et gardées dans Redis (aucune variable d'environnement à saisir)
// web-push est chargé seulement quand on en a besoin: l'agenda ne dépend jamais de lui
let wp = null;
async function getWp() { if (!wp) { const m = await import('web-push'); wp = m.default && m.default.sendNotification ? m.default : m; } return wp; }
async function vapid() {
  const webpush = await getWp();
  let k = await redis.get(VAPID_KEY);
  if (!k || !k.publicKey) { k = webpush.generateVAPIDKeys(); await redis.set(VAPID_KEY, k); }
  webpush.setVapidDetails('mailto:info@plomberierevolution.ca', k.publicKey, k.privateKey);
  return k;
}
const torontoNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
};
// Pause des vacances (demande de Bibe, 19 déc. 2026): aucune notification push avant cette date (heure de Toronto).
// Les rappels pendant la pause sont marqués comme traités par les appelants: pas de rafale au retour.
const PUSH_PAUSE_UNTIL = '2027-01-06';
async function sendAll(payload, exceptWho, onlyWho, force) {
  if (!force && torontoNow().date < PUSH_PAUSE_UNTIL) return { sent: 0, devices: 0, paused: true };
  await vapid();
  const webpush = await getWp();
  const subs = (await redis.get(PUSH_SUBS_KEY)) || [];
  const alive = [];
  let sent = 0;
  const skip = String(exceptWho || '').trim().toLowerCase();
  const only = String(onlyWho || '').trim().toLowerCase(); // si précisé: seulement les appareils de cette personne (ceux sans nom reçoivent quand même)
  for (const s of subs) {
    // L'auteur de la modification ne reçoit pas sa propre notification (appareils sans nom: on envoie quand même)
    if (skip && String(s.who || '').trim().toLowerCase() === skip) { alive.push(s); continue; }
    if (only && s.who && String(s.who).trim().toLowerCase() !== only) { alive.push(s); continue; }
    try { await webpush.sendNotification(s.sub, JSON.stringify(payload)); alive.push(s); sent++; }
    catch (e) { if (!(e && (e.statusCode === 404 || e.statusCode === 410))) alive.push(s); }
  }
  if (alive.length !== subs.length) await redis.set(PUSH_SUBS_KEY, alive);
  return { sent, devices: subs.length };
}
// Journal + notification à l'autre personne. Ne fait jamais échouer l'enregistrement du rendez-vous.
async function recordChange({ type, by, ev, changes = [], overlaps = [] }) {
  try {
    const { title, body } = buildMessage({ type, by, ev, changes, overlaps });
    const log = (await redis.get(LOG_KEY)) || [];
    log.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      at: new Date().toISOString(), by: by || '', type, evId: ev.id, title: ev.title || '', summary: title, detail: body,
      changes: changes.map(({ label, from, to }) => ({ label, from, to })), overlaps: overlaps.map((o) => o.title),
    });
    await redis.set(LOG_KEY, log.slice(0, 300));
    await sendAll({ title, body, tag: 'chg-' + ev.id, url: type === 'delete' ? '/' : '/?open=' + encodeURIComponent(ev.id) }, by);
  } catch (e) { console.error('schedule change notify error:', e); }
}
// UNE seule notification pour tous les articles ajoutés depuis la dernière (même si la liste est longue)
async function notifyOrders(list, olderThanMs = 0) {
  const now = Date.now();
  const fresh = list.filter((x) => x.np && !x.ordered && now - new Date(x.at).getTime() >= olderThanMs);
  if (!fresh.length) return list;
  const next = list.map((x) => (x.np && fresh.includes(x) ? { ...x, np: false } : x));
  await redis.set(ORDERS_KEY, next);
  try {
    const left = next.filter((x) => !x.ordered).length;
    const one = (x) => (x.qty ? x.qty + ' × ' : '') + x.text;
    const by = fresh[0].by || '';
    const body = fresh.length === 1
      ? one(fresh[0]) + (fresh[0].sup ? ' (' + fresh[0].sup + ')' : '') + (by ? ' — ajouté par ' + by : '')
      : fresh.length + ' articles ajoutés' + (by ? ' par ' + by : '') + ': ' + fresh.slice(0, 3).map(one).join(', ') + (fresh.length > 3 ? '…' : '') + ' · ' + left + ' à commander';
    await sendAll({ title: '🛒 À commander', body, tag: 'order-add', url: '/?tab=schedule&orders=1' }, by);
  } catch (e) { console.error('order push error:', e); }
  return next;
}
const cleanBy = (v) => String(v || '').trim().slice(0, 40);

const authorized = (req) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const h = String(req.headers.authorization || '');
  return h === `Bearer ${secret}` || (req.query && req.query.key === secret);
};

export default async function handler(req, res) {
  // Déclencheur (GET ou POST, ex: QStash): rappel des rendez-vous qui commencent dans les 15 prochaines minutes
  if (req.query && req.query.pushcheck) {
    try {
          // Pas de secret ici: le déclencheur n'envoie que les rappels dus (une fois chacun) et ne renvoie que des totaux.
          const { date, min } = torontoNow();
          const events = (await redis.get(SCHEDULE_KEY)) || [];
          const sent = new Set((await redis.get(PUSH_SENT_KEY)) || []);
          const due = events.filter(e => e.date <= date && (e.endDate || e.date) >= date && e.time && e.status !== 'cancelled' && e.status !== 'completed' && !e.allDay && !(e.timeLog || []).some(x => new Date(x.s).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }) === date) && !sent.has(e.id + ':' + date)).filter(e => {
            const [h, m] = e.time.split(':').map(Number); const diff = h * 60 + m - min; return diff <= LEAD_MIN && diff >= -30;
          });
          const results = [];
          for (const e of due) {
            const r = await sendAll({ title: `${e.time} · ${e.title}`, body: (e.address ? e.address + ' — ' : '') + 'Appuie pour pointer « Arrivé »', tag: 'ev-' + e.id, url: '/?arrive=' + encodeURIComponent(e.id) });
            sent.add(e.id + ':' + date); results.push({ id: e.id, ...r });
          }

          // Rappels personnalisés par rendez-vous (veille 17 h, matin 7 h, 1 h / 2 h avant) + message libre à une heure précise.
          // Envoyés aux deux appareils, une seule fois chacun, dans l'heure qui suit l'échéance (le déclencheur passe toutes les 10 min, de 5 h à 22 h 50).
          const dayIdx = (d) => { const [yy, mm, dd] = d.split('-').map(Number); return Math.floor(Date.UTC(yy, mm - 1, dd) / 86400000); };
          const nowAbs = dayIdx(date) * 1440 + min;
          const toMin = (t) => { const [hh, mi] = String(t || '').split(':').map(Number); return (hh || 0) * 60 + (mi || 0); };
          let remNotified = 0;
          for (const e of events) {
            if (!e.date || e.status === 'cancelled' || e.status === 'completed') continue;
            const keys = Array.isArray(e.myRem) ? e.myRem : DEFAULT_REM;
            const when = e.allDay || !e.time ? '' : e.time + ' · ';
            const items = [];
            if (keys.includes('eve')) items.push({ k: 'eve', at: (dayIdx(e.date) - 1) * 1440 + 17 * 60, title: `Demain ${when}${e.title}` });
            if (keys.includes('morning')) items.push({ k: 'morning', at: dayIdx(e.date) * 1440 + 7 * 60, title: `Aujourd'hui ${when}${e.title}` });
            if (e.time && !e.allDay && keys.includes('h2')) items.push({ k: 'h2', at: dayIdx(e.date) * 1440 + toMin(e.time) - 120, title: `Dans 2 h · ${e.time} · ${e.title}` });
            if (e.time && !e.allDay && keys.includes('h1')) items.push({ k: 'h1', at: dayIdx(e.date) * 1440 + toMin(e.time) - 60, title: `Dans 1 h · ${e.time} · ${e.title}` });
            // Alertes « ‼️ matériel important » non chargées: rappel(s) au choix (veille 17 h par défaut, matin 7 h, 2 h / 1 h avant)
            const openMat = (Array.isArray(e.matAlerts) ? e.matAlerts : []).filter((a) => a && a.text && !a.done);
            if (openMat.length) {
              const mk = Array.isArray(e.matRem) ? e.matRem : ['eve'];
              const mbody = openMat.map((a) => '‼️ ' + a.text).join('\n');
              const lab = { eve: 'Demain ', morning: "Aujourd'hui ", h2: 'Dans 2 h · ', h1: 'Dans 1 h · ' };
              const base = dayIdx(e.date) * 1440;
              const at = { eve: base - 1440 + 17 * 60, morning: base + 7 * 60 };
              if (e.time && !e.allDay) { at.h2 = base + toMin(e.time) - 120; at.h1 = base + toMin(e.time) - 60; }
              for (const k of mk) if (at[k] !== undefined) items.push({ k: 'mat:' + k, at: at[k], title: `‼️ À charger — ${lab[k]}${e.title}`, body: mbody });
            }
            if (e.memoText && e.memoDate && e.memoTime) items.push({ k: 'memo:' + e.memoDate + ':' + e.memoTime, at: dayIdx(e.memoDate) * 1440 + toMin(e.memoTime), title: `🔔 ${e.title}`, body: e.memoText });
            for (const it of items) {
              const key = 'rem:' + e.id + ':' + e.date + ':' + it.k;
              const late = nowAbs - it.at;
              if (late < 0 || late > 60 || sent.has(key)) continue;
              await sendAll({ title: it.title, body: it.body || ((e.address ? e.address + ' — ' : '') + 'Appuie pour ouvrir'), tag: 'rem-' + e.id + '-' + it.k, url: '/?open=' + encodeURIComponent(e.id) });
              sent.add(key); remNotified++;
            }
          }

          // Rappel de départ: pointé « Arrivé » mais pas « Parti » une fois l'heure de fin prévue passée (ou 30 min après l'arrivée si on arrive en retard)
          const lastLog = (e) => (e.timeLog || [])[(e.timeLog || []).length - 1];
          const endDue = events.filter(e => e.date <= date && (e.endDate || e.date) >= date && e.time && !e.allDay && e.status !== 'cancelled' && e.status !== 'completed' && !sent.has('end:' + e.id + ':' + date)).filter(e => {
            const l = lastLog(e);
            if (!l || l.e) return false; // pas d'arrivée, ou déjà parti
            const arrived = new Date(l.s);
            if (arrived.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }) !== date) return false; // pointage oublié d'un autre jour: on ne relance pas
            const [h, m] = e.time.split(':').map(Number);
            const endMin = h * 60 + m + Math.round((parseFloat(e.duration) || 1) * 60);
            const arrMin = (Date.now() - arrived.getTime()) / 60000;
            return min >= endMin && arrMin >= 30;
          });
          let leaveNotified = 0;
          for (const e of endDue) {
            const l = lastLog(e);
            await sendAll({ title: `Tu as quitté ${e.title}?`, body: 'Appuie pour pointer « Parti »', tag: 'end-' + e.id, url: '/?leave=' + encodeURIComponent(e.id) }, '', l.w || '');
            sent.add('end:' + e.id + ':' + date); leaveNotified++;
          }
          if (due.length || endDue.length || remNotified) await redis.set(PUSH_SENT_KEY, [...sent].slice(-800));

          // Rappels automatiques aux clients (courriel): la veille, entre 17 h et 19 h (Toronto), si l'interrupteur du rendez-vous est activé
          let clientReminders = 0; const clientErrors = [];
          if (min >= 17 * 60 && min < 19 * 60) {
            try {
              const [y, mo, d] = date.split('-').map(Number);
              const tomorrow = new Date(Date.UTC(y, mo - 1, d + 1)).toISOString().slice(0, 10);
              const cSent = new Set((await redis.get(CLIENT_REM_KEY)) || []);
              const todo = events.filter(e => e.autoReminder && e.clientEmail && e.date === tomorrow && e.status !== 'cancelled' && e.status !== 'completed' && !cSent.has(e.id + ':' + e.date));
              const doneIds = [];
              for (const e of todo) {
                const r = await sendReminderEmail({ ...e, notes: '' }, 'reminder', 'fr'); // sans les notes internes
                if (r.success) { cSent.add(e.id + ':' + e.date); doneIds.push(e.id); clientReminders++; }
                else clientErrors.push({ id: e.id, error: r.error });
              }
              if (doneIds.length) {
                await redis.set(CLIENT_REM_KEY, [...cSent].slice(-400));
                const fresh = (await redis.get(SCHEDULE_KEY)) || [];
                const at = new Date().toISOString();
                await redis.set(SCHEDULE_KEY, fresh.map(e => doneIds.includes(e.id) ? { ...e, autoReminderSentAt: at } : e));
              }
            } catch (err) { console.error('client reminders error:', err); clientErrors.push({ error: err.message }); }
          }
          // Rappel mensuel des relevés (Finances)
          let finReminder = false;
          try { finReminder = await financeReminder(redis, sendAll, date, min); } catch (err) { console.error('finance reminder error:', err); }
          // Prix fournisseurs à vérifier (une fois par jour, dès 8 h)
          let savAlert = false;
          try { savAlert = await savingsAlert(redis, sendAll, date, min); } catch (err) { console.error('savings alert error:', err); }
          // Chantiers terminés depuis 3 jours ou plus pas encore facturés (une fois par jour, dès 8 h)
          let invRemind = false;
          try { invRemind = await invoiceReminder(redis, sendAll, date, min, events); } catch (err) { console.error('invoice reminder error:', err); }
          // Soumissions acceptées par un client → notification aux deux téléphones
          let quotesAccepted = 0;
          try { quotesAccepted = await quoteNotify(redis, sendAll); } catch (err) { console.error('quote notify error:', err); }
          // Assistant: courriels sans réponse depuis 24 h (relecture de la boîte à 8 h et à 13 h seulement)
          let mailPush = false;
          try { mailPush = await mailWatch(redis, sendAll, date, min); } catch (err) { console.error('mail watch error:', err); }
          // Filet de sécurité: articles ajoutés il y a ≥ 3 min dont la notification n'est jamais partie (app fermée pendant l'attente)
          let orderPush = false;
          try { const ol = (await redis.get(ORDERS_KEY)) || []; if (ol.some((x) => x.np)) { const after = await notifyOrders(ol, 3 * 60 * 1000); orderPush = after !== ol; } } catch (err) { console.error('order backstop error:', err); }
          return res.status(200).json({ ok: true, date, min, finReminder, savAlert, invRemind, quotesAccepted, mailPush, orderPush, checked: events.length, notified: results.length, leaveNotified, remNotified, devices: results.length ? results[0].devices : undefined, clientReminders, clientErrors });

    } catch (e) { console.error('pushcheck error:', e); return res.status(500).json({ error: e.message }); }
  }

  if (!isAuthed(req) && !authorized(req)) return res.status(401).json({ error: 'Non connecté' });

  try {
    if (req.method === 'GET') {
      if (req.query && req.query.log) return res.status(200).json((await redis.get(LOG_KEY)) || []);
      if (req.query && req.query.orders) return res.status(200).json((await redis.get(ORDERS_KEY)) || []);
      if (req.query && req.query.vapid) { const k = await vapid(); return res.status(200).json({ publicKey: k.publicKey }); }
      const data = (await redis.get(SCHEDULE_KEY)) || [];
      return res.status(200).json(data);
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body);
      const { action, event, id, fields } = body || {};
      // ── Liste « à commander » (partagée, sans lien avec les rendez-vous) ──
      if (typeof action === 'string' && action.startsWith('order')) {
        const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
        const list = (await redis.get(ORDERS_KEY)) || [];
        const by = cleanBy(body.by);
        let next = list;
        if (action === 'orderAdd') {
          const text = clip(body.text, 200);
          if (!text) return res.status(400).json({ error: 'Texte manquant' });
          const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, qty: clip(body.qty, 20), sup: clip(body.sup, 60), by, at: new Date().toISOString(), ordered: false };
          item.np = true; // notification en attente: envoyée une seule fois pour le lot (action orderNotify, ou filet de sécurité dans pushcheck)
          next = [...list, item];
          await redis.set(ORDERS_KEY, next);
          return res.status(200).json({ ok: true, items: next });
        }
        if (action === 'orderNotify') {
          next = await notifyOrders(list);
          return res.status(200).json({ ok: true, items: next });
        }
        if (action === 'orderToggle') {
          next = list.map((x) => x.id !== body.id ? x : (x.ordered
            ? { ...x, ordered: false, orderedBy: '', orderedAt: '' }
            : { ...x, ordered: true, orderedBy: by, orderedAt: new Date().toISOString() }));
        } else if (action === 'orderEdit') {
          next = list.map((x) => x.id !== body.id ? x : { ...x, text: clip(body.text, 200) || x.text, qty: clip(body.qty, 20), sup: clip(body.sup, 60) });
        } else if (action === 'orderDelete') {
          next = list.filter((x) => x.id !== body.id);
        } else if (action === 'orderClear') {
          next = list.filter((x) => !x.ordered);
        } else {
          return res.status(400).json({ error: 'Action invalide' });
        }
        await redis.set(ORDERS_KEY, next);
        return res.status(200).json({ ok: true, items: next });
      }

      const existing = (await redis.get(SCHEDULE_KEY)) || [];

      const sortByDate = arr =>
        [...arr].sort((a, b) =>
          new Date(a.date + 'T' + (a.time || '00:00')) -
          new Date(b.date + 'T' + (b.time || '00:00'))
        );

      if (action === 'add') {
        if (!event || !event.id) return res.status(400).json({ error: 'Événement invalide' });
        const isNew = !existing.some(e => e.id === event.id);
        const filtered = existing.filter(e => e.id !== event.id);
        const updated = sortByDate([event, ...filtered]);
        await redis.set(SCHEDULE_KEY, updated);
        // Nouveau rendez-vous créé par une personne (pas la resynchronisation d'un appareil: silent)
        if (isNew && !body.silent) await recordChange({ type: 'add', by: cleanBy(body.by), ev: event, overlaps: findOverlaps(event, existing) });
        return res.status(200).json({ ok: true, count: updated.length });
      }

      if (action === 'pushSubscribe') {
        if (!body.sub || !body.sub.endpoint) return res.status(400).json({ error: 'Abonnement invalide' });
        const subs = ((await redis.get(PUSH_SUBS_KEY)) || []).filter(s => s.sub.endpoint !== body.sub.endpoint);
        subs.push({ sub: body.sub, device: String(body.device || '').slice(0, 60), who: cleanBy(body.who), at: new Date().toISOString() });
        await redis.set(PUSH_SUBS_KEY, subs);
        return res.status(200).json({ ok: true, devices: subs.length });
      }

      if (action === 'pushTest') {
        const r = await sendAll({ title: 'Test des rappels', body: 'Ça fonctionne! Tu recevras un rappel avant chaque rendez-vous.', tag: 'test', url: '/' }, '', '', true);
        return res.status(200).json({ ok: true, ...r });
      }

      if (action === 'import') {
        // Import en lot (ex: TimeTree). Ne remplace jamais un événement existant (même id): ré-exécutable sans doublon.
        const list = Array.isArray(body.events) ? body.events.filter(e => e && e.id && e.date) : [];
        const have = new Set(existing.map(e => e.id));
        const fresh = list.filter(e => !have.has(e.id));
        const updated = sortByDate([...existing, ...fresh]);
        await redis.set(SCHEDULE_KEY, updated);
        return res.status(200).json({ ok: true, received: list.length, added: fresh.length, count: updated.length });
      }

      if (action === 'update') {
        if (!id || !fields) return res.status(400).json({ error: 'Données manquantes' });
        const before = existing.find(e => e.id === id);
        const merged = before ? { ...before, ...fields } : null;
        const updated = sortByDate(existing.map(e => e.id === id ? merged : e));
        await redis.set(SCHEDULE_KEY, updated);
        // Seulement date/heure, adresse, statut (pas les notes ni les heures pointées)
        const changes = before ? diffEvent(before, merged) : [];
        if (changes.length) {
          const moved = changes.some(c => c.k === 'when' || c.k === 'status');
          await recordChange({ type: 'update', by: cleanBy(body.by), ev: merged, changes, overlaps: moved ? findOverlaps(merged, existing) : [] });
        }
        return res.status(200).json({ ok: true });
      }

      if (action === 'delete') {
        if (!id) return res.status(400).json({ error: 'ID manquant' });
        const gone = existing.find(e => e.id === id);
        const updated = existing.filter(e => e.id !== id);
        await redis.set(SCHEDULE_KEY, updated);
        if (gone) await recordChange({ type: 'delete', by: cleanBy(body.by), ev: gone });
        return res.status(200).json({ ok: true });
      }

      return res.status(400).json({ error: 'Action invalide' });
    }

    res.status(405).end();
  } catch (e) {
    console.error('schedule-data error:', e);
    res.status(500).json({ error: e.message });
  }
}
