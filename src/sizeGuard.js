// Copie côté navigateur du garde-fou de api/_normalize.js (diamètre fournisseur = diamètre catalogue)
const DIM = { '1.5': '1 1/2 po', '1.25': '1 1/4 po', Demi: '1/2 po', 'Trois-Quart': '3/4 po', POUCE: '1 po' };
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
// Version souple pour les suggestions manuelles: seul le PREMIER diamètre du fournisseur doit être celui du produit
// (un réduit « 1-1/2X1/2 » peut correspondre à un produit dont la dimension est 1 1/2). Rien n'est relié sans un toucher.
export function leadOk(supplierDesc, p) {
  const lead = leadSizes(supplierDesc);
  if (!lead || !p) return true;
  const { sizes, hadDim } = catalogSizes(p);
  if (!hadDim || !sizes.size) return true;
  return [...sizes].some((c) => Math.abs(c - lead[0]) < 0.01);
}

// true = correspondance plausible (ou impossible à juger); false = diamètre incompatible
export function sizeOk(supplierDesc, p) {
  const lead = leadSizes(supplierDesc);
  if (!lead || !p) return true;
  const { sizes, hadDim } = catalogSizes(p);
  if (!hadDim || !sizes.size) return true;
  return lead.every((n) => [...sizes].some((c) => Math.abs(c - n) < 0.01));
}


// Règle Emco / Noble: un item « Q&E » est un produit UPONOR (expansion): lien refusé vers un autre produit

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
// Termes fournisseurs expliqués à l'écran
export const explainTerms = (d) => (hasWHA(d) && /W\s*\/?\s*WHA|\bWHA\b/i.test(String(d || '')) ? "W/WHA = avec antibélier" : "");

export function ruleOk(desc, p, slug) {
  if (!whaOk(desc, p)) return false;
  if (!p || !/emco|noble/.test(String(slug || '')) || !/\bQ\s*(?:&|\+|AND)\s*E\b/i.test(String(desc || ''))) return true;
  return /uponor|propex|expansion/i.test(String(p.name || '')) || String(p.category || '') === 'ROUGH UPONOR';
}
