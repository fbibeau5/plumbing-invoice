import PRODUCTS from './_products.js';

// Donne un nom standard (le même chez tous les fournisseurs) à chaque item du catalogue fournisseurs,
// en prenant le catalogue Plomberie Révolution comme référence. Pas de recherche web: Claude écrit
// lui-même une courte description pour les items qui ne sont pas dans le catalogue.

const SUP_INDEX_KEY = 'plombinvoice_supplier_index_v1';
const supItemsKey = (slug) => `plombinvoice_supplier_items_v1_${slug}`;
const CUSTOM_CATALOG_KEY = 'revfact_custom_catalog_v1';
const NAMES_KEY = 'plombinvoice_std_names_v1'; // noms standards déjà utilisés (pour rester cohérent)
const TR_KEY = 'plombinvoice_translator_v1';
const LOCK_KEY = 'plombinvoice_normalize_lock';

const BATCH = 25;
const PARALLEL = 3;
const CALL_TIMEOUT_MS = 42000;

const DIM = { '1.5': '1 1/2 po', '1.25': '1 1/4 po', Demi: '1/2 po', 'Trois-Quart': '3/4 po', POUCE: '1 po' };
export const dimText = (d) => {
  const t = String(d || '').trim();
  if (!t || t.toLowerCase() === 'n/a') return '';
  if (DIM[t]) return DIM[t];
  if (/^\d+(\.\d+)?$/.test(t)) return t + ' po';
  return t.replace(/\\/g, '/');
};
// Nom standard d'un produit du catalogue Plomberie Révolution (toujours construit pareil)
export const catalogStd = (p) => [p.name, dimText(p.dim)].filter(Boolean).join(' ') + (p.category ? ' · ' + p.category : '');

