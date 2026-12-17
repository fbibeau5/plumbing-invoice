import React, { useEffect } from "react";
import { swipeProps } from "./swipe";

// Fenêtre (feuille du bas) qui s'ouvre quand on touche un jour de la grille de l'Agenda (mobile).
// Le contenu (cartes de rendez-vous) vient de App.js; ici: en-tête avec date, jour précédent/suivant, fermer, ajouter.
export default function DayModal({ C, day, count, onClose, onPrev, onNext, onAdd, children }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const k = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", k); };
  }, [onClose]);

  const swipe = swipeProps(onNext, onPrev); // glisser = jour suivant / précédent
  const d = new Date(day + "T12:00:00");
  const label = d.toLocaleDateString("fr-CA", { weekday: "long", day: "numeric", month: "long" });
  const nav = { width: 40, height: 40, borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg || C.card, color: C.text, fontSize: 20, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 150, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} {...swipe} style={{ width: "100%", maxWidth: 720, maxHeight: "90vh", display: "flex", flexDirection: "column", background: C.bg, borderRadius: "18px 18px 0 0", boxShadow: "0 -8px 30px rgba(0,0,0,0.35)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 12px 8px" }}>
          <button onClick={onPrev} aria-label="Jour précédent" style={nav}>‹</button>
          <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text, textTransform: "capitalize" }}>{label}</div>
            <div style={{ fontSize: 12, color: C.textMuted }}>{count === 0 ? "Aucun rendez-vous" : count === 1 ? "1 rendez-vous" : `${count} rendez-vous`}</div>
          </div>
          <button onClick={onNext} aria-label="Jour suivant" style={nav}>›</button>
          <button onClick={onClose} aria-label="Fermer" style={{ ...nav, background: C.accent, color: "#fff", border: "none" }}>✕</button>
        </div>
        <div style={{ padding: "0 12px 8px" }}>
          <button onClick={onAdd} style={{ width: "100%", padding: 11, background: C.accent, border: "none", borderRadius: 10, color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>+ Ajouter un rendez-vous</button>
        </div>
        <div style={{ flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: "4px 12px calc(env(safe-area-inset-bottom, 0px) + 16px)" }}>{children}</div>
      </div>
    </div>
  );
}
