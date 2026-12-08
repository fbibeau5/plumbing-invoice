import React, { useState } from "react";

// Alertes « ‼️ Matériel important » d'un rendez-vous: pièces à ne pas oublier avant d'arriver au chantier.
// Champ ev.matAlerts = [{ id, text, done }]  (done = chargé dans le camion). Sauvegardé via onUpdate (update du rendez-vous).
export const openAlerts = (ev) => (Array.isArray(ev && ev.matAlerts) ? ev.matAlerts : []).filter((a) => a && a.text && !a.done);
export const alertMark = (ev) => (openAlerts(ev).length ? "‼️ " : "");

export const MAT_REM = [["eve", "Veille 17 h"], ["morning", "Jour même 7 h"], ["h2", "2 h avant"], ["h1", "1 h avant"]];
export const DEFAULT_MAT_REM = ["eve"];

export default function MatAlerts({ ev, C, onUpdate }) {
  const list = Array.isArray(ev.matAlerts) ? ev.matAlerts : [];
  const [txt, setTxt] = useState("");
  const [adding, setAdding] = useState(false);
  const open = list.filter((a) => !a.done).length;
  const save = (next) => onUpdate({ matAlerts: next });
  const add = () => {
    const t = txt.trim();
    if (!t) return;
    save([...list, { id: Math.random().toString(36).slice(2, 9), text: t, done: false }]);
    setTxt("");
  };
  const toggle = (id) => save(list.map((a) => (a.id === id ? { ...a, done: !a.done } : a)));
  const del = (id) => save(list.filter((a) => a.id !== id));

  if (!list.length && !adding) {
    return (
      <button onClick={(e) => { e.stopPropagation(); setAdding(true); }} style={{ marginTop: 6, padding: "7px 10px", borderRadius: 8, border: `1px dashed ${C.border}`, background: "transparent", color: C.textMuted, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
        ‼️ Ajouter une alerte de matériel important
      </button>
    );
  }
  return (
    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 6, padding: "8px 10px", borderRadius: 10, border: `2px solid ${open ? "#dc2626" : C.border}`, background: open ? "rgba(220,38,38,0.06)" : "transparent" }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: open ? "#dc2626" : C.textMuted, marginBottom: 4 }}>
        ‼️ Matériel important{list.length ? ` (${open} à charger)` : ""}
      </div>
      {list.map((a) => (
        <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", borderTop: `1px solid ${C.border}` }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0, cursor: "pointer" }}>
            <input type="checkbox" checked={!!a.done} onChange={() => toggle(a.id)} style={{ width: 20, height: 20, flexShrink: 0 }} />
            <span style={{ fontSize: 14, fontWeight: a.done ? 400 : 700, color: a.done ? C.textMuted : C.text, textDecoration: a.done ? "line-through" : "none", overflowWrap: "anywhere" }}>
              {a.done ? "✅ " : "‼️ "}{a.text}{a.done ? " (chargé)" : ""}
            </span>
          </label>
          <button onClick={() => del(a.id)} aria-label="Supprimer l'alerte" style={{ padding: "4px 8px", borderRadius: 6, border: `1px solid ${C.border}`, background: "transparent", color: C.textMuted, cursor: "pointer", fontSize: 13 }}>✕</button>
        </div>
      ))}
      {open > 0 && (() => {
        const sel = Array.isArray(ev.matRem) ? ev.matRem : DEFAULT_MAT_REM;
        const flip = (k) => onUpdate({ matRem: sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k] });
        return (
          <div style={{ marginTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4 }}>🔔 Me rappeler (notification) tant que ce n'est pas chargé:</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {MAT_REM.map(([k, label]) => { const on = sel.includes(k); return (
                <button key={k} onClick={() => flip(k)} style={{ padding: "6px 10px", borderRadius: 14, border: `1px solid ${on ? "#dc2626" : C.border}`, background: on ? "#dc2626" : "transparent", color: on ? "#fff" : C.text, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>{label}</button>
              ); })}
            </div>
            {sel.length === 0 && <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Aucune notification: l'alerte reste seulement visible dans l'horaire.</div>}
            {sel.some((k) => k === "h1" || k === "h2") && !ev.time && <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>« 2 h / 1 h avant » demandent une heure de rendez-vous.</div>}
          </div>
        );
      })()}
      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        <input value={txt} onChange={(e) => setTxt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="Ex. valve 3/4 spéciale, coude 4 po fonte…" style={{ flex: 1, minWidth: 0, padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.inputBg || C.card, color: C.text, fontSize: 14, fontFamily: "inherit" }} />
        <button onClick={add} disabled={!txt.trim()} style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: "#dc2626", color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", opacity: txt.trim() ? 1 : 0.5 }}>‼️ Ajouter</button>
      </div>
    </div>
  );
}
