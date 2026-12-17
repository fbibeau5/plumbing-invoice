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
// Entrées d'heures ajoutées à la main (ev.hoursLog = [{id, d: date, h: heures, w: qui}]): s'additionnent au reste
export const entriesHours = (ev) => (ev.hoursLog || []).reduce((s, x) => s + (parseFloat(x.h) || 0), 0);
export const hasHours = (ev) => (ev.timeLog || []).length > 0 || manualHours(ev) > 0 || entriesHours(ev) > 0;
export const workedMs = (ev, now = Date.now()) => (manualHours(ev) ? manualHours(ev) * 3600000 : loggedMs(ev, now)) + entriesHours(ev) * 3600000;
const fmtH = (n) => String(Math.round(n * 100) / 100).replace(".", ",");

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
  const entries = ev.hoursLog || [];
  const today = new Date().toLocaleDateString("en-CA");
  const [adding, setAdding] = useState(false);
  const [nd, setNd] = useState(today);
  const [nh, setNh] = useState("");
  const addEntry = () => {
    const n = parseFloat(nh.trim().replace(",", "."));
    if (!Number.isFinite(n) || n <= 0) return;
    onUpdate({ hoursLog: [...entries, { id: Date.now().toString(36), d: nd || today, h: Math.round(n * 100) / 100, w: getWho() }] });
    setNh(""); setAdding(false);
  };
  const delEntry = (id) => { if (window.confirm("Retirer cette entrée d'heures?")) onUpdate({ hoursLog: entries.filter((x) => x.id !== id) }); };
  const delLegacy = () => { if (window.confirm("Retirer ces heures saisies?")) onUpdate({ hoursManual: null }); };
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
          {hasHours(ev) && <b>⏱ {fmtDur(total)}</b>}
          {manual > 0 && log.length > 0 && <span style={{ color: C.textMuted }}> (pointé {fmtDur(loggedMs(ev))})</span>}
          {hasHours(ev) && planned > 0 && <span style={{ color: total > planned ? "#c0392b" : C.textMuted }}> (prévu {fmtDur(planned)})</span>}
          {!hasHours(ev) && <span style={{ color: C.textMuted }}>Pointer les heures</span>}
        </div>
        {log.length > 0 && <button onClick={undo} style={{ marginLeft: "auto", background: "none", border: "none", color: C.textMuted, fontSize: 11, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>annuler</button>}
      </div>
      {(entries.length > 0 || manual > 0) && (
        <div style={{ marginTop: 8, fontSize: 12, color: C.text }}>
          {manual > 0 && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0" }}>
              <span style={{ flex: 1 }}>✏️ Heures saisies{log.length ? " (remplacent le pointage)" : ""}</span><b>{fmtH(manual)} h</b>
              <button onClick={delLegacy} aria-label="Retirer" style={{ background: "none", border: "none", color: C.textMuted, fontSize: 14, cursor: "pointer" }}>✕</button>
            </div>
          )}
          {entries.map((x) => (
            <div key={x.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0", borderTop: `1px dashed ${C.border}` }}>
              <span style={{ flex: 1 }}>✏️ {x.d}{x.w ? ` · ${x.w}` : ""}</span><b>{fmtH(parseFloat(x.h) || 0)} h</b>
              <button onClick={() => delEntry(x.id)} aria-label="Retirer" style={{ background: "none", border: "none", color: C.textMuted, fontSize: 14, cursor: "pointer" }}>✕</button>
            </div>
          ))}
        </div>
      )}
      {adding ? (
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
          <input type="date" value={nd} onChange={(e) => setNd(e.target.value)} aria-label="Date" style={{ padding: "6px 8px", fontSize: 14, fontFamily: "inherit", background: C.card, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6 }} />
          <input value={nh} onChange={(e) => setNh(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addEntry(); }} inputMode="decimal" placeholder="ex. 7,5" aria-label="Heures" autoFocus style={{ width: 70, padding: "6px 8px", fontSize: 14, fontFamily: "inherit", background: C.card, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6 }} /> h
          <button onClick={addEntry} style={{ padding: "7px 12px", background: "#16a34a", border: "none", borderRadius: 8, color: "white", fontWeight: 700, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Ajouter</button>
          <button onClick={() => { setAdding(false); setNh(""); }} style={{ padding: "7px 10px", background: "none", border: `1px solid ${C.border}`, borderRadius: 8, color: C.textMuted, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>Annuler</button>
        </div>
      ) : (
        <button onClick={() => { setNd(today); setAdding(true); }} style={{ marginTop: 8, padding: "6px 10px", background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>➕ Ajouter des heures</button>
      )}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 8 }}>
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