// --- Garde-fou diamètre: chez les fournisseurs, le premier nombre de la ligne est presque toujours le diamètre
const NUM = String.raw`\d+(?:[-\s]\d+\s*[\/\\]\s*\d+|\s*[\/\\]\s*\d+|\.\d+)?`;
const toNum = (t) => {
  const x = String(t).trim().replace(/\\/g, '/');
  let m = x.match(/^(\d+)[-\s]+(\d+)\s*\/\s*(\d+)$/);
  if (m) return +m[1] + +m[2] / +m[3];
  m = x.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (m) return +m[1] / +m[2];
  const f = parseFloat(x);
  return Number.isFinite(f) ? f : null;
};
// Diamètres au début d'une description fournisseur: "3 ABS..." → [3]; "2X1-1/2 ..." → [2, 1.5]
export function leadSizes(desc) {
  const t = String(desc || '').toUpperCase().replace(/["”'']/g, ' ').trim();
  const re = new RegExp('^(' + NUM + ')((?:\\s*X\\s*' + NUM + ')*)(?![\\d.\\/])', 'i');
  const m = t.match(re);
  if (!m) return null;
  const rest = t.slice(m[0].length);
  if (/^(ML|OZ|LB|GAL|MM|CM)/.test(rest.trim())) return null;
  const parts = [m[1], ...(m[2] ? m[2].split(/X/i).filter((x) => x.trim()) : [])].map(toNum).filter((n) => n != null);
  return parts.length ? parts : null;
}
// Diamètres connus d'un produit du catalogue Révolution (dimension + nombres du nom)
function catalogSizes(p) {
  const out = new Set();
  const dim = String(p.dim || '').trim();
  const add = (str) => {
    const re = new RegExp(NUM, 'g');
    for (const m of String(str).replace(/\\/g, '/').matchAll(re)) { const n = toNum(m[0]); if (n != null) out.add(n); }
  };
  if (DIM[dim]) { add(DIM[dim].replace(' po', '')); } else add(dim.replace(/(ABS|BNQ)/gi, ''));
  const hadDim = out.size > 0;
  add(String(p.name || '').replace(/22\.5|\b45\b|\b90\b/g, ''));
  return { sizes: out, hadDim };
}
// true = correspondance plausible (ou impossible à juger); false = diamètre incompatible
export function sizeOk(supplierDesc, p) {
  const lead = leadSizes(supplierDesc);
  if (!lead || !p) return true;
  const { sizes, hadDim } = catalogSizes(p);
  if (!hadDim || !sizes.size) return true;
  return lead.every((n) => [...sizes].some((c) => Math.abs(c - n) < 0.01));
}

// Règle Emco / Noble: un item « Q&E » est un produit UPONOR (expansion). Il ne peut être relié qu'à un produit UPONOR du catalogue.
export const isQE = (d) => /\bQ\s*(?:&|\+|AND)\s*E\b/i.test(String(d || ''));
const QE_SUPPLIER = /emco|noble/;

// W/WHA = « With Water Hammer Arrestor » = AVEC antibélier (tous les fournisseurs).
// Un item W/WHA ne peut être relié qu'à un produit avec antibélier, et une valve « avec antibélier » du catalogue
// ne peut recevoir qu'un item qui mentionne l'antibélier.
export const hasWHA = (d) => /(^|[^A-Z])W\s*\/?\s*WHA\b|\bWHA\b|WATER\s*HAMMER|\bARREST/i.test(String(d || ''));
const isArrestorProduct = (p) => /antib|arrest|\bwha\b/i.test(String((p && p.name) || ''));
export function whaOk(desc, p) {
  if (!p) return true;
  if (hasWHA(desc)) return isArrestorProduct(p);
  if (isArrestorProduct(p) && /valve|angle|stop|robinet/i.test(String(p.name || ''))) return /antib|hammer|arrest|wha/i.test(String(desc || ''));
  return true;
}
export function ruleOk(desc, p, slug) {
  if (!whaOk(desc, p)) return false;
  if (!p || !QE_SUPPLIER.test(String(slug || '')) || !isQE(desc)) return true;
  return /uponor|propex|expansion/i.test(String(p.name || '')) || String(p.category || '') === 'ROUGH UPONOR';
}

const INDEX_KEY = 'plombinvoice_receipts_v1';
const slugOf = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'inconnu';

// Un seul nom par fournisseur (ex: « Smain » et « Main Matériaux » = Main)
export function canonSupplier(name) {
  const t = String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (/^(s\s*)?main\b/.test(t)) return 'Main';
  if (/\bnoble\b/.test(t)) return 'Noble';
  if (/\bemco\b/.test(t)) return 'Emco';
  if (/wolseley/.test(t)) return 'Wolseley';
  if (/pierre\s*-?\s*berger/.test(t)) return 'Outils Pierre-Berger';
  if (/deschenes/.test(t)) return 'Deschênes';
  if (/sutton/.test(t)) return 'Sutton';
  if (/home\s*depot/.test(t)) return 'Home Depot';
  return String(name || '').trim();
}

// Fusionne les fournisseurs en double (même fournisseur sous deux noms) et uniformise les noms des reçus
export async function mergeSuppliers(redis) {
  const idx = (await redis.get(SUP_INDEX_KEY)) || {};
  let changed = false;
  for (const slug of Object.keys(idx)) {
    const canon = canonSupplier(idx[slug].name);
    const target = slugOf(canon);
    if (target === slug && idx[slug].name === canon) continue;
    changed = true;
    const src = (await redis.get(supItemsKey(slug))) || [];
    const dst = target === slug ? src : (await redis.get(supItemsKey(target))) || [];
    if (target !== slug) {
      const map = new Map(dst.map((it) => [it.k, it]));
      for (const it of src) {
        const cur = map.get(it.k);
        if (!cur) { map.set(it.k, it); continue; }
        cur.n += it.n;
        cur.h = [...cur.h, ...it.h].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 10);
        if (it.dt > cur.dt) { cur.dt = it.dt; cur.p = it.p; }
        ['s', 'sc', 'sd', 'sg'].forEach((f) => { if (cur[f] == null && it[f] != null) cur[f] = it[f]; });
      }
      await redis.set(supItemsKey(target), [...map.values()]);
      await redis.del(supItemsKey(slug));
      delete idx[slug];
    }
    const items = (await redis.get(supItemsKey(target))) || [];
    idx[target] = { name: canon, count: items.length };
  }
  if (changed) await redis.set(SUP_INDEX_KEY, idx);
  const rec = (await redis.get(INDEX_KEY)) || [];
  let rc = false;
  for (const r of rec) { const c = canonSupplier(r.supplier); if (r.supplier && c !== r.supplier) { r.supplier = c; rc = true; } }
  if (rc) await redis.set(INDEX_KEY, rec);
  return changed || rc;
}

// Deuxième passe: cherche activement l'équivalent dans le catalogue Révolution pour les items non reliés
// Règles du Traducteur (explications de Bibe) → texte pour le prompt. Chaque item porte son fournisseur (« f »).
export async function loadRulesText(redis, sIndex) {
  let rules = [];
  try { rules = (await redis.get(TR_KEY)) || []; } catch (e) { /* optionnel */ }
  const BUILTIN = "\n- [tous les fournisseurs] « W/WHA » ou « WHA » = With Water Hammer Arrestor = AVEC antibélier intégré (ex. valve d'angle 1/2 x 3/8 W/WHA = valve avec antibélier, PAS une valve simple).";
  if (!rules.length) return "\n\nGLOSSAIRE DE BIBE (explications vérifiées par le plombier — PRIORITÉ sur tes suppositions):" + BUILTIN;
  const lines = rules.slice(0, 300).map((r) => `- ${r.sl === '*' ? '[tous les fournisseurs]' : '[' + ((sIndex[r.sl] || {}).name || r.sl) + ']'} « ${r.t} » = ${r.m}`);
  return "\n\nGLOSSAIRE DE BIBE (explications vérifiées par le plombier — elles ont PRIORITÉ sur tes suppositions; une règle [Fournisseur] ne vaut que pour les items dont « f » est ce fournisseur, une règle [tous les fournisseurs] vaut partout, et un terme peut parfois s'utiliser pareil chez un autre fournisseur):\n" + lines.join('\n') + BUILTIN;
}

async function askMatches(catalogText, items, glossary = '') {
  const rules = `Tu relies des items de fournisseurs de plomberie (Québec) au catalogue Plomberie Révolution.
Pour chaque item, trouve le produit du catalogue qui est le MÊME article (même type, même dimension, même matériau). Ignore la marque, la langue (anglais/français), l'ordre des mots et les codes fournisseur.
Repères: « ABS » = catégorie ROUGH ABS; « PVC » = produits dont le nom contient PVC (catégorie FOND DE TERRE); « BNQ » = FOND DE TERRE avec dimension BNQ; « PEX » = ROUGH PEX; « Uponor » = ROUGH UPONOR; « ProPress/cuivre » = ROUGH PROPRESS; fonte = FONTE. Dimensions: 1.5 = 1 1/2 po, Demi = 1/2 po, Trois-Quart = 3/4 po, POUCE = 1 po. Coude 90 = 90° elbow, TY = sanitary tee, Y = wye, Longueur = pipe length, Coupling = coupling.
IMPORTANT — diamètre: chez les fournisseurs, le PREMIER nombre de la ligne est presque toujours le diamètre en pouces (« 3 ABS ADAPT… » = 3 po; « 1-1/2 ABS COUDE… » = 1 1/2 po; « 2X1-1/2 » = réduit 2 po x 1 1/2 po). Le diamètre du produit du catalogue doit être IDENTIQUE, sinon match = null. Respecte aussi les mots qui changent le produit (avec bouchon/cleanout, réduit, femelle vs mâle, regard, etc.): s'ils ne correspondent pas, match = null.
IMPORTANT — Q&E: chez Emco et Noble, un item dont le nom contient « Q&E » (Q & E) est un produit UPONOR à expansion: il ne peut correspondre QU'À un produit du catalogue dont le nom contient UPONOR (ROUGH UPONOR), jamais à du PEX ordinaire, ProPress, cuivre, etc.
Si aucun produit n'est équivalent de façon certaine, mets null. Ne devine pas entre deux dimensions.
Réponds UNIQUEMENT par un tableau JSON: [{"i": numéro, "match": code du catalogue ou null}]`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CALL_TIMEOUT_MS);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    signal: ctl.signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 3000,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: rules + '\n\nCATALOGUE PLOMBERIE RÉVOLUTION (code|nom|dimension|catégorie):\n' + catalogText, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: 'ITEMS:\n' + JSON.stringify(items.map((it, i) => ({ i, f: it._f || '', d: it.d || '', std: it.s || '', c: it.c || '' }))) + glossary },
        ],
      }],
    }),
  });
  clearTimeout(timer);
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
  const raw = (d.content || []).map((x) => x.text || '').join('');
  return JSON.parse(raw.replace(/```json|```/g, '').trim());
}

