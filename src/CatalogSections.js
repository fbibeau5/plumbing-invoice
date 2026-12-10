import React from "react";
import { openSupplierSheet } from "./sheetBus";

// Recherche par mots (accents et ordre ignorés), même règle pour le catalogue interne et les fournisseurs
export const normS = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
export const wordsOf = (q) => normS(q).split(/\s+/).filter(Boolean);
export const hasAllWords = (hay, words) => { const h = normS(hay); return words.every((w) => h.includes(w)); };

// Items fournisseurs (rows de useAllSupplierItems: { it, sl, name }) qui contiennent tous les mots cherchés
export function searchSupplierRows(rows, q) {
  const words = wordsOf(q);
  if (!rows || !words.length) return [];
  return rows.filter((r) => hasAllWords((r.it.s || "") + " " + (r.it.d || "") + " " + (r.it.c || "") + " " + (r.it.sg || ""), words));
}

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });

// Boutons de section de l'onglet Catalogue: Tout / Mon catalogue / Fournisseurs (avec le nombre de résultats pendant une recherche)
export function CatalogSections({ C, section, onSection, searching, internalCount, supplierCount }) {
  const defs = [["tout", "🔎 Tout"], ["interne", "📦 Mon catalogue"], ["fournisseurs", "🏭 Fournisseurs"]];
  const count = { interne: internalCount, fournisseurs: supplierCount };
  return (
    <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
      {defs.map(([id, label]) => (
        <button key={id} onClick={() => onSection(id)} style={{ flex: 1, padding: "10px 6px", borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${section === id ? C.accent : C.border}`, background: section === id ? C.accent : C.card, color: section === id ? "#fff" : C.text }}>
          {label}{searching && count[id] != null ? ` (${count[id]})` : ""}
        </button>
      ))}
    </div>
  );
}

// Champ de recherche partagé (utilisé dans la section Fournisseurs)
export function SharedSearch({ C, value, onChange }) {
  return (
    <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Rechercher un item ou un code…" type="search" autoComplete="off"
      style={{ width: "100%", boxSizing: "border-box", background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", color: C.text, fontFamily: "inherit", fontSize: 16, marginBottom: 10 }} />
  );
}

// Groupe « 🏭 Fournisseurs (M) » sous la liste du catalogue interne quand on cherche dans « Tout »
export function SupplierGroup({ C, matches, loading, onSeeAll }) {
  const MAX = 15;
  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 8 }}>🏭 Fournisseurs ({matches.length})</div>
      {loading && <div style={{ fontSize: 12, color: C.textMuted }}>Chargement des fournisseurs…</div>}
      {!loading && !matches.length && <div style={{ fontSize: 12, color: C.textMuted }}>Rien chez les fournisseurs.</div>}
      {matches.slice(0, MAX).map((r, i) => {
        const it = r.it;
        return (
          <div key={r.sl + "|" + (it.k || it.c || i)} onClick={() => openSupplierSheet(r.sl, it, r.name)} role="button" style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 10px", marginBottom: 6, cursor: "pointer" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: C.text, overflowWrap: "anywhere", minWidth: 0 }}>{it.s || it.d || it.c}</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: C.text, whiteSpace: "nowrap" }}>{money(it.p)}</div>
            </div>
            <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere" }}>
              {r.name}{it.c ? ` · ${it.c}` : ""}{it.dt ? ` · payé le ${String(it.dt).slice(0, 10)}` : ""}{it.sc ? " · ✓ dans mon catalogue" : ""}
            </div>
          </div>
        );
      })}
      {matches.length > MAX && <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 6 }}>… et {matches.length - MAX} autres.</div>}
      {matches.length > 0 && (
        <button onClick={onSeeAll} style={{ width: "100%", padding: "10px", borderRadius: 8, border: `1px solid ${C.accent}`, background: "transparent", color: C.accent, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
          Voir tout dans Fournisseurs →
        </button>
      )}
    </div>
  );
}
