import React, { useEffect, useState } from "react";
import { eventDays } from "./multiDay";
import { getWho } from "./Identity";

// Pointage d'un rendez-vous: ev.timeLog = [{ s: ISO début, e: ISO fin | null }]
const hm = (iso) => new Date(iso).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" });
export const fmtDur = (ms) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
// Heures saisies à la main (ev.hoursManual, en heures): si présentes, elles remplacent le pointage Arrivé/Parti
export const manualHours = (ev) => (parseFloat(ev.hoursManual) > 0 ? parseFloat(ev.hoursManual) : 0);
export const loggedMs = (ev, now = Date.now()) =>
  (ev.timeLog || []).reduce((s, x) => s + ((x.e ? new Date(x.e).getTime() : now) - new Date(x.s).getTime()), 0);
export const workedMs = (ev, now = Date.now()) => (manualHours(ev) ? manualHours(ev) * 3600000 : loggedMs(ev, now));

export default function TimeClock({ ev, C, onUpdate, onLeave }) {
  const log = ev.timeLog || [];
  const running = log.length > 0 && !log[log.length - 1].e;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 30000); // met à jour le temps écoulé
    return () => clearInterval(t);
  }, [running]);

  const start = () => onUpdate({ timeLog: [...log, { s: new Date().toISOString(), e: null, w: getWho() }] }); // w = qui a pointé (pour le rappel de départ)
  const stop = () => {
    onUpdate({ timeLog: log.map((x, i) => (i === log.length - 1 ? { ...x, e: new Date().toISOString() } : x)) });
    if (onLeave) onLeave(ev); // ex.: rediriger vers les notes pour faire la liste de matériel
  };
  const undo = () => {
    if (!window.confirm("Annuler le dernier pointage?")) return;
    onUpdate({ timeLog: log.slice(0, -1) });
  };
  const total = workedMs(ev);
  const manual = manualHours(ev);
  const [hv, setHv] = useState(ev.hoursManual ? String(ev.hoursManual).replace(".", ",") : "");
  useEffect(() => { setHv(ev.hoursManual ? String(ev.hoursManual).replace(".", ",") : ""); }, [ev.hoursManual]);
  const saveHours = () => {
    const t = hv.trim().replace(",", ".");
    if (t === "") { if (ev.hoursManual) onUpdate({ hoursManual: null }); return; }
    const n = parseFloat(t);
    if (!Number.isFinite(n) || n < 0) { setHv(ev.hoursManual ? String(ev.hoursManual).replace(".", ",") : ""); return; }
    if (n !== (parseFloat(ev.hoursManual) || 0)) onUpdate({ hoursManual: n > 0 ? Math.round(n * 100) / 100 : null });
  };
  const toggleNoInvoice = () => onUpdate({ noInvoice: !ev.noInvoice });
  const toggleToInvoice = () => onUpdate(ev.toInvoice ? { toInvoice: false } : { toInvoice: true, noInvoice: false });
  const toggleInvoiced = () => onUpdate(ev.invoiced ? { invoiced: false, invoicedAt: null } : { invoiced: true, invoicedAt: new Date().toLocaleDateString("en-CA") });
  const planned = parseFloat(ev.duration) > 0 ? parseFloat(ev.duration) * 3600000 * Math.max(1, eventDays(ev).length) : 0; // durée prévue × nombre de jours

  return (
    <div style={{ marginTop: 8, padding: "8px 10px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8 }} onClick={(e) => e.stopPropagation()}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {running ? (
          <button onClick={stop} style={{ padding: "8px 14px", background: "#c0392b", border: "none", borderRadius: 8, color: "white", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>⏹ Parti</button>
        ) : (
          <button onClick={start} style={{ padding: "8px 14px", background: "#16a34a", border: "none", borderRadius: 8, color: "white", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>▶ {log.length ? "Reprendre" : "Arrivé"}</button>
        )}
        <div style={{ fontSize: 13, color: C.text, minWidth: 0 }}>
          {running && <span style={{ color: "#16a34a", fontWeight: 700 }}>● En cours depuis {hm(log[log.length - 1].s)} · </span>}
          {(log.length > 0 || manual > 0) && <b>⏱ {fmtDur(total)}</b>}
          {manual > 0 && log.length > 0 && <span style={{ color: C.textMuted }}> (pointé {fmtDur(loggedMs(ev))})</span>}
          {(log.length > 0 || manual > 0) && planned > 0 && <span style={{ color: total > planned ? "#c0392b" : C.textMuted }}> (prévu {fmtDur(planned)})</span>}
          {!log.length && !manual && <span style={{ color: C.textMuted }}>Pointer les heures</span>}
        </div>
        {log.length > 0 && <button onClick={undo} style={{ marginLeft: "auto", background: "none", border: "none", color: C.textMuted, fontSize: 11, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>annuler</button>}
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
        <label style={{ fontSize: 12, color: C.text, display: "flex", alignItems: "center", gap: 6 }}>
          ✏️ Heures travaillées
          <input value={hv} onChange={(e) => setHv(e.target.value)} onBlur={saveHours} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} inputMode="decimal" placeholder="ex. 7,5" aria-label="Heures travaillées" style={{ width: 64, padding: "6px 8px", fontSize: 14, fontFamily: "inherit", background: C.card, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6 }} /> h
        </label>
        {!ev.invoiced && (
          <label style={{ fontSize: 12, color: ev.toInvoice ? "#d97706" : C.text, fontWeight: ev.toInvoice ? 700 : 400, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={!!ev.toInvoice} onChange={toggleToInvoice} style={{ width: 20, height: 20 }} />
            📋 À facturer (ajouter à la liste)
          </label>
        )}
        <label style={{ fontSize: 12, color: ev.invoiced ? "#16a34a" : C.text, fontWeight: ev.invoiced ? 700 : 400, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={!!ev.invoiced} onChange={toggleInvoiced} style={{ width: 20, height: 20 }} />
          🧾 Facture envoyée (Sage){ev.invoiced && ev.invoicedAt ? ` · ${ev.invoicedAt}` : ""}
        </label>
        <label style={{ fontSize: 12, color: C.textMuted, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={!!ev.noInvoice} onChange={toggleNoInvoice} style={{ width: 20, height: 20 }} />
          🚫 Non facturable
        </label>
      </div>
      {log.length > 1 || (log.length === 1 && log[0].e) ? (
        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>
          {log.map((x, i) => <span key={i}>{i ? " · " : ""}{hm(x.s)}→{x.e ? hm(x.e) : "…"}</span>)}
        </div>
      ) : null}
    </div>
  );
}
