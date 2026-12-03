import React, { useMemo, useState } from "react";
import { eventLabel } from "./JobCosts";

// Bouton « Ajouter au rendez-vous » sur l'écran d'une liste de matériel: choisit le rendez-vous (recherche + les plus proches de aujourd'hui d'abord).
export default function LinkToEvent({ C, events, value, onPick }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const today = new Date().toLocaleDateString("en-CA");
  const dayNum = (d) => Math.floor(new Date((d || today) + "T12:00:00").getTime() / 86400000);
  const list = useMemo(() => {
    const t = dayNum(today);
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (events || [])
      .filter((e) => e.status !== "cancelled")
      .filter((e) => { const hay = [e.date, e.title, e.clientName, e.address].join(" ").toLowerCase(); return words.every((w) => hay.includes(w)); })
      .sort((a, b) => Math.abs(dayNum(a.date) - t) - Math.abs(dayNum(b.date) - t))
      .slice(0, 25);
  }, [events, q, today]); // eslint-disable-line
  const current = value && (events || []).find((e) => e.id === value);
  const btn = { padding: "12px 14px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" };

  return (
    <div style={{ width: "100%" }}>
      {current && !open ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 10, border: "1px solid #16a34a", background: "rgba(22,163,74,0.10)" }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: C.text }}>✅ Ajoutée au rendez-vous<div style={{ fontSize: 12, color: C.textMuted, overflowWrap: "anywhere" }}>{eventLabel(current)}</div></div>
          <button onClick={() => setOpen(true)} style={{ ...btn, padding: "8px 10px", fontSize: 12 }}>Changer</button>
          <button onClick={() => onPick("")} style={{ ...btn, padding: "8px 10px", fontSize: 12, color: C.textMuted }}>Retirer</button>
        </div>
      ) : !open ? (
        <button onClick={() => setOpen(true)} style={{ ...btn, width: "100%" }}>📅 Ajouter au rendez-vous</button>
      ) : (
        <div style={{ padding: 10, borderRadius: 10, border: `1px solid ${C.accent}`, background: C.card }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher: client, adresse, date…" style={{ flex: 1, minWidth: 0, boxSizing: "border-box", padding: "10px 12px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 16, fontFamily: "inherit" }} />
            <button onClick={() => { setOpen(false); setQ(""); }} style={{ ...btn, padding: "8px 12px" }}>✕</button>
          </div>
          {!list.length && <div style={{ fontSize: 12, color: C.textMuted }}>Aucun rendez-vous trouvé.</div>}
          {list.map((e) => (
            <button key={e.id} onClick={() => { onPick(e.id); setOpen(false); setQ(""); }} style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 10px", marginBottom: 4, borderRadius: 8, border: `1px solid ${C.border}`, background: e.id === value ? C.accent + "22" : C.inputBg, color: C.text, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>
              <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{eventLabel(e)}</div>
              {e.address && <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere" }}>📍 {e.address}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
