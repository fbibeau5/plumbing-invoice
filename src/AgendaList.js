import { alertMark } from "./MatAlerts";
import { evColor, typeOf } from "./evTypes";
import { eventDays, dayLabel } from "./multiDay";
import React from "react";
import { workedMs, fmtDur } from "./TimeClock";

const EV_COLORS = { scheduled: "#1a6bb5", completed: "#16a34a", cancelled: "#c0392b", pending: "#d97706" };
const EV_LABELS = { scheduled: "Planifié", completed: "Complété", cancelled: "Annulé", pending: "En attente" };
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const wrap = { overflowWrap: "anywhere", wordBreak: "break-word", minWidth: 0 };

// Liste des rendez-vous du mois affiché, regroupés par jour (jours sans rendez-vous omis)
export default function AgendaList({ C, events, year, month, today, onOpen }) {
  const prefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const byDay = {};
  (events || []).forEach((e) => { eventDays(e).forEach((d) => { if (d.startsWith(prefix)) (byDay[d] = byDay[d] || []).push(e); }); });
  const days = Object.keys(byDay).sort();
  if (!days.length) return <div style={{ textAlign: "center", color: C.textMuted, fontSize: 14, padding: "20px 0" }}>Aucun rendez-vous ce mois-ci</div>;
  return (
    <div style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }}>
      {days.map((ds) => {
        const [y, m, d] = ds.split("-").map(Number);
        const dow = DAYS[new Date(y, m - 1, d).getDay()];
        const list = [...byDay[ds]].sort((a, b) => (a.time || "").localeCompare(b.time || ""));
        const isToday = ds === today;
        return (
          <div key={ds} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: isToday ? C.accent : C.text, margin: "6px 2px", textTransform: "capitalize" }}>
              {dow} {d} {MONTHS[m - 1]}{isToday ? " · aujourd'hui" : ""} <span style={{ color: C.textMuted, fontWeight: 400 }}>({list.length})</span>
            </div>
            {list.map((ev) => (
              <div key={ev.id} onClick={() => onOpen && onOpen(ev)} style={{ background: C.card, border: `1px solid ${C.border}`, borderLeft: `4px solid ${evColor(ev, EV_COLORS, C.accent)}`, borderRadius: 8, padding: "8px 10px", marginBottom: 6, cursor: "pointer", boxSizing: "border-box", maxWidth: "100%" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: C.text, ...wrap }}>{alertMark(ev)}{ev.title}</div>
                  <div style={{ fontSize: 12, color: C.textMuted, whiteSpace: "nowrap" }}>{ev.time ? ev.time : "Toute la journée"}{ev.time && ev.duration ? ` (${ev.duration}h)` : ""}</div>
                </div>
                {ev.address && <div style={{ fontSize: 12, color: C.textMuted, ...wrap }}>📍 {ev.address}</div>}
                {dayLabel(ev, ds) && <div style={{ fontSize: 12, color: C.accent, fontWeight: 700 }}>📆 {dayLabel(ev, ds)} · {ev.date} → {ev.endDate}</div>}
                {ev.notes && <div style={{ fontSize: 12, color: C.textMuted, fontStyle: "italic", marginTop: 2, ...wrap }}>{ev.notes.length > 160 ? ev.notes.slice(0, 160) + "…" : ev.notes}</div>}
                <div style={{ fontSize: 10, color: EV_COLORS[ev.status] || C.accent, marginTop: 2 }}>{typeOf(ev) ? typeOf(ev).label + "  ·  " : ""}{EV_LABELS[ev.status] || ev.status}{(ev.timeLog && ev.timeLog.length) || ev.hoursManual ? `  ·  ⏱ ${fmtDur(workedMs(ev))}` : ""}{ev.invoiced ? "  ·  🧾 Facturé" : ev.noInvoice ? "  ·  🚫 Non facturable" : ""}</div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