export async function loadCatalog(redis) {
  let custom = {};
  try { custom = (await redis.get(CUSTOM_CATALOG_KEY)) || {}; } catch (e) { /* catalogue perso optionnel */ }
  const all = { ...PRODUCTS };
  for (const [k, v] of Object.entries(custom)) if (v && v.name) all[k] = { code: v.code, name: v.name, dim: v.dim || '', category: v.category || '' };
  return all;
}

async function askClaude(catalogText, usedNames, items, glossary = '') {
  const rules = `Tu normalises le catalogue d'items facturés par des fournisseurs de plomberie (Québec) pour un entrepreneur plombier.
Pour CHAQUE item reçu, retourne un objet. Réponds UNIQUEMENT par un tableau JSON (sans texte, sans backticks):
[{"i": numéro de l'item, "match": code du catalogue Plomberie Révolution si c'est le MÊME produit (même type ET même dimension/matière), sinon null, "std": nom standard français, "desc": description courte, "cat": catégorie}]

Règles:
- IMPORTANT — diamètre: chez les fournisseurs, le PREMIER nombre de la ligne est presque toujours le diamètre en pouces (« 3 ABS ADAPT… » = 3 po; « 1-1/2 ABS COUDE… » = 1 1/2 po; « 2X1-1/2 » = réduit 2 po x 1 1/2 po). Le diamètre du produit du catalogue doit être IDENTIQUE, sinon match = null. Respecte aussi les mots qui changent le produit (avec bouchon/cleanout, réduit, femelle vs mâle, regard, etc.): s'ils ne correspondent pas, match = null.
- IMPORTANT — Q&E: chez Emco et Noble, un item dont le nom contient « Q&E » (Q & E) est un produit UPONOR à expansion. Il ne peut correspondre QU'À un produit du catalogue dont le nom contient UPONOR (catégorie ROUGH UPONOR), jamais à du PEX ordinaire, ProPress, cuivre, etc. Si aucun produit UPONOR identique (même type ET même diamètre) n'existe, match = null.
- "match": mets un code SEULEMENT si le produit est vraiment équivalent (ex: "CAP EPREUVE DURE 1-1/2" ≠ "Cap Solide 1.5" si ce n'est pas le même article). En cas de doute: null.
- "std": nom courant de plomberie, en français, SANS marque sauf si c'est essentiel (ex: Uponor, ProPress), format "Type [matière] dimension", dimensions en pouces avec fractions ("1 1/2 po", "3/4 po"), mêmes mots pour les mêmes produits (Coude, Réduit, Adaptateur mâle, Bouchon...). Si "match" est donné, le "std" sera remplacé par le nom du catalogue: mets quand même un nom.
- "desc": UNE phrase de max 100 caractères qui explique à quoi sert l'article (sans inventer de caractéristiques précises que tu ne connais pas). Vide si "match" est donné.
- "cat": une catégorie courte (ex: "ABS", "PVC", "Cuivre", "PEX", "Fonte", "Robinetterie", "Fixations", "Colles et solvants", "Outils", "Divers").
- Réutilise EXACTEMENT un nom de la liste "NOMS DÉJÀ UTILISÉS" quand l'item est le même produit.`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CALL_TIMEOUT_MS);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    signal: ctl.signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 4000,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: rules + '\n\nCATALOGUE PLOMBERIE RÉVOLUTION (code|nom|dimension|catégorie):\n' + catalogText, cache_control: { type: 'ephemeral' } },
            {
              type: 'text',
              text:
                'NOMS DÉJÀ UTILISÉS:\n' + JSON.stringify(usedNames) +
                '\n\nITEMS (i, code fournisseur, description, unité):\n' +
                JSON.stringify(items.map((it, i) => ({ i, f: it._f || '', code: it.c || '', d: it.d || '', u: it.u || '' }))) + glossary,
            },
          ],
        },
      ],
    }),
  });
  clearTimeout(timer);
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
  const raw = (d.content || []).map((x) => x.text || '').join('');
  return JSON.parse(raw.replace(/```json|```/g, '').trim());
}


