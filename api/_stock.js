// Inventaire / stock (un seul stock global). Redis: plombinvoice_stock_v1 = [{ id, code?, sup?, text, qty, at }]
//  - code: produit du catalogue Révolution; sup: { sl, k, name } item fournisseur sans produit Révolution; sinon ligne libre (text)
// Appelé par api/catalog-data.js (?stock=1).
const KEY = 'plombinvoice_stock_v1';
const META_KEY = 'plombinvoice_stock_meta_v1'; // { countDate: 'AAAA-MM-JJ' } date du dernier décompte importé
const MOVES_KEY = 'plombinvoice_stock_moves_v1'; // sorties de matériel par liste/chantier: [{ id, ref, eventId, at, lines:[{ code, name, qty, wanted }] }]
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
    if (q.moves) return res.status(200).json(((await redis.get(MOVES_KEY)) || []).map(({ lines, ...m }) => m));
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
    if ('min' in fields) f.min = fields.min === '' || fields.min === null ? undefined : Math.max(0, num(fields.min));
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
  // Sortie de matériel d'une liste sauvegardée (reliée à un chantier): { ref (id de la liste), eventId, items: [{ code, name, qty }] }
  if (action === 'deduct') {
    const ref = String(body.ref || '');
    if (!ref) return res.status(400).json({ error: 'Liste manquante' });
    const moves = (await redis.get(MOVES_KEY)) || [];
    if (moves.some((m) => m.ref === ref)) return res.status(409).json({ error: 'Cette liste a déjà été déduite du stock' });
    const want = new Map();
    for (const i of Array.isArray(body.items) ? body.items : []) {
      if (!i || !i.code) continue;
      const w = want.get(Number(i.code)) || { code: Number(i.code), name: String(i.name || '').slice(0, 120), qty: 0 };
      w.qty += num(i.qty);
      want.set(w.code, w);
    }
    const lines = [], missing = [];
    const out = list.map((e) => {
      const w = e.code && want.get(Number(e.code));
      if (!w) return e;
      want.delete(Number(e.code));
      const took = Math.min(num(e.qty), w.qty);
      if (took < w.qty) missing.push({ name: w.name, wanted: w.qty, had: num(e.qty) });
      lines.push({ code: w.code, name: w.name, qty: +took.toFixed(4), wanted: w.qty });
      return { ...e, qty: +(num(e.qty) - took).toFixed(4), at: now };
    });
    for (const w of want.values()) missing.push({ name: w.name, wanted: w.qty, had: 0 }); // produits absents du stock
    await redis.set(KEY, out);
    await redis.set(MOVES_KEY, [{ id: newId(), ref, eventId: body.eventId || '', at: now, lines }, ...moves].slice(0, 500));
    return res.status(200).json({ ok: true, deducted: lines.length, missing });
  }
  if (action === 'undoDeduct') {
    const moves = (await redis.get(MOVES_KEY)) || [];
    const mv = moves.find((m) => m.ref === String(body.ref || ''));
    if (!mv) return res.status(404).json({ error: 'Sortie introuvable' });
    const back = new Map(mv.lines.map((l) => [Number(l.code), num(l.qty)]));
    const out = list.map((e) => (e.code && back.has(Number(e.code)) ? (() => { const q = back.get(Number(e.code)); back.delete(Number(e.code)); return { ...e, qty: +(num(e.qty) + q).toFixed(4), at: now }; })() : e));
    for (const l of mv.lines) if (back.has(Number(l.code)) && num(l.qty) > 0) out.push({ id: newId(), code: Number(l.code), text: l.name, qty: num(l.qty), at: now });
    await redis.set(KEY, out);
    await redis.set(MOVES_KEY, moves.filter((m) => m.ref !== mv.ref));
    return res.status(200).json({ ok: true });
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
