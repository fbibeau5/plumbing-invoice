import React, { useState } from "react";
import { workedMs, fmtDur } from "./TimeClock";

// Liste « À facturer »: rendez-vous ajoutés à la main (case « À facturer » dans la fiche) + rendez-vous terminés (ou avec des heures) dont la case « Facture envoyée (Sage) » n'est pas cochée et non marqués « non facturable », des 90 derniers jours
const DAYS_BACK = 90;
export const toInvoice = (events, today) => {
  const from = new Date(new Date(today + "T12:00:00").getTime() - DAYS_BACK * 86400000).toLocaleDateString("en-CA");
  return (events || [])
    .filter((e) => e.status !== "cancelled" && !e.invoiced && !e.noInvoice && (e.toInvoice || (e.date >= from && e.date <= today && (e.status === "completed" || (e.timeLog || []).length > 0 || parseFloat(e.hoursManual) > 0))))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
};

export default function ToInvoice({ C, events, today, onUpdate, onOpen }) {
  const [open, setOpen] = useState(false);
  const list = toInvoice(events, today);
  if (!list.length) return null;
  return (
    <div style={{ background: C.card, border: `1px solid #d97706`, borderRadius: 10, padding: "8px 10px", marginBottom: 12 }}>
      <div onClick={() => setOpen(!open)} role="button" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer", fontWeight: 700, fontSize: 14, color: C.text }}>
        <span>🧾 À facturer ({list.length})</span><span style={{ color: C.textMuted, fontSize: 12 }}>{open ? "Masquer ▲" : "Voir ▼"}</span>
      </div>
      {open && (
        <div style={{ marginTop: 6 }}>
          {list.map((ev) => (
            <div key={ev.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderTop: `1px solid ${C.border}` }}>
              <div onClick={() => onOpen && onOpen(ev)} style={{ flex: 1, minWidth: 0, cursor: "pointer" }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ev.title}</div>
                <div style={{ fontSize: 11, color: C.textMuted }}>{ev.date}{ev.clientName ? ` · ${ev.clientName}` : ""}{workedMs(ev) > 0 ? ` · ⏱ ${fmtDur(workedMs(ev))}` : ""}</div>
                {ev.address && <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere" }}>📍 {ev.address}</div>}
                {ev.clientPhone && <div style={{ fontSize: 11, color: C.textMuted }}>📞 {ev.clientPhone}</div>}
                {ev.notes && <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere", fontStyle: "italic" }}>📝 {ev.notes.length > 120 ? ev.notes.slice(0, 120) + "…" : ev.notes}</div>}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <button onClick={() => onUpdate(ev.id, { invoiced: true, invoicedAt: today })} style={{ padding: "8px 10px", fontSize: 12, fontFamily: "inherit", fontWeight: 700, background: "#16a34a", color: "white", border: "none", borderRadius: 8, cursor: "pointer", whiteSpace: "nowrap" }}>✓ Facturé</button>
                <button onClick={() => onUpdate(ev.id, { noInvoice: true })} style={{ padding: "6px 10px", fontSize: 11, fontFamily: "inherit", background: C.inputBg, color: C.textMuted, border: `1px solid ${C.border}`, borderRadius: 8, cursor: "pointer", whiteSpace: "nowrap" }}>🚫 Non facturable</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
