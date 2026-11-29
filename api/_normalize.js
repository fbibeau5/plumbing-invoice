import PRODUCTS from './_products.js';

// Donne un nom standard (le même chez tous les fournisseurs) à chaque item du catalogue fournisseurs,
// en prenant le catalogue Plomberie Révolution comme référence. Pas de recherche web: Claude écrit
// lui-même une courte description pour les items qui ne sont pas dans le catalogue.

const SUP_INDEX_KEY = 'plombinvoice_supplier_index_v1';
const supItemsKey = (slug) => `plombinvoice_supplier_items_v1_${slug}`;
const CUSTOM_CATALOG_KEY = 'revfact_custom_catalog_v1';
const NAMES_KEY = 'plombinvoice_std_names_v1'; // noms standards déjà utilisés (pour rester cohérent)
const LOCK_KEY = 'plombinvoice_normalize_lock';

const BATCH = 25;
const PARALLEL = 3;
const CALL_TIMEOUT_MS = 42000;

const DIM = { '1.5': '1 1/2 po', '1.25': '1 1/4 po', Demi: '1/2 po', 'Trois-Quart': '3/4 po', POUCE: '1 po' };
const dimText = (d) => {
  const t = String(d || '').trim();
  if (!t || t.toLowerCase() === 'n/a') return '';
  if (DIM[t]) return DIM[t];
  if (/^\d+(\.\d+)?$/.test(t)) return t + ' po';
  return t.replace(/\\/g, '/');
};
// Nom standard d'un produit du catalogue Plomberie Révolution (toujours construit pareil)
const catalogStd = (p) => [p.name, dimText(p.dim)].filter(Boolean).join(' ') + (p.category ? ' · ' + p.category : '');

async function loadCatalog(redis) {
  let custom = {};
  try { custom = (await redis.get(CUSTOM_CATALOG_KEY)) || {}; } catch (e) { /* catalogue perso optionnel */ }
  const all = { ...PRODUCTS };
  for (const [k, v] of Object.entries(custom)) if (v && v.name) all[k] = { code: v.code, name: v.name, dim: v.dim || '', category: v.category || '' };
  return all;
}

async function askClaude(catalogText, usedNames, items) {
  const rules = `Tu normalises le catalogue d'items facturés par des fournisseurs de plomberie (Québec) pour un entrepreneur plombier.
Pour CHAQUE item reçu, retourne un objet. Réponds UNIQUEMENT par un tableau JSON (sans texte, sans backticks):
[{"i": numéro de l'item, "match": code du catalogue Plomberie Révolution si c'est le MÊME produit (même type ET même dimension/matière), sinon null, "std": nom standard français, "desc": description courte, "cat": catégorie}]

Règles:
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
      model: 'claude-sonnet-4-5',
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
                JSON.stringify(items.map((it, i) => ({ i, code: it.c || '', d: it.d || '', u: it.u || '' }))),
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

// Un passage: traite jusqu'à BATCH*PARALLEL items. Retourne {processed, remaining, skipped}.
export async function runNormalize(redis, started, budgetMs = 45000) {
  const got = await redis.set(LOCK_KEY, String(Date.now()), { nx: true, ex: 75 });
  if (!got) return { busy: true, processed: 0, remaining: -1 };
  try {
    const sIndex = (await redis.get(SUP_INDEX_KEY)) || {};
    const catalog = await loadCatalog(redis);
    const catalogText = Object.values(catalog).map((p) => `${p.code}|${p.name}|${dimText(p.dim)}|${p.category}`).join('\n');
    const usedNames = ((await redis.get(NAMES_KEY)) || []).slice(0, 400);

    // Items sans nom standard, tous fournisseurs confondus
    const todo = [];
    let remainingTotal = 0;
    for (const slug of Object.keys(sIndex)) {
      const items = (await redis.get(supItemsKey(slug))) || [];
      for (const it of items) if (!it.s) { remainingTotal++; if (todo.length < BATCH * PARALLEL) todo.push({ slug, it }); }
    }
    if (!todo.length) return { processed: 0, remaining: 0 };

    const groups = [];
    for (let i = 0; i < todo.length; i += BATCH) groups.push(todo.slice(i, i + BATCH));
    const results = []; // {slug, k, s, sc, sd, sg}
    const errors = [];
    await Promise.all(
      groups.map(async (g) => {
        try {
          if (Date.now() - started > budgetMs) return;
          const out = await askClaude(catalogText, usedNames, g.map((x) => x.it));
          for (const o of out) {
            const src = g[o.i];
            if (!src) continue;
            const p = o.match != null ? catalog[String(o.match)] : null;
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
