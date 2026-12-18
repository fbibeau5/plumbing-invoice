// Bagues UPONOR comprises dans le prix des raccords UPONOR.
// Le coût du raccord (product.cost) reste le prix du raccord seul (comparaisons fournisseurs justes);
// product.ringCost = coût des bagues; prix de vente = (cost + ringCost) ÷ (1 − marge).

const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Diamètre normalisé: '1/2', '3/4', '1', '1-1/4'…
export function sizeKey(s) {
  const t = plain(s).replace(/["”'″]/g, "").replace(/\s+/g, " ").trim();
  if (!t) return "";
  if (/^(demi|1\/2|½)$/.test(t)) return "1/2";
  if (/^(trois-quarts?|trois quarts?|3\/4|¾)$/.test(t)) return "3/4";
  if (/^(pouce|1|un pouce)$/.test(t)) return "1";
  const m = t.match(/^(\d+)[- ](\d\/\d)$/);
  if (m) return m[1] + "-" + m[2];
  return t;
}

const SZ = "(\\d+[- ]\\d\\/\\d|\\d\\/\\d|\\d+)";
const sizesInName = (name) => {
  const m = plain(name).match(new RegExp(SZ + "\\s*x\\s*" + SZ + "(?:\\s*x\\s*" + SZ + ")?"));
  return m ? [m[1], m[2], m[3]].filter(Boolean).map(sizeKey) : [];
};

const isUponor = (p) => /uponor|propex/.test(plain((p && p.name) + " " + (p && p.category)));
export const isRingProduct = (p) => !!p && isUponor(p) && /\bbague|\bring\b/.test(plain(p.name));

// Diamètres des bagues nécessaires pour un produit ([] = aucune bague).
// 3/8 = filet mâle (flexible de robinet vissé dessus): jamais de bague.
export function ringDims(p) { return rawRingDims(p).filter((d) => d !== "3/8"); }
function rawRingDims(p) {
  if (!p || !isUponor(p) || isRingProduct(p)) return [];
  const main = sizeKey(p.dim);
  if (p.rings != null && p.rings !== "") { const n = Math.max(0, Math.min(6, parseInt(p.rings, 10) || 0)); return Array(n).fill(main); }
  const n = plain(p.name);
  if (/tuyau|pipe|j-clip|\bclip|support|outil|tool/.test(n)) return [];
  const s = sizesInName(p.name);
  if (/antib/.test(n)) return [s[0] || main];
  if (/oreille/.test(n)) return [s[0] || main];
  if (/(^|\s)(t|tee|te)(\s|$)/.test(n)) return s.length === 3 ? s : s.length === 2 ? [s[0], s[0], s[1]] : [main, main, main];
  if (/adapt|cap\b|bouchon|chauffe-eau/.test(n)) return [s[0] || main];
  if (/coude|elbow|coupling|manchon|reduit|reducing|valve/.test(n)) return s.length >= 2 ? [s[0], s[1]] : [main, main];
  return [];
}

// Prix d'une bague par diamètre, d'après les produits « Bague UPONOR » du catalogue
export function ringPrices(products) {
  const out = {};
  Object.values(products || {}).forEach((p) => {
    if (!isRingProduct(p) || !(Number(p.cost) > 0)) return;
    const k = sizeKey(p.dim);
    if (k && out[k] == null) out[k] = Number(p.cost);
  });
  return out;
}

// { dims, cost, missing } pour un produit
export function ringInfo(p, products, prices) {
  const dims = ringDims(p);
  const pr = prices || ringPrices(products);
  let cost = 0; const missing = [];
  dims.forEach((d) => { if (pr[d] > 0) cost += pr[d]; else missing.push(d); });
  return { dims, cost: Math.round(cost * 10000) / 10000, missing };
}

// Texte court: « 2 × 1/2 » ou « 1 × 3/4 + 2 × 1/2 »
export function ringLabel(dims) {
  const c = {};
  dims.forEach((d) => { c[d] = (c[d] || 0) + 1; });
  return Object.entries(c).map(([d, n]) => `${n} × ${d}"`).join(" + ");
}
