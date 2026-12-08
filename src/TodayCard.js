import React, { useEffect, useState } from "react";
import { alertMark, openAlerts } from "./MatAlerts";

// Carte « Aujourd'hui » (haut de l'Agenda): rendez-vous du jour + articles à recommander (stock sous le minimum)
export default function TodayCard({ C, events, today, onOpen, onGoStock }) {
  const [low, setLow] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch("/api/catalog-data?stock=1").then((r) => (r.ok ? r.json() : [])).then((items) => {
      if (alive && Array.isArray(items)) setLow(items.filter((it) => Number(it.min) > 0 && (Number(it.qty) || 0) < Number(it.min)).length);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const list = (events || [])
    .filter((e) => e.status !== "cancelled" && e.date && e.date <= today && (e.endDate || e.date) >= today)
    .sort((a, b) => String(a.time || "99:99").localeCompare(String(b.time || "99:99")));
  if (!list.length && !low) return null;
  return (
    <div style={{ background: C.card, border: `1px solid ${C.accent}`, borderRadius: 10, padding: "8px 10px", marginBottom: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 14, color: C.text, marginBottom: 4 }}>☀️ Aujourd'hui{list.length ? ` (${list.length})` : ""}</div>
      {!list.length && <div style={{ fontSize: 12, color: C.textMuted }}>Aucun rendez-vous aujourd'hui.</div>}
      {list.map((ev) => (
        <div key={ev.id} onClick={() => onOpen && onOpen(ev)} role="button" style={{ display: "flex", gap: 8, padding: "6px 0", borderTop: `1px solid ${C.border}`, cursor: "pointer", opacity: ev.status === "completed" ? 0.6 : 1 }}>
          <div style={{ width: 46, fontSize: 12, fontWeight: 700, color: C.accent, flexShrink: 0 }}>{ev.allDay || !ev.time ? "Jour" : ev.time}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: C.text, overflowWrap: "anywhere" }}>{ev.status === "completed" ? "✅ " : ""}{alertMark(ev)}{ev.title}</div>
            {openAlerts(ev).map((a) => (<div key={a.id} style={{ fontSize: 12, fontWeight: 700, color: "#dc2626", overflowWrap: "anywhere" }}>‼️ {a.text}</div>))}
            {ev.address && <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere" }}>📍 {ev.address}</div>}
          </div>
        </div>
      ))}
      {low > 0 && (
        <button onClick={onGoStock} style={{ marginTop: 6, width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #c0392b", background: "transparent", color: "#c0392b", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
          🛒 {low} article{low > 1 ? "s" : ""} à recommander (stock sous le minimum)
        </button>
      )}
    </div>
  );
}
