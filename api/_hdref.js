// Prix de référence Home Depot (homedepot.ca) pour un produit du catalogue Révolution.
// Recherche web d'Anthropic limitée à homedepot.ca; rien ne change les coûts: simple référence affichée dans la fiche.
// Redis `plombinvoice_hd_ref_v1` = { [code]: { p: prix unitaire $, pk: qté du paquet, pp: prix du paquet, n: nom chez HD, b: marque,
//   u: lien, c: confiance 0-1, x: note, at: date ISO, f: false si rien trouvé } }
import { dimText } from './_normalize.js';


export const HD_KEY = 'plombinvoice_hd_ref_v1'; // ancien format (essai), encore lu
export const HD_HASH = 'plombinvoice_hd_ref_h1'; // un champ par produit: écritures en parallèle sans écraser les autres
export const HD_STALE_MS = 30 * 24 * 3600 * 1000; // prix revérifié après 30 jours

export async function hdAll(redis) {
  let old = {}, h = {};
  try { old = (await redis.get(HD_KEY)) || {}; } catch (e) { /* ignore */ }
  try { h = (await redis.hgetall(HD_HASH)) || {}; } catch (e) { /* ignore */ }
  const out = { ...old };
  for (const [k, v] of Object.entries(h)) { try { out[k] = typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { /* ignore */ } }
  return out;
}

// Un passage de la recherche de tout le catalogue: produits sans prix HD ou vérifiés il y a plus de 30 jours
export async function hdBatch(redis, catalog, parallel = 5) {
  // Un produit par recherche en parallèle (≈ 20-30 s), pour rester sous la limite de 60 s de Vercel
  const refs = await hdAll(redis);
  const now = Date.now();
  const fresh = (p) => { const r = refs[String(p.code)]; if (r && r.ps === 'manuel') return true; if (!r || now - Date.parse(r.at || 0) >= HD_STALE_MS) return false; if (!r.f && /trop longue/.test(r.x || '') && now - Date.parse(r.at || 0) >= 2 * 86400000) return false; /* délai dépassé: réessayé 2 jours plus tard */ if (!r.v && r.f && (packOf(p.name) > 1 || (r.c || 0) < 0.85)) return false; if (!r.f && /prix|price/i.test(r.x || '') && String(r.at) < '2026-12-19T02:44:52Z') return false; return true; }; // « trouvé mais prix illisible » d'avant le 2026-12-19: refait une fois pour garder le lien // ancien format: refait les paquets et les prix incertains
  const todo = Object.values(catalog).filter((p) => p && p.code && p.name && !fresh(p));
  let done = 0, errors = 0, lastError = '';
  await Promise.all(todo.slice(0, parallel).map(async (p) => {
    try { await hdLookup(redis, p); done++; } catch (e) {
      errors++; lastError = String(e.message || e).slice(0, 160);
      // Réponse illisible pour CE produit: on le marque « rien trouvé » pour ne pas bloquer la file
      if (/illisible|JSON|Unexpected|abort/i.test(lastError)) { // aussi: délai de 52 s dépassé (sinon la chaîne s'arrête dès que 5 recherches de suite sont trop lentes)
        const code = String(p.code).replace(/[^\w-]/g, '');
        await redis.hset(HD_HASH, { [code]: JSON.stringify({ f: false, x: /abort/i.test(lastError) ? 'Recherche trop longue (touche Revérifier)' : 'Réponse illisible', at: new Date().toISOString() }) });
        done++;
      }
    }
  }));
  return { done, errors, lastError, remaining: Math.max(0, todo.length - done), total: Object.keys(catalog).length };
}

// Nombre de pièces dans NOTRE produit (« paquet de 3 », « pack of 10 », « (3 pk) »): 1 si vendu à l'unité
export const packOf = (name) => {
  const m = String(name || '').match(/(?:paquet|pqt|bo[iî]te|pack|sac)\s*(?:de|of)?\s*(\d{1,4})|\((\d{1,4})\s*(?:pk|pcs?|mcx|morceaux)\)|(\d{1,4})\s*(?:-|\s)?pack\b/i);
  const n = m ? parseInt(m[1] || m[2] || m[3], 10) : 1;
  return n > 1 && n < 10000 ? n : 1;
};

// « ✏️ Noter le prix vu »: prix lu à la main sur homedepot.ca (pour l'unité de NOTRE produit). Garde le lien et le nom trouvés.
// Une entrée manuelle n'est jamais remplacée par la relance mensuelle (seulement par « Revérifier »).
export async function hdSetManual(redis, code, price, name) {
  const k = String(code || '').replace(/[^\w-]/g, '');
  const p = Math.round(Number(String(price).replace(',', '.')) * 100) / 100;
  if (!k || !(p > 0 && p < 100000)) throw new Error('Prix invalide');
  const all = await hdAll(redis);
  const old = all[k] || {};
  const res = { v: 2, f: true, p, ou: packOf(name), ps: 'manuel', c: 1, n: old.n || '', b: old.b || '', u: old.u || '', x: '', at: new Date().toISOString() };
  await redis.hset(HD_HASH, { [k]: JSON.stringify(res) });
  return res;
}

export async function hdLookup(redis, prod) {
  const code = String(prod && prod.code || '').replace(/[^\w-]/g, '');
  if (!code || !prod.name) throw new Error('Produit invalide');
  const rules = `Tu cherches sur homedepot.ca (Home Depot Canada, prix en dollars canadiens) l'article équivalent à un produit de plomberie d'un plombier du Québec.
Équivalent = MÊME type de raccord ou d'article, MÊME diamètre, MÊME système:
- « UPONOR » = PEX-A à expansion (F1960): Uponor ProPEX ou équivalent PEX-A expansion (ex. Apollo PEX-A, SharkBite PEX-A expansion). Jamais du PEX à sertir (crimp) ni à pousser (push-fit).
- « PROPRESS » = raccord de cuivre à sertir Viega ProPress (ou équivalent à sertir pour cuivre).
- « ABS » = raccord ABS DWV (drain); « PVC » = PVC; « PEX » seul = PEX ordinaire.
Dimensions: Demi = 1/2 po, Trois-Quart = 3/4 po, POUCE = 1 po, 1.5 = 1 1/2 po; un nombre seul = pouces.
PRIX: il doit venir de la page produit ACTUELLE de homedepot.ca. Trouve la page avec la recherche, puis OUVRE-LA avec l'outil web_fetch pour lire le prix affiché aujourd'hui.
Les extraits de recherche contiennent souvent de vieux prix: ne t'y fie pas. Si tu n'as pas pu lire le prix sur la page elle-même, ou si deux prix se contredisent, mets "conf" à 0.4 au maximum et "priceSource": "extrait".
Indique le prix tel qu'affiché ("packPrice" = prix affiché pour l'article vendu, "pack" = nombre de pièces de cet article); le calcul par pièce est fait ensuite.
Réponds UNIQUEMENT par un objet JSON (sans texte autour):
{"found": true|false, "price": prix d'UNE pièce en $ (nombre), "pack": nombre de pièces dans le paquet (1 si vendu à l'unité), "packPrice": prix affiché du paquet,
 "name": nom exact du produit chez Home Depot, "brand": marque, "url": lien homedepot.ca de la page produit,
 "conf": confiance 0 à 1 que c'est le même article ET le bon prix d'aujourd'hui (0.9+ seulement si tu as lu le prix sur la page produit elle-même), "priceSource": "page" ou "extrait",
 "note": courte précision en français si utile (ex. "marque différente", "paquet de 10", "prix non affiché"), sinon ""}
Si tu trouves l'article équivalent mais que son prix n'est lisible nulle part (page chargée en JavaScript), réponds quand même "found": true avec "name", "brand", "url", "conf" (confiance sur l'article), "price": null et une note courte.
Si tu ne trouves pas d'équivalent fiable sur homedepot.ca, réponds {"found": false, "note": "raison courte"}.`;
  const ourPack = packOf(prod.name);
  const item = { produit: prod.name, dimension: dimText(prod.dim), categorie: prod.category || '', vendu_par: ourPack > 1 ? `paquet de ${ourPack}` : 'unité' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 52000);
  const messages = [{ role: 'user', content: rules + '\n\nPRODUIT:\n' + JSON.stringify(item) }];
  const call = () => fetch('https://api.anthropic.com/v1/messages', {
    signal: ctl.signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 4000,
      tools: [
        { type: 'web_search_20260318', name: 'web_search', max_uses: 3, allowed_domains: ['homedepot.ca'] },
        // Ouvre la page produit pour lire le prix du jour (les extraits de recherche gardent de vieux prix)
        { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 2, allowed_domains: ['homedepot.ca'], max_content_tokens: 20000, use_cache: false },
      ],
      messages,
    }),
  }).then((x) => x.json());
  let d = await call();
  for (let k = 0; k < 2 && d && d.stop_reason === 'pause_turn'; k++) { messages.push({ role: 'assistant', content: d.content }); d = await call(); }
  clearTimeout(timer);
  if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
  const raw = (d.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('');
  const a = raw.indexOf('{'), z = raw.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error('Réponse illisible');
  const o = JSON.parse(raw.slice(a, z + 1));
  const num = (v) => { const n = Number(String(v ?? '').replace(',', '.').replace(/[^\d.]/g, '')); return n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null; };
  let url = String(o.url || '').trim();
  if (!/^https:\/\/(www\.)?homedepot\.ca\//i.test(url)) url = '';
  const pk = Math.max(1, parseInt(o.pack, 10) || 1);
  const pp = num(o.packPrice) || (num(o.price) ? Math.round(num(o.price) * pk * 100) / 100 : null);
  // Prix ramené à NOTRE unité: même paquet → prix du paquet; sinon prix par pièce × pièces de notre produit
  const unit = pp ? Math.round((pp / pk) * ourPack * 100) / 100 : null;
  let conf = Math.max(0, Math.min(1, Number(o.conf) || 0));
  if (String(o.priceSource || '') !== 'page') conf = Math.min(conf, 0.4);
  const res = o.found && unit
    ? { v: 2, f: true, p: unit, ou: ourPack, ps: String(o.priceSource || '') === 'page' ? 'page' : 'extrait', pk, pp, n: String(o.name || '').slice(0, 140), b: String(o.brand || '').slice(0, 40), u: url.slice(0, 400), c: conf, x: String(o.note || '').slice(0, 120), at: new Date().toISOString() }
    : o.found && url
      // Article équivalent trouvé, mais prix illisible (homedepot.ca charge le prix en JavaScript): on garde le lien
      ? { v: 2, f: true, np: true, ou: ourPack, n: String(o.name || '').slice(0, 140), b: String(o.brand || '').slice(0, 40), u: url.slice(0, 400), c: Math.max(0, Math.min(1, Number(o.conf) || 0)), x: String(o.note || '').slice(0, 120), at: new Date().toISOString() }
      : { v: 2, f: false, x: String(o.note || 'Rien trouvé').slice(0, 120), at: new Date().toISOString() };
  await redis.hset(HD_HASH, { [code]: JSON.stringify(res) });
  return res;
}
