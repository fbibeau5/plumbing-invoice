import { loadCatalog, loadRulesText, catalogStd, dimText, sizeOk, ruleOk } from './_normalize.js';

// Identifie UN item fournisseur avec une recherche web (outil de recherche d'Anthropic), puis cherche l'image du produit.
// Résultat gardé sur l'item: it.wr = { n: nom standard, d: description, g: catégorie, m: code catalogue ou null, c: confiance 0-1, u: page source, i: image, s: [sources] }
// Rien n'est relié automatiquement: Bibe accepte ou rejette (action webAccept dans receipts-data.js).

const supItemsKey = (slug) => `plombinvoice_supplier_items_v1_${slug}`;
const SUP_INDEX_KEY = 'plombinvoice_supplier_index_v1';

async function pageImage(url, ms) {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const r = await fetch(url, { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PlomberieRevolutionBot/1.0)', Accept: 'text/html' } });
    const html = (await r.text()).slice(0, 300000);
    clearTimeout(t);
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]*content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    if (!m) return '';
    return new URL(m[1].replace(/&amp;/g, '&'), url).href.slice(0, 500);
  } catch (e) { return ''; }
}

export async function webIdentify(redis, slug, k) {
  const started = Date.now();
  const items = (await redis.get(supItemsKey(slug))) || [];
  const it = items.find((x) => x.k === k);
  if (!it) throw new Error('Item introuvable');
  const sIndex = (await redis.get(SUP_INDEX_KEY)) || {};
  const supplier = (sIndex[slug] || {}).name || slug;
  const catalog = await loadCatalog(redis);
  const catalogText = Object.values(catalog).map((p) => `${p.code}|${p.name}|${dimText(p.dim)}|${p.category}`).join('\n');
  const glossary = await loadRulesText(redis, sIndex);

  const rules = `Tu identifies un article de plomberie (Québec) à partir de la ligne d'une facture de fournisseur, en cherchant sur le web.
Cherche le code fournisseur et/ou la description (sites du fournisseur, fabricants, distributeurs canadiens). Identifie le vrai produit: type, matière, diamètre, marque si pertinente.
Chez les fournisseurs, le PREMIER nombre de la ligne est presque toujours le diamètre en pouces.
Réponds UNIQUEMENT par un objet JSON (sans backticks, sans texte avant ou après):
{"name": nom standard en français, format "Type [matière] dimension" (ex: "Coude ABS 90° 1 1/2 po"), sans marque sauf si essentielle,
 "desc": UNE phrase (max 100 car.) qui dit à quoi sert l'article, seulement ce que tu as trouvé,
 "cat": catégorie courte (ABS, PVC, Cuivre, PEX, Fonte, Robinetterie, Fixations, Colles et solvants, Outils, Divers...),
 "match": code du catalogue Plomberie Révolution si c'est EXACTEMENT le même article (même type ET même diamètre ET même matière), sinon null,
 "conf": ta confiance que l'identification est correcte, de 0 à 1 (0.9+ seulement si une source confirme le produit; 0.5 ou moins si tu devines à partir de la description),
 "src": URL de la page produit la plus fiable que tu as trouvée (ou "")}
Si tu ne trouves rien de fiable, donne quand même ton meilleur nom à partir de la description avec conf <= 0.4.
Si le glossaire de Bibe explique un terme, il a PRIORITÉ.`;

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 48000);
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    signal: ctl.signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-sonnet-5-5',
      max_tokens: 2500,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: rules + '\n\nCATALOGUE PLOMBERIE RÉVOLUTION (code|nom|dimension|catégorie):\n' + catalogText, cache_control: { type: 'ephemeral' } },
          { type: 'text', text: 'ITEM À IDENTIFIER:\n' + JSON.stringify({ fournisseur: supplier, code: it.c || '', description: it.d || '', unite: it.u || '', nom_propose_par_ia: it.s || '' }) + glossary },
        ],
      }],
    }),
  });
  clearTimeout(timer);
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || 'Erreur Anthropic');
  const blocks = d.content || [];
  const found = [];
  for (const b of blocks) if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const x of b.content) if (x.url) found.push({ t: String(x.title || '').slice(0, 80), u: x.url });
  const raw = blocks.filter((b) => b.type === 'text').map((b) => b.text || '').join('');
  const a = raw.indexOf('{'), z = raw.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error('Réponse illisible');
  const o = JSON.parse(raw.slice(a, z + 1));

  let p = o.match != null ? catalog[String(o.match)] : null;
  if (p && (!sizeOk(it.d, p) || !ruleOk(it.d, p, slug) || (it.bad || []).includes(String(p.code)))) p = null;
  let u = String(o.src || '').trim();
  if (u && !/^https?:\/\//.test(u)) u = '';
  if (!u && found.length) u = found[0].u;
  const img = u && Date.now() - started < 52000 ? await pageImage(u, Math.max(1500, 56000 - (Date.now() - started))) : '';
  const wr = {
    n: String(o.name || '').trim().slice(0, 120),
    d: String(o.desc || '').trim().slice(0, 140),
    g: String(o.cat || '').trim().slice(0, 30),
    m: p ? p.code : null,
    mn: p ? catalogStd(p) : '',
    c: Math.max(0, Math.min(1, Number(o.conf) || 0)),
    u,
    i: img,
    s: found.slice(0, 4),
    at: new Date().toISOString().slice(0, 10),
  };
  if (!wr.n) throw new Error('Pas de nom');
  // relire avant d'écrire (un autre appel a pu modifier la liste pendant la recherche)
  const fresh = (await redis.get(supItemsKey(slug))) || [];
  const t = fresh.find((x) => x.k === k);
  if (t) { t.wr = wr; await redis.set(supItemsKey(slug), fresh); }
  return wr;
}

