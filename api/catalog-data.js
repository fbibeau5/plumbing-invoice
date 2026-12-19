import { Redis } from '@upstash/redis';
import { requireAuth, handleAuth } from './_auth.js';
import { handleStock } from './_stock.js';
import { handleFinance } from './_finance.js';
import { handleAssistant } from './_assistant.js';

export const config = { maxDuration: 60 };

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

const CATALOG_KEY = 'revfact_custom_catalog_v1';
const MARGINS_KEY = 'plombinvoice_margins_v1';
const TTL = 60 * 60 * 24 * 365 * 5; // 5 ans

export default async function handler(req, res) {
  if (req.query && req.query.auth) return handleAuth(req, res, redis);
  if (!requireAuth(req, res)) return;

  try {
    if (req.query && req.query.stock) return await handleStock(req, res, redis);
    if (req.query && req.query.fin) return await handleFinance(req, res, redis);
    if (req.query && req.query.assist) return await handleAssistant(req, res, redis);

    // Marges par catégorie partagées entre les appareils
    if (req.query && req.query.margins) {
      if (req.method === 'GET') return res.status(200).json((await redis.get(MARGINS_KEY)) || null);
      let b = req.body; if (typeof b === 'string') b = JSON.parse(b);
      const m = b && b.margins;
      if (!m || typeof m !== 'object') return res.status(400).json({ error: 'Marges invalides' });
      const clean = {};
      for (const [k, v] of Object.entries(m)) { const n = Number(v); if (n > 0 && n < 0.95) clean[String(k).slice(0, 60)] = n; }
      await redis.set(MARGINS_KEY, clean);
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'GET') {
      const data = (await redis.get(CATALOG_KEY)) || {};
      return res.status(200).json(data);
    }

    if (req.method === 'POST') {
      let body = req.body;
      if (typeof body === 'string') body = JSON.parse(body);
      const { action, product, code } = body || {};

      const existing = (await redis.get(CATALOG_KEY)) || {};

      if (action === 'save') {
        if (!product || !product.code) {
          return res.status(400).json({ error: 'Produit invalide' });
        }
        existing[String(product.code)] = product;
        await redis.set(CATALOG_KEY, existing, { ex: TTL });
        return res.status(200).json({ ok: true, count: Object.keys(existing).length });
      }

      if (action === 'saveMany') { // plusieurs produits d'un coup (recalcul des prix après un changement de marge)
        const list = Array.isArray(body.products) ? body.products : [];
        let n = 0;
        for (const p of list) { if (p && p.code != null) { existing[String(p.code)] = p; n++; } }
        if (n) await redis.set(CATALOG_KEY, existing, { ex: TTL });
        return res.status(200).json({ ok: true, saved: n, count: Object.keys(existing).length });
      }

      if (action === 'delete') {
        if (!code) return res.status(400).json({ error: 'Code manquant' });
        delete existing[String(code)];
        await redis.set(CATALOG_KEY, existing, { ex: TTL });
        return res.status(200).json({ ok: true, count: Object.keys(existing).length });
      }

      return res.status(400).json({ error: 'Action invalide' });
    }

    res.status(405).end();
  } catch (e) {
    console.error('catalog-data error:', e);
    res.status(500).json({ error: e.message });
  }
}
