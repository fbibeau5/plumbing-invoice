// Versions des listes de matériel (V1, V2…): rouvrir une liste ne modifie JAMAIS la sauvegarde d'origine.
// Dès qu'un prix ou une quantité change, une nouvelle version est créée (entry.ver, entry.prevId = version remplacée).
// Seule la dernière version d'une chaîne compte (rendez-vous, À facturer, Copier pour Sage, image, palmarès).

// Ids des versions remplacées par une autre
export const supersededIds = (history) => new Set((history || []).map((e) => e && e.prevId).filter(Boolean));
// Listes à jour seulement (sans les anciennes versions)
export const currentLists = (history) => { const s = supersededIds(history); return (history || []).filter((e) => e && !s.has(e.id)); };
export const verOf = (e) => (e && e.ver) || 1;
// Dernière version de la chaîne d'une liste
export const headOf = (history, entry) => {
  let cur = entry, guard = 0;
  while (cur && guard++ < 50) { const next = (history || []).find((e) => e && e.prevId === cur.id); if (!next) break; cur = next; }
  return cur;
};
// Toutes les versions de la chaîne (de la plus ancienne à la plus récente)
export const chainOf = (history, entry) => {
  const byId = {}; (history || []).forEach((e) => { if (e) byId[e.id] = e; });
  let first = entry, guard = 0;
  while (first && first.prevId && byId[first.prevId] && guard++ < 50) first = byId[first.prevId];
  const out = []; let cur = first; guard = 0;
  while (cur && guard++ < 50) { out.push(cur); cur = (history || []).find((e) => e && e.prevId === cur.id); }
  return out;
};