// Applique l'acceptation d'un résultat web sur un item (en mémoire)
function applyAccept(it) {
  const wr = it.wr;
  if (wr.m) {
    if (it.sc && String(it.sc) !== String(wr.m)) it.bad = [...new Set([...(it.bad || []), String(it.sc)])];
    it.sc = wr.m; it.s = wr.mn || wr.n; it.sd = ''; it.rm = true; it.man = true;
  } else {
    it.s = wr.n; it.sd = wr.d; if (wr.g) it.sg = wr.g; it.ig = true; it.ok = true;
  }
  if (wr.i) it.img = wr.i;
  if (wr.u) it.src = wr.u;
  delete it.wr;
}

// Accepter (ou rejeter) le résultat d'une recherche web
export async function webDecide(redis, slug, k, accept, name) {
  const key = supItemsKey(slug);
  const items = (await redis.get(key)) || [];
  const it = items.find((x) => x.k === k);
  if (!it || !it.wr) return 0;
  if (!accept) { delete it.wr; it.wx = true; await redis.set(key, items); return 1; } // wx = rejeté, ne pas relancer
  const nm = String(name || '').trim().slice(0, 120);
  if (nm) { it.wr.n = nm; it.wr.m = null; it.wr.mn = ''; } // nom écrit à la main: pas de lien automatique au catalogue
  applyAccept(it);
  await redis.set(key, items);
  return 1;
}

// Accepter d'un coup tous les résultats dont la confiance est >= min (dry = seulement compter)
export async function webDecideMin(redis, min, dry) {
  const sIndex = (await redis.get(SUP_INDEX_KEY)) || {};
  let n = 0, linked = 0;
  const sample = [];
  for (const slug of Object.keys(sIndex)) {
    const key = supItemsKey(slug);
    const items = (await redis.get(key)) || [];
    let ch = false;
    for (const it of items) {
      if (!it.wr || !(it.wr.c >= min)) continue;
      n++; if (it.wr.m) linked++;
      if (sample.length < 5) sample.push({ d: it.d, n: it.wr.m ? it.wr.mn : it.wr.n });
      if (!dry) { applyAccept(it); ch = true; }
    }
    if (ch) await redis.set(key, items);
  }
  return { n, linked, sample };
}
