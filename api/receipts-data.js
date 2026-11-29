import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Index = liste des reçus SANS la photo (léger). Chaque photo est stockée à part.
const INDEX_KEY = 'plombinvoice_receipts_v1';
const photoKey = (id) => `plombinvoice_receipt_photo_${id}`;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');

  try {
    if (req.method === 'GET') {
      // GET ?photo=<id> -> retourne la photo d'un reçu
      if (req.query && req.query.photo) {
        const photo = await redis.get(photoKey(String(req.query.photo)));
        if (!photo) return res.status(404).json({ error: 'Photo introuvable' });
        return res.status(200).json({ photo });
      }
      const list = (await redis.get(INDEX_KEY)) || [];
      return res.status(200).json(list);
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body);
      const { action, receipt, photo, id, fields } = body || {};

      const list = (await redis.get(INDEX_KEY)) || [];

      if (action === 'add') {
        if (!receipt || !receipt.id) return res.status(400).json({ error: 'Reçu invalide' });
        if (photo) await redis.set(photoKey(receipt.id), photo);
        const next = [receipt, ...list.filter((r) => r.id !== receipt.id)];
        await redis.set(INDEX_KEY, next);
        return res.status(200).json({ ok: true, count: next.length });
      }

      if (action === 'update') {
        if (!id) return res.status(400).json({ error: 'ID manquant' });
        const next = list.map((r) => (r.id === id ? { ...r, ...fields, id } : r));
        await redis.set(INDEX_KEY, next);
        return res.status(200).json({ ok: true });
      }

      if (action === 'delete') {
        if (!id) return res.status(400).json({ error: 'ID manquant' });
        const next = list.filter((r) => r.id !== id);
        await redis.set(INDEX_KEY, next);
        await redis.del(photoKey(id));
        return res.status(200).json({ ok: true, count: next.length });
      }

      return res.status(400).json({ error: 'Action invalide' });
    }

    res.status(405).end();
  } catch (e) {
    console.error('receipts-data error:', e);
    res.status(500).json({ error: e.message });
  }
}
