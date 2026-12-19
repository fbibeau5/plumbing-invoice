// Prix de référence Home Depot (homedepot.ca) pour un produit du catalogue Révolution.
// Recherche web d'Anthropic limitée à homedepot.ca; rien ne change les coûts: simple référence affichée dans la fiche.
// Redis `plombinvoice_hd_ref_v1` = { [code]: { p: prix unitaire $, pk: qté du paquet, pp: prix du paquet, n: nom chez HD, b: marque,
//   u: lien, c: confiance 0-1, x: note, at: date ISO, f: false si rien trouvé } }

export const HD_KEY = 'plombinvoice_hd_ref_v1';

const DIMS = { 'demi': '1/2 po', 'trois-quart': '3/4 po', 'pouce': '1 po', '1.5': '1 1/2 po' };
const dimText = (d) => { const k = String(d || '').trim().toLowerCase(); return DIMS[k] || (k ? k + (/^\d/.test(k) && !/po|"/.test(k) ? ' po' : '') : ''); };

export async function hdLookup(redis, prod) {
  const code = String(prod && prod.code || '').replace(/[^\w-]/g, '');
  if (!code || !prod.name) throw new Error('Produit invalide');
  const rules = `Tu cherches sur homedepot.ca (Home Depot Canada, prix en dollars canadiens) l'article équivalent à un produit de plomberie d'un plombier du Québec.
Équivalent = MÊME type de raccord ou d'article, MÊME diamètre, MÊME système:
- « UPONOR » = PEX-A à expansion (F1960): Uponor ProPEX ou équivalent PEX-A expansion (ex. Apollo PEX-A, SharkBite PEX-A expansion). Jamais du PEX à sertir (crimp) ni à pousser (push-fit).
- « PROPRESS » = raccord de cuivre à sertir Viega ProPress (ou équivalent à sertir pour cuivre).
- « ABS » = raccord ABS DWV (drain); « PVC » = PVC; « PEX » seul = PEX ordinaire.
Dimensions: Demi = 1/2 po, Trois-Quart = 3/4 po, POUCE = 1 po, 1.5 = 1 1/2 po; un nombre seul = pouces.
Donne le prix pour UNE pièce: si l'article est vendu en paquet, divise le prix du paquet par le nombre de pièces.
Réponds UNIQUEMENT par un objet JSON (sans texte autour):
{"found": true|false, "price": prix d'UNE pièce en $ (nombre), "pack": nombre de pièces dans le paquet (1 si vendu à l'unité), "packPrice": prix affiché du paquet,
 "name": nom exact du produit chez Home Depot, "brand": marque, "url": lien homedepot.ca de la page produit,
 "conf": confiance 0 à 1 que c'est le même article ET le bon prix (0.9+ seulement si la page/résultat montre clairement l'article et son prix),
 "note": courte précision en français si utile (ex. "marque différente", "paquet de 10", "prix non affiché"), sinon ""}
Si tu ne trouves pas d'équivalent fiable sur homedepot.ca, réponds {"found": false, "note": "raison courte"}.`;
  const item = { produit: prod.name, dimension: dimText(prod.dim), categorie: prod.category || '' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 50000);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    signal: ctl.signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 1500,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3, allowed_domains: ['homedepot.ca'] }],
      messages: [{ role: 'user', content: rules + '\n\nPRODUIT:\n' + JSON.stringify(item) }],
    }),
  });
  clearTimeout(timer);
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
  const raw = (d.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('');
  const a = raw.indexOf('{'), z = raw.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error('Réponse illisible');
  const o = JSON.parse(raw.slice(a, z + 1));
  const num = (v) => { const n = Number(String(v ?? '').replace(',', '.').replace(/[^\d.]/g, '')); return n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null; };
  let url = String(o.url || '').trim();
  if (!/^https:\/\/(www\.)?homedepot\.ca\//i.test(url)) url = '';
  const res = o.found && num(o.price)
    ? { f: true, p: num(o.price), pk: Math.max(1, parseInt(o.pack, 10) || 1), pp: num(o.packPrice), n: String(o.name || '').slice(0, 140), b: String(o.brand || '').slice(0, 40), u: url.slice(0, 400), c: Math.max(0, Math.min(1, Number(o.conf) || 0)), x: String(o.note || '').slice(0, 120), at: new Date().toISOString() }
    : { f: false, x: String(o.note || 'Rien trouvé').slice(0, 120), at: new Date().toISOString() };
  const all = (await redis.get(HD_KEY)) || {};
  all[code] = res;
  await redis.set(HD_KEY, all);
  return res;
}
