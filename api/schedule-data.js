import { Redis } from '@upstash/redis';
import { isAuthed } from './_auth.js';
import { sendReminderEmail } from './_reminder.js';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

const SCHEDULE_KEY = 'plombinvoice_schedule_v1';
const VAPID_KEY = 'plombinvoice_vapid_v1';
const PUSH_SUBS_KEY = 'plombinvoice_push_subs_v1';
const CLIENT_REM_KEY = 'plombinvoice_client_reminders_sent_v1'; // « id:date » des rappels clients déjà envoyés
const PUSH_SENT_KEY = 'plombinvoice_push_sent_v1'; // ids de rendez-vous déjà notifiés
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
async function sendAll(payload) {
  await vapid();
  const webpush = await getWp();
  const subs = (await redis.get(PUSH_SUBS_KEY)) || [];
  const alive = [];
  let sent = 0;
  for (const s of subs) {
    try { await webpush.sendNotification(s.sub, JSON.stringify(payload)); alive.push(s); sent++; }
    catch (e) { if (!(e && (e.statusCode === 404 || e.statusCode === 410))) alive.push(s); }
  }
  if (alive.length !== subs.length) await redis.set(PUSH_SUBS_KEY, alive);
  return { sent, devices: subs.length };
}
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
          if (due.length) await redis.set(PUSH_SENT_KEY, [...sent].slice(-400));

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
          return res.status(200).json({ ok: true, date, min, checked: events.length, notified: results.length, devices: results.length ? results[0].devices : undefined, clientReminders, clientErrors });

    } catch (e) { console.error('pushcheck error:', e); return res.status(500).json({ error: e.message }); }
  }

  if (!isAuthed(req) && !authorized(req)) return res.status(401).json({ error: 'Non connecté' });

  try {
    if (req.method === 'GET') {
      if (req.query && req.query.vapid) { const k = await vapid(); return res.status(200).json({ publicKey: k.publicKey }); }
      const data = (await redis.get(SCHEDULE_KEY)) || [];
      return res.status(200).json(data);
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body);
      const { action, event, id, fields } = body || {};
      const existing = (await redis.get(SCHEDULE_KEY)) || [];

      const sortByDate = arr =>
        [...arr].sort((a, b) =>
          new Date(a.date + 'T' + (a.time || '00:00')) -
          new Date(b.date + 'T' + (b.time || '00:00'))
        );

      if (action === 'add') {
        if (!event || !event.id) return res.status(400).json({ error: 'Événement invalide' });
        const filtered = existing.filter(e => e.id !== event.id);
        const updated = sortByDate([event, ...filtered]);
        await redis.set(SCHEDULE_KEY, updated);
        return res.status(200).json({ ok: true, count: updated.length });
      }

      if (action === 'pushSubscribe') {
        if (!body.sub || !body.sub.endpoint) return res.status(400).json({ error: 'Abonnement invalide' });
        const subs = ((await redis.get(PUSH_SUBS_KEY)) || []).filter(s => s.sub.endpoint !== body.sub.endpoint);
        subs.push({ sub: body.sub, device: String(body.device || '').slice(0, 60), at: new Date().toISOString() });
        await redis.set(PUSH_SUBS_KEY, subs);
        return res.status(200).json({ ok: true, devices: subs.length });
      }

      if (action === 'pushTest') {
        const r = await sendAll({ title: 'Test des rappels', body: 'Ça fonctionne! Tu recevras un rappel avant chaque rendez-vous.', tag: 'test', url: '/' });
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
        const updated = sortByDate(existing.map(e => e.id === id ? { ...e, ...fields } : e));
        await redis.set(SCHEDULE_KEY, updated);
        return res.status(200).json({ ok: true });
      }

      if (action === 'delete') {
        if (!id) return res.status(400).json({ error: 'ID manquant' });
        const updated = existing.filter(e => e.id !== id);
        await redis.set(SCHEDULE_KEY, updated);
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
