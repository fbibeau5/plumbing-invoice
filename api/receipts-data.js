import { Redis } from '@upstash/redis';
import { requireAuth } from './_auth.js';
import { webIdentify, webDecide, webDecideMin } from './_webid.js';
import { hdLookup, hdAll, hdSetManual } from './_hdref.js';
import { statementsRead, compareAll, applyPaid, LAST_KEY as STMT_LAST_KEY } from './_statements.js';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Index = liste des reçus SANS la photo (léger). Chaque photo est stockée à part.
const INDEX_KEY = 'plombinvoice_receipts_v1';
const TR_KEY = 'plombinvoice_translator_v1'; // règles du Traducteur: [{id, t, m, sl ('*' = tous), at}]
const fold = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const photoKey = (id) => `plombinvoice_receipt_photo_${id}`;


// Facture PDF d'un courriel: relue à la demande depuis Gmail (rien n'est copié dans Redis)
async function gmailPdf(receipt, listOnly, n) {
  const refresh = await redis.get('google_gmail_refresh_token');
  if (!refresh) throw new Error('Gmail non connecté');
  const t = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: refresh,
      grant_type: 'refresh_token',
    }).toString(),
  }).then((r) => r.json());
  if (!t.access_token) throw new Error('Jeton Google refusé');
  const h = { Authorization: 'Bearer ' + t.access_token };
  const base = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/' + receipt.gmailMessageId;
  const msg = await fetch(base + '?format=full', { headers: h }).then((r) => r.json());
  const parts = [];
  const walk = (p) => {
    if (!p) return;
    if (p.filename && /\.pdf$/i.test(p.filename) && p.body && p.body.attachmentId) parts.push(p);
    (p.parts || []).forEach(walk);
  };
  walk(msg.payload);
  if (!parts.length) throw new Error('PDF introuvable dans le courriel');
  if (listOnly) return parts.map((p, i) => ({ index: i, name: p.filename }));
  const suffix = String(receipt.id).split('_').pop();
  const part = n >= 0 && parts[n] ? parts[n] : parts.find((p) => p.body.attachmentId.slice(-6) === suffix) || parts[0];
  const att = await fetch(base + '/attachments/' + part.body.attachmentId, { headers: h }).then((r) => r.json());
  return Buffer.from(att.data.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;

  try {
    if (req.method === 'GET') {
      // GET ?photo=<id> -> retourne la photo d'un reçu
      if (req.query && req.query.photo) {
        const photo = await redis.get(photoKey(String(req.query.photo)));
        if (!photo) return res.status(404).json({ error: 'Photo introuvable' });
        if (req.query.raw) {
          const m = String(photo).match(/^data:(image\/[a-z+]+);base64,(.*)$/);
          if (m) {
            res.setHeader('Content-Type', m[1]);
            res.setHeader('Cache-Control', 'private, max-age=86400');
            return res.status(200).send(Buffer.from(m[2], 'base64'));
          }
        }
        return res.status(200).json({ photo });
      }
      if (req.query && req.query.statements) {
        return res.status(200).json((await redis.get(STMT_LAST_KEY)) || null);
      }
      if (req.query && req.query.hdref) return res.status(200).json(await hdAll(redis)); // prix de référence Home Depot
      if (req.query && req.query.translator) {
        return res.status(200).json((await redis.get(TR_KEY)) || []);
      }
      if (req.query && req.query.suppliers) {
        return res.status(200).json((await redis.get('plombinvoice_supplier_index_v1')) || {});
      }
      if (req.query && req.query.items) {
        const slug = String(req.query.items).replace(/[^a-z0-9-]/g, '');
        return res.status(200).json((await redis.get('plombinvoice_supplier_items_v1_' + slug)) || []);
      }
      if (req.query && req.query.pdfs) {
        const all = (await redis.get(INDEX_KEY)) || [];
        const rec = all.find((r) => r.id === String(req.query.pdfs));
        if (!rec || !rec.gmailMessageId) return res.status(404).json({ error: 'Facture introuvable' });
        return res.status(200).json(await gmailPdf(rec, true));
      }
      if (req.query && req.query.pdf) {
        const all = (await redis.get(INDEX_KEY)) || [];
        const rec = all.find((r) => r.id === String(req.query.pdf));
        if (!rec || !rec.gmailMessageId) return res.status(404).json({ error: 'Facture introuvable' });
        const n = req.query.n !== undefined ? parseInt(req.query.n, 10) : -1;
        const buf = await gmailPdf(rec, false, n);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline; filename="facture.pdf"');
        res.setHeader('Cache-Control', 'private, max-age=3600');
        return res.status(200).send(buf);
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

      if (action === 'dedupe') {
        // Retire les reçus enregistrés deux fois (même courriel + même n° de facture + même total; sinon même id).
        // Garde la meilleure copie (approuvée, reliée à un chantier, la plus complète). dry:true = aperçu seulement.
        const num = (v) => (Number(v) || 0).toFixed(2);
        const keyOf = (r) => (r.gmailMessageId ? r.gmailMessageId + '|' + String(r.invoiceNumber || '').trim() + '|' + num(r.total) : 'id:' + r.id);
        const score = (r) => (r.status !== 'pending' ? 4 : 0) + (r.eventId ? 2 : 0) + (r.job ? 1 : 0) + (r.paid ? 1 : 0);
        const groups = new Map();
        list.forEach((r, i) => { const k = keyOf(r); (groups.get(k) || groups.set(k, []).get(k)).push({ r, i }); });
        const drop = new Set();
        const removed = [];
        for (const g of groups.values()) {
          if (g.length < 2) continue;
          const best = g.slice().sort((x, y) => score(y.r) - score(x.r) || x.i - y.i)[0];
          g.forEach((x) => { if (x !== best) { drop.add(x.i); removed.push({ id: x.r.id, kept: best.r.id, supplier: x.r.supplier, date: x.r.date, invoiceNumber: x.r.invoiceNumber, total: x.r.total, status: x.r.status }); } });
        }
        const next = list.filter((r, i) => !drop.has(i));
        if (!body.dry && removed.length) await redis.set(INDEX_KEY, next);
        return res.status(200).json({ ok: true, before: list.length, after: next.length, removed });
      }

      if (action === 'update') {
        if (!id) return res.status(400).json({ error: 'ID manquant' });
        const next = list.map((r) => (r.id === id ? { ...r, ...fields, id } : r));
        await redis.set(INDEX_KEY, next);
        return res.status(200).json({ ok: true });
      }

      if (action === 'approveAll') {
        // Approuve d'un coup toutes les factures courriel en attente (une seule écriture, pas de course entre mises à jour)
        let n = 0;
        const next = list.map((r) => (r.status === 'pending' ? (n++, { ...r, status: 'ok' }) : r));
        await redis.set(INDEX_KEY, next);
        return res.status(200).json({ ok: true, approved: n });
      }

      if (action === 'badMatch') {
        // « Mauvais match »: on détache l'item fournisseur du produit du catalogue (et on ne le re-matche plus)
        const slug = String((body || {}).slug || '').replace(/[^a-z0-9-]/g, '');
        const k = (body || {}).k;
        if (!slug || k === undefined) return res.status(400).json({ error: 'Item manquant' });
        const key = 'plombinvoice_supplier_items_v1_' + slug;
        const items = (await redis.get(key)) || [];
        let n = 0;
        for (const it of items) {
          if (it.k !== k) continue;
          if (it.sc) it.bad = [...new Set([...(it.bad || []), String(it.sc)])];
          it.sc = null; it.s = it.d; it.sd = ''; it.rm = true; n++;
        }
        if (n) await redis.set(key, items);
        return res.status(200).json({ ok: true, changed: n });
      }

      if (action === 'gapIgnore') {
        // « 🚫 Ignorer ce prix »: le prix de cet item fournisseur ne sert plus aux alertes d'écart de coût (it.ng)
        const b = body || {};
        const slug = String(b.slug || '').replace(/[^a-z0-9-]/g, '');
        if (!slug || b.k === undefined) return res.status(400).json({ error: 'Item manquant' });
        const key = 'plombinvoice_supplier_items_v1_' + slug;
        const items = (await redis.get(key)) || [];
        let n = 0;
        for (const it of items) {
          if (it.k !== b.k) continue;
          if (b.on) it.ng = true; else delete it.ng;
          n++;
        }
        if (!n) return res.status(404).json({ error: 'Item introuvable' });
        await redis.set(key, items);
        return res.status(200).json({ ok: true, changed: n });
      }

      if (action === 'linkMatch') {
        // Relie un item fournisseur à un produit du catalogue (ex.: le produit qu'on vient de créer)
        const b = body || {};
        const slug = String(b.slug || '').replace(/[^a-z0-9-]/g, '');
        if (!slug || b.k === undefined || b.code === undefined || b.code === null) return res.status(400).json({ error: 'Paramètres manquants' });
        const key = 'plombinvoice_supplier_items_v1_' + slug;
        const items = (await redis.get(key)) || [];
        let n = 0;
        for (const it of items) {
          if (it.k !== b.k) continue;
          if (it.sc && String(it.sc) !== String(b.code)) it.bad = [...new Set([...(it.bad || []), String(it.sc)])];
          it.sc = b.code; it.s = String(b.name || it.d).slice(0, 120); it.sd = ''; it.rm = true; it.man = true; n++;
        }
        if (n) await redis.set(key, items);
        return res.status(200).json({ ok: true, changed: n });
      }

      if (action === 'unitFix') {
        // « Le prix de la facture est pour N unités »: divise le prix (et l'historique) par N, et se souvient pour les prochaines factures
        const b = body || {};
        const slug = String(b.slug || '').replace(/[^a-z0-9-]/g, '');
        // « Prix au pied »: mul = longueur (ex. 12) → le prix est multiplié (et l'historique), mémorisé dans it.pm
        const mul = b.mul !== undefined ? parseFloat(b.mul) : null;
        const div = mul === null ? parseFloat(b.div) : null;
        if (!slug || b.k === undefined) return res.status(400).json({ error: 'Paramètres invalides' });
        if (mul !== null ? !(mul >= 1 && mul <= 1000) : !(div >= 1 && div <= 100000)) return res.status(400).json({ error: 'Paramètres invalides' });
        const key = 'plombinvoice_supplier_items_v1_' + slug;
        const items = (await redis.get(key)) || [];
        let price = null;
        for (const it of items) {
          if (it.k !== b.k) continue;
          const ratio = mul !== null ? mul / (it.pm || 1) : (it.pd || 1) / div; // pm / pd = multiplicateur / diviseur déjà appliqués
          it.p = +(it.p * ratio).toFixed(4);
          it.h = (it.h || []).map((x) => [x[0], +(x[1] * ratio).toFixed(4), ...x.slice(2)]);
          if (mul !== null) it.pm = mul > 1 ? mul : undefined;
          else it.pd = div > 1 ? div : undefined;
          price = it.p;
        }
        if (price === null) return res.status(404).json({ error: 'Item introuvable' });
        await redis.set(key, items);
        return res.status(200).json({ ok: true, p: price });
      }

      if (action === 'statementsCheck') {
        // Lit UN courriel d'état de compte (le prochain non lu). Le client rappelle jusqu'à done:true, puis appelle statementsCompare.
        const b = body || {};
        const step = await statementsRead(redis, { skip: Array.isArray(b.skip) ? b.skip : [], apply: false });
        return res.status(200).json({ ok: true, ...step });
      }

      if (action === 'statementsCompare') {
        const b = body || {};
        const index = (await redis.get(INDEX_KEY)) || [];
        return res.status(200).json({ ok: true, ...compareAll(Array.isArray(b.parsed) ? b.parsed.slice(0, 40) : [], index) });
      }

      if (action === 'statementsApply') {
        const b = body || {};
        const items = (Array.isArray(b.items) ? b.items : []).filter((x) => x && x.id && /^\d{4}-\d{2}-\d{2}$/.test(x.d || '')).slice(0, 500);
        const msgs = (Array.isArray(b.msgs) ? b.msgs : []).map(String).slice(0, 50);
        const n = await applyPaid(redis, items, msgs);
        return res.status(200).json({ ok: true, paid: n });
      }

      if (action === 'trAdd') {
        // Règle du Traducteur: « terme » = explication, pour un fournisseur ou pour tous ('*').
        // Les items non reliés qui contiennent le terme sont remis à zéro pour être relus par l'IA au prochain passage de normalisation.
        const b = body || {};
        const t = String(b.t || '').trim().slice(0, 60);
        const m = String(b.m || '').trim().slice(0, 300);
        const sl = b.sl === '*' ? '*' : String(b.sl || '').replace(/[^a-z0-9-]/g, '');
        if (!t || !m || !sl) return res.status(400).json({ error: 'Terme, explication et fournisseur requis' });
        const rules = (await redis.get(TR_KEY)) || [];
        const rule = { id: 'tr_' + Date.now().toString(36), t, m, sl, at: new Date().toISOString().slice(0, 10) };
        await redis.set(TR_KEY, [rule, ...rules].slice(0, 1000));
        const idx = (await redis.get('plombinvoice_supplier_index_v1')) || {};
        const re = new RegExp('(^|[^a-z0-9])' + fold(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)');
        let reset = 0;
        for (const slug of sl === '*' ? Object.keys(idx) : [sl]) {
          const key = 'plombinvoice_supplier_items_v1_' + slug;
          const items = (await redis.get(key)) || [];
          let ch = false;
          for (const it of items) {
            if (it.sc || it.man || !re.test(fold(it.d))) continue;
            it.s = null; it.sd = ''; it.rm = false; it.ig = false; it.ok = undefined; ch = true; reset++;
          }
          if (ch) await redis.set(key, items);
        }
        return res.status(200).json({ ok: true, rule, reset });
      }

      if (action === 'hdRef') {
        // Prix de référence Home Depot pour UN produit du catalogue (recherche web limitée à homedepot.ca)
        const pr = (body || {}).product || {};
        try { return res.status(200).json({ ok: true, ref: await hdLookup(redis, { code: pr.code, name: String(pr.name || '').slice(0, 120), dim: String(pr.dim || '').slice(0, 30), category: String(pr.category || '').slice(0, 40) }) }); }
        catch (e) { return res.status(200).json({ ok: false, error: e.message || 'Erreur' }); }
      }

      if (action === 'hdManual') {
        // Prix Home Depot noté à la main (« ✏️ Noter le prix vu »)
        const b = body || {};
        try { return res.status(200).json({ ok: true, ref: await hdSetManual(redis, b.code, b.price, String(b.name || '').slice(0, 120)) }); }
        catch (e) { return res.status(200).json({ ok: false, error: e.message || 'Erreur' }); }
      }

      if (action === 'webId') {
        // Essai: identifie un item avec une recherche web (rien n'est relié avant « Accepter »)
        const b = body || {};
        const slug = String(b.slug || '').replace(/[^a-z0-9-]/g, '');
        if (!slug || b.k === undefined) return res.status(400).json({ error: 'Paramètres manquants' });
        try { return res.status(200).json({ ok: true, wr: await webIdentify(redis, slug, b.k) }); }
        catch (e) { return res.status(200).json({ ok: false, error: e.message || 'Erreur' }); }
      }

      if (action === 'webAcceptMin') {
        const b = body || {};
        const min = Math.max(0.5, Math.min(1, Number(b.min) || 0.9));
        return res.status(200).json({ ok: true, ...(await webDecideMin(redis, min, !!b.dry)) });
      }

      if (action === 'webDecide') {
        const b = body || {};
        const slug = String(b.slug || '').replace(/[^a-z0-9-]/g, '');
        if (!slug || b.k === undefined) return res.status(400).json({ error: 'Paramètres manquants' });
        return res.status(200).json({ ok: true, changed: await webDecide(redis, slug, b.k, !!b.accept, b.name) });
      }

      if (action === 'trDelete') {
        const rules = (await redis.get(TR_KEY)) || [];
        await redis.set(TR_KEY, rules.filter((r) => r.id !== (body || {}).id));
        return res.status(200).json({ ok: true });
      }

      if (action === 'trIgnore') {
        // « Pas dans mon catalogue »: sort l'item de la liste à clarifier (ou le remet avec ig: false)
        const b = body || {};
        const slug = String(b.slug || '').replace(/[^a-z0-9-]/g, '');
        if (!slug || b.k === undefined) return res.status(400).json({ error: 'Paramètres manquants' });
        const key = 'plombinvoice_supplier_items_v1_' + slug;
        const items = (await redis.get(key)) || [];
        let n = 0;
        for (const it of items) if (it.k === b.k) { it.ig = b.ig === false ? false : true; it.ok = b.ok === true && it.ig ? true : undefined; n++; } // ok = « Bonne réponse »: le nom standard de l'IA est confirmé
        if (n) await redis.set(key, items);
        return res.status(200).json({ ok: true, changed: n });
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