// Passe 2: items nommés mais non reliés au catalogue Révolution (une seule fois par item: it.rm)
async function runRematch(redis, sIndex, catalog, catalogText, started, budgetMs, glossary = '') {
  const todo = [];
  let remainingTotal = 0;
  for (const slug of Object.keys(sIndex)) {
    const items = (await redis.get(supItemsKey(slug))) || [];
    for (const it of items) if (!it.sc && !it.rm && !it.ig) { remainingTotal++; if (todo.length < 60 * PARALLEL) todo.push({ slug, it }); }
  }
  if (!todo.length) return { processed: 0, remaining: 0, phase: 'rematch' };
  const groups = [];
  for (let i = 0; i < todo.length; i += 60) groups.push(todo.slice(i, i + 60));
  const results = [];
  const errors = [];
  await Promise.all(groups.map(async (g) => {
    try {
      if (Date.now() - started > budgetMs) return;
      const out = await askMatches(catalogText, g.map((x) => ({ ...x.it, _f: (sIndex[x.slug] || {}).name || x.slug })), glossary);
      const byI = new Map(out.map((o) => [o.i, o.match]));
      g.forEach((src, i) => { if (byI.has(i)) results.push({ slug: src.slug, k: src.it.k, code: byI.get(i) }); });
    } catch (e) { errors.push(e.message); }
  }));
  const bySlug = {};
  for (const r of results) (bySlug[r.slug] = bySlug[r.slug] || []).push(r);
  for (const [slug, list] of Object.entries(bySlug)) {
    const items = (await redis.get(supItemsKey(slug))) || [];
    const map = new Map(list.map((r) => [r.k, r]));
    for (const it of items) {
      const r = map.get(it.k);
      if (!r || r.code === undefined) continue; // réponse manquante: on réessaiera
      it.rm = true;
      let p = r.code != null ? catalog[String(r.code)] : null;
      if (p && (!sizeOk(it.d, p) || !ruleOk(it.d, p, slug) || (it.bad || []).includes(String(p.code)))) p = null;
      if (p) { it.sc = p.code; it.s = catalogStd(p); it.sd = ''; }
    }
    await redis.set(supItemsKey(slug), items);
  }
  return { processed: results.length, remaining: Math.max(0, remainingTotal - results.length), phase: 'rematch', errors };
}


