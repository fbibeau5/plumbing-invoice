// Ouvre la fiche d'un item de n'importe où (un seul « SheetHost » monté dans App.js écoute ces événements)
export const SHEET_EVENT = "open-product-sheet";
export const openProductSheet = (code) => { if (code != null && code !== "") window.dispatchEvent(new CustomEvent(SHEET_EVENT, { detail: { code: String(code) } })); };
// Item d'un fournisseur (it = ligne du catalogue fournisseur, sl = identifiant du fournisseur, name = nom affiché)
export const openSupplierSheet = (sl, it, name) => { if (it) window.dispatchEvent(new CustomEvent(SHEET_EVENT, { detail: { sup: { sl, it, name: name || sl } } })); };
// Item fournisseur retrouvé par son fournisseur + clé (ex.: ligne du Stock qui n'a gardé que { sl, k })
export const openSupplierKeySheet = (sl, k) => { if (sl && k) window.dispatchEvent(new CustomEvent(SHEET_EVENT, { detail: { supKey: { sl, k } } })); };
// Ouvre la fiche d'une ligne du Stock (produit du catalogue ou item fournisseur); retourne false si la ligne est libre
export const openStockSheet = (it) => {
  if (it && it.code) { openProductSheet(it.code); return true; }
  if (it && it.sup && it.sup.sl && it.sup.k) { openSupplierKeySheet(it.sup.sl, it.sup.k); return true; }
  return false;
};
