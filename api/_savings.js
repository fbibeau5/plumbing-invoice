// Économies possibles: items achetés récemment plus cher qu'ailleurs (autres fournisseurs) ou qu'au coût du catalogue.
import PRODUCT_NAMES from './_products.js'; // noms seulement (pas de coûts)
// Copie identique côté client: src/savings.js (garder les deux synchronisés).
export const SAV_PCT = 0.10; // écart minimal (10 %)
export const SAV_RECENT_DAYS = 180; // l'achat signalé doit dater de moins de 6 mois
export const SAV_REF_DAYS = 365; // prix des autres fournisseurs: moins de 12 mois
export const SAV_SUSPECT = 4; // prix 4× plus haut ou plus: probablement une autre unité (boîte vs pièce)

// items: [{ sc, p, dt, h, d, s, _sl, _name }] (un item fournisseur relié au catalogue par sc)
// catalog: { "<code>": { name, dim, category, cost } }
export function findSavings(items, catalog = {}, now = Date.now()) {
  const day = (n) => new Date(now - n * 86400000).toISOString().slice(0, 10);
  const recent = day(SAV_RECENT_DAYS), refLimit = day(SAV_REF_DAYS);
  const groups = new Map();
  for (const it of items || []) {
    if (!it.sc || !(it.p > 0) || !it.dt || it.dt < refLimit) continue;
    const g = groups.get(String(it.sc)) || {};
    if (!g[it._sl] || it.dt > g[it._sl].dt) g[it._sl] = it; // un seul item par fournisseur (le plus récent)
    groups.set(String(it.sc), g);
  }
  const out = [];
  for (const [code, g] of groups) {
    const sups = Object.values(g);
    const prod = catalog[code] || null;
    const cost = prod && prod.cost > 0 ? prod.cost : 0;
    for (const it of sups) {
      if (it.dt < recent) continue;
      const best = sups.filter((o) => o !== it).sort((a, b) => a.p - b.p)[0] || null;
      const vsSup = best && it.p >= best.p * (1 + SAV_PCT) ? (it.p - best.p) / best.p : null;
      const vsCat = cost && it.p >= cost * (1 + SAV_PCT) ? (it.p - cost) / cost : null;
      if (vsSup == null && vsCat == null) continue;
      const h0 = (it.h || [])[0];
      const qty = h0 && h0[0] === it.dt && h0[2] > 0 ? h0[2] : 0;
      const ref = vsSup != null ? best.p : cost; // référence: l'autre fournisseur, sinon le coût du catalogue
      out.push({
        code, name: prod ? prod.name + (prod.dim ? " " + prod.dim : "") : it.s || it.d, cat: prod ? prod.category : it.sg || "",
        it, sl: it._sl, supName: it._name || it._sl, qty,
        best: vsSup != null ? best : null, vsSup, cost: vsCat != null ? cost : 0, vsCat,
        save: qty ? +((it.p - ref) * qty).toFixed(2) : 0,
        suspect: it.p >= ref * SAV_SUSPECT,
      });
    }
  }
  return out.sort((a, b) => (a.suspect - b.suspect) || (b.save - a.save) || Math.max(b.vsSup || 0, b.vsCat || 0) - Math.max(a.vsSup || 0, a.vsCat || 0));
}

const fmt = (n) => (Number(n) || 0).toFixed(2).replace('.', ',') + ' $';

// Une fois par jour (8 h ou plus): push si de nouveaux achats trop chers sont apparus. Le premier passage ne fait que mémoriser l'existant.
export async function savingsAlert(redis, sendAll, date, min) {
  if (min < 8 * 60) return false;
  const META = 'plombinvoice_savings_meta_v1';
  const meta = (await redis.get(META)) || {};
  if (meta.day === date) return false;
  const idx = (await redis.get('plombinvoice_supplier_index_v1')) || {};
  const items = [];
  for (const sl of Object.keys(idx)) {
    const list = (await redis.get('plombinvoice_supplier_items_v1_' + sl)) || [];
    for (const it of list) items.push({ ...it, _sl: sl, _name: (idx[sl] || {}).name || sl });
  }
  const rows = findSavings(items, PRODUCT_NAMES).filter((r) => r.vsSup != null && !r.suspect); // serveur: autres fournisseurs seulement (pas de coûts du catalogue ici)
  const keyOf = (r) => r.sl + '|' + r.it.k + '|' + r.it.dt;
  const seen = new Set(meta.seen || []);
  const fresh = rows.filter((r) => !seen.has(keyOf(r)));
  const next = { day: date, seen: [...new Set([...rows.map(keyOf), ...(meta.seen || [])])].slice(0, 600) };
  const first = !meta.seen;
  await redis.set(META, next);
  if (first || !fresh.length) return false;
  const top = fresh.slice(0, 3).map((r) => `${r.name}: ${r.supName} ${fmt(r.it.p)} vs ${r.best._name || r.best._sl} ${fmt(r.best.p)} (+${Math.round(r.vsSup * 100)} %)`);
  await sendAll({ title: `💸 ${fresh.length} prix à vérifier`, body: top.join('\n') + (fresh.length > 3 ? `\n… et ${fresh.length - 3} autre(s)` : ''), tag: 'savings', url: '/?tab=catalog&mode=econ' });
  return true;
}
