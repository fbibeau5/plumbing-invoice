// Inventaire / stock (un seul stock global). Redis: plombinvoice_stock_v1 = [{ id, code?, sup?, text, qty, at }]
//  - code: produit du catalogue Révolution; sup: { sl, k, name } item fournisseur sans produit Révolution; sinon ligne libre (text)
// Appelé par api/catalog-data.js (?stock=1).
const KEY = 'plombinvoice_stock_v1';
const META_KEY = 'plombinvoice_stock_meta_v1'; // { countDate: 'AAAA-MM-JJ' } date du dernier décompte importé
const SNAP_KEY = 'plombinvoice_stock_snapshots_v1'; // copies datées figées: [{ id, date, savedAt, value, count, noCost, lines }]
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const keyOf = (it) => (it.code ? 'c' + it.code : it.sup ? 's' + it.sup.sl + ':' + it.sup.k : 't' + norm(it.text));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };

export async function handleStock(req, res, redis) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q.meta) return res.status(200).json((await redis.get(META_KEY)) || {});
    if (q.snapshots) return res.status(200).json(((await redis.get(SNAP_KEY)) || []).map(({ lines, ...sum }) => sum));
    if (q.snapshot) return res.status(200).json(((await redis.get(SNAP_KEY)) || []).find((x) => x.id === String(q.snapshot)) || null);
    return res.status(200).json((await redis.get(KEY)) || []);
  }
  if (req.method !== 'POST') return res.status(405).end();
  let body = req.body;
  if (typeof body === 'string') body = JSON.parse(body);
  const { action } = body || {};
  const list = (await redis.get(KEY)) || [];
  const now = new Date().toISOString();

  // Fusionne une ligne avec une autre de même identité (même produit): additionne les quantités
  const merge = (arr) => {
    const m = new Map();
    for (const it of arr) {
      const k = keyOf(it);
      if (m.has(k)) { const e = m.get(k); e.qty = +(num(e.qty) + num(it.qty)).toFixed(4); e.at = it.at || e.at; }
      else m.set(k, { ...it });
    }
    return [...m.values()];
  };

  if (action === 'import') {
    const items = (Array.isArray(body.items) ? body.items : [])
      .filter((i) => i && (i.code || i.sup || String(i.text || '').trim()))
      .map((i) => ({ id: newId(), code: i.code ? Number(i.code) : undefined, sup: i.sup || undefined, text: String(i.text || '').slice(0, 200), qty: num(i.qty), at: now }));
    const base = body.mode === 'add' ? list : [];
    const out = merge([...base, ...items]);
    await redis.set(KEY, out);
    const cd = /^\d{4}-\d{2}-\d{2}$/.test(String(body.countDate || '')) ? body.countDate : '';
    if (cd && (body.mode !== 'add' || !(await redis.get(META_KEY)))) await redis.set(META_KEY, { countDate: cd });
    return res.status(200).json({ ok: true, count: out.length });
  }
  if (action === 'set') {
    const { id, fields = {} } = body;
    const f = {};
    if ('qty' in fields) f.qty = num(fields.qty);
    if ('text' in fields) f.text = String(fields.text || '').slice(0, 200);
    const out = list.map((e) => (e.id === id ? { ...e, ...f, at: now } : e));
    await redis.set(KEY, out);
    return res.status(200).json({ ok: true });
  }
  if (action === 'link') {
    const { id, code, sup } = body;
    const out = merge(list.map((e) => (e.id === id ? { ...e, code: code ? Number(code) : undefined, sup: code ? undefined : sup || undefined, at: now } : e)));
    await redis.set(KEY, out);
    return res.status(200).json(out);
  }
  if (action === 'linkMany') {
    const links = Array.isArray(body.links) ? body.links : [];
    const byId = new Map(links.map((l) => [l.id, l]));
    const out = merge(list.map((e) => { const l = byId.get(e.id); return l ? { ...e, code: l.code ? Number(l.code) : undefined, sup: l.code ? undefined : l.sup || undefined, at: now } : e; }));
    await redis.set(KEY, out);
    return res.status(200).json(out);
  }
  if (action === 'snapshot') {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : now.slice(0, 10);
    const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 3000).map((l) => ({ name: String(l.name || '').slice(0, 200), qty: num(l.qty), unit: num(l.unit), total: num(l.total) }));
    const snaps = (await redis.get(SNAP_KEY)) || [];
    const snap = { id: newId(), date, savedAt: now, value: num(body.value), count: lines.length, noCost: num(body.noCost), lines };
    await redis.set(SNAP_KEY, [snap, ...snaps].slice(0, 30));
    return res.status(200).json({ ok: true, id: snap.id });
  }
  if (action === 'snapshotDelete') {
    await redis.set(SNAP_KEY, ((await redis.get(SNAP_KEY)) || []).filter((x) => x.id !== body.id));
    return res.status(200).json({ ok: true });
  }
  if (action === 'delete') {
    await redis.set(KEY, list.filter((e) => e.id !== body.id));
    return res.status(200).json({ ok: true });
  }
  return res.status(400).json({ error: 'Action invalide' });
}