// Retire les liens au catalogue dont le diamètre ne correspond pas (une seule fois par item: it.v = 2)
async function revalidate(redis, sIndex, catalog) {
  let fixed = 0;
  for (const slug of Object.keys(sIndex)) {
    const items = (await redis.get(supItemsKey(slug))) || [];
    let ch = false;
    for (const it of items) {
      if (it.v >= 4 || it.man) continue; // man = lien choisi à la main; v4 = diamètre + règles Q&E et W/WHA vérifiées
      if (it.sc && (!sizeOk(it.d, catalog[String(it.sc)]) || !ruleOk(it.d, catalog[String(it.sc)], slug))) { it.sc = null; it.s = null; it.sd = ''; it.rm = false; fixed++; }
      else if (!it.sc && it.rm && ((QE_SUPPLIER.test(slug) && isQE(it.d)) || hasWHA(it.d))) it.rm = false; // non relié: on réessaie avec la nouvelle règle
      it.v = 4; ch = true;
    }
    if (ch) await redis.set(supItemsKey(slug), items);
  }
  return fixed;
}

// Un passage: traite jusqu'à BATCH*PARALLEL items. Retourne {processed, remaining, skipped}.
export async function runNormalize(redis, started, budgetMs = 45000) {
  const got = await redis.set(LOCK_KEY, String(Date.now()), { nx: true, ex: 75 });
  if (!got) return { busy: true, processed: 0, remaining: -1 };
  try {
    await mergeSuppliers(redis).catch(() => {});
    const sIndex = (await redis.get(SUP_INDEX_KEY)) || {};
    const catalog = await loadCatalog(redis);
    const catalogText = Object.values(catalog).map((p) => `${p.code}|${p.name}|${dimText(p.dim)}|${p.category}`).join('\n');
    const usedNames = ((await redis.get(NAMES_KEY)) || []).slice(0, 400);
    await revalidate(redis, sIndex, catalog).catch(() => {});
    const glossary = await loadRulesText(redis, sIndex);

    // Items sans nom standard, tous fournisseurs confondus
    const todo = [];
    let remainingTotal = 0;
    for (const slug of Object.keys(sIndex)) {
      const items = (await redis.get(supItemsKey(slug))) || [];
      for (const it of items) if (!it.s) { remainingTotal++; if (todo.length < BATCH * PARALLEL) todo.push({ slug, it }); }
    }
    if (!todo.length) return runRematch(redis, sIndex, catalog, catalogText, started, budgetMs, glossary);

    const groups = [];
    for (let i = 0; i < todo.length; i += BATCH) groups.push(todo.slice(i, i + BATCH));
    const results = []; // {slug, k, s, sc, sd, sg}
    const errors = [];
    await Promise.all(
      groups.map(async (g) => {
        try {
          if (Date.now() - started > budgetMs) return;
          const out = await askClaude(catalogText, usedNames, g.map((x) => ({ ...x.it, _f: (sIndex[x.slug] || {}).name || x.slug })), glossary);
          for (const o of out) {
            const src = g[o.i];
            if (!src) continue;
            let p = o.match != null ? catalog[String(o.match)] : null;
            if (p && (!sizeOk(src.it.d, p) || !ruleOk(src.it.d, p, src.slug) || (src.it.bad || []).includes(String(p.code)))) p = null;
            const std = p ? catalogStd(p) : String(o.std || src.it.d || '').trim().slice(0, 120) || src.it.d;
            results.push({ slug: src.slug, k: src.it.k, s: std, sc: p ? p.code : null, sd: p ? '' : String(o.desc || '').slice(0, 140), sg: String(o.cat || '').slice(0, 30) });
          }
        } catch (e) {
          errors.push(e.message);
        }
      })
    );

    // Écriture rapide: on relit chaque fichier juste avant (l'import a pu y ajouter des items entre-temps)
    const bySlug = {};
    for (const r of results) (bySlug[r.slug] = bySlug[r.slug] || []).push(r);
    for (const [slug, list] of Object.entries(bySlug)) {
      const items = (await redis.get(supItemsKey(slug))) || [];
      const map = new Map(list.map((r) => [r.k, r]));
      for (const it of items) {
        const r = map.get(it.k);
        if (r) { it.s = r.s; it.sc = r.sc; it.sd = r.sd; it.sg = r.sg; }
      }
      await redis.set(supItemsKey(slug), items);
    }
    const newNames = [...new Set(results.filter((r) => !r.sc).map((r) => r.s))];
    if (newNames.length) await redis.set(NAMES_KEY, [...new Set([...newNames, ...usedNames])].slice(0, 600));

    return { processed: results.length, remaining: Math.max(0, remainingTotal - results.length), errors };
  } finally {
    await redis.del(LOCK_KEY);
  }
}
