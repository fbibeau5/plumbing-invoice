import React from "react";
// Types de rendez-vous (couleur dans l'horaire). Pour changer la liste: modifier ici seulement.
export const EV_TYPES = [
  { id: "service",     label: "Service / réparation", color: "#1a6bb5" },
  { id: "installation",label: "Installation",         color: "#7c3aed" },
  { id: "fond",        label: "Fond de terre",        color: "#92400e" },
  { id: "rough",       label: "Rough",                color: "#db2777" },
  { id: "finition",    label: "Finition",             color: "#65a30d" },
  { id: "chantier",    label: "Chantier (rough / finition)", color: "#0d9488" },
  { id: "soumission",  label: "Soumission / visite",  color: "#d97706" },
  { id: "urgence",     label: "Urgence",              color: "#dc2626" },
  { id: "autre",       label: "Autre",                color: "#64748b" },
];
const BY_ID = Object.fromEntries(EV_TYPES.map((t) => [t.id, t]));
export const typeOf = (ev) => (ev && BY_ID[ev.type]) || null;
// Couleur du rendez-vous: celle du type; sans type, la couleur du statut (comme avant).
export const evColor = (ev, statusColors, fallback) => (typeOf(ev) ? typeOf(ev).color : (statusColors && statusColors[ev && ev.status]) || fallback);

// Petite légende des couleurs sous la grille.
export function EvLegend({ C }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px", margin: "2px 0 10px", fontSize: 11, color: C.textMuted }}>
      {EV_TYPES.map((t) => (<span key={t.id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 10, height: 10, borderRadius: 3, background: t.color, display: "inline-block" }} />{t.label}</span>))}
    </div>
  );
}
