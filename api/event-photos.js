import { Redis } from '@upstash/redis';
import { requireAuth } from './_auth.js';

// Photos des rendez-vous (max 4 par rendez-vous, déjà réduites côté navigateur)
const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

const keyFor = (id) => `plombinvoice_event_photos_${id}`;
const MAX_PHOTOS = 4;

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  try {
    if (req.method === 'GET') {
      const id = req.query && req.query.id;
      if (!id) return res.status(400).json({ error: 'ID manquant' });
      const photos = (await redis.get(keyFor(String(id)))) || [];
      return res.status(200).json({ photos });
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body);
      const { action, id, photo, index } = body || {};
      if (!id) return res.status(400).json({ error: 'ID manquant' });
      const photos = (await redis.get(keyFor(String(id)))) || [];

      if (action === 'add') {
        if (!photo) return res.status(400).json({ error: 'Photo manquante' });
        if (photos.length >= MAX_PHOTOS) return res.status(400).json({ error: `Maximum ${MAX_PHOTOS} photos` });
        const next = [...photos, photo];
        await redis.set(keyFor(String(id)), next);
        return res.status(200).json({ ok: true, photos: next });
      }

      if (action === 'remove') {
        const next = photos.filter((_, i) => i !== index);
        if (next.length) await redis.set(keyFor(String(id)), next);
        else await redis.del(keyFor(String(id)));
        return res.status(200).json({ ok: true, photos: next });
      }

      return res.status(400).json({ error: 'Action invalide' });
    }

    res.status(405).end();
  } catch (e) {
    console.error('event-photos error:', e);
    res.status(500).json({ error: e.message });
  }
}
