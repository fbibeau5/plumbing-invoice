// Inventaire / stock (un seul stock global). Redis: plombinvoice_stock_v1 = [{ id, code?, sup?, text, qty, at }]
//  - code: produit du catalogue Révolution; sup: { sl, k, name } item fournisseur sans produit Révolution; sinon ligne libre (text)
// Appelé par api/catalog-data.js (?stock=1).
const KEY = 'plombinvoice_stock_v1';
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const keyOf = (it) => (it.code ? 'c' + it.code : it.sup ? 's' + it.sup.sl + ':' + it.sup.k : 't' + norm(it.text));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };

export async function handleStock(req, res, redis) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json((await redis.get(KEY)) || []);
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
  if (action === 'delete') {
    await redis.set(KEY, list.filter((e) => e.id !== body.id));
    return res.status(200).json({ ok: true });
  }
  return res.status(400).json({ error: 'Action invalide' });
}
