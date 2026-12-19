import React, { useCallback, useEffect, useState } from "react";

// Journal des modifications de l'horaire (qui, quoi, quand, ancienne → nouvelle valeur)
const ICON = { add: "➕", update: "✏️", delete: "🗑️" };

const ago = (iso) => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "à l'instant";
  if (mins < 60) return `il y a ${mins} min`;
  const day = d.toLocaleDateString("en-CA"), today = new Date().toLocaleDateString("en-CA");
  const hm = d.toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" });
  if (day === today) return `aujourd'hui ${hm}`;
  return d.toLocaleDateString("fr-CA", { day: "numeric", month: "short" }) + " " + hm;
};

export default function ScheduleLog({ C, onOpenEvent, events }) {
  const [log, setLog] = useState(null); // null = chargement, false = erreur
  const load = useCallback(() => {
    fetch("/api/schedule-data?log=1").then((r) => (r.ok ? r.json() : false)).then((j) => setLog(Array.isArray(j) ? j : false)).catch(() => setLog(false));
  }, []);
  useEffect(() => { load(); const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 300000); return () => clearInterval(t); }, [load]);

  if (log === null) return <div style={{ textAlign: "center", color: C.textMuted, fontSize: 13, padding: "20px 0" }}>Chargement…</div>;
  if (log === false) return <div style={{ textAlign: "center", color: "#c0392b", fontSize: 13, padding: "20px 0" }}>Impossible de charger le journal. <button onClick={load} style={{ background: "none", border: "none", color: C.accent, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>Réessayer</button></div>;
  if (!log.length) return <div style={{ textAlign: "center", color: C.textMuted, fontSize: 14, padding: "20px 0" }}>Aucune modification enregistrée pour l'instant.<div style={{ fontSize: 12, marginTop: 6 }}>Les ajouts, déplacements, changements d'adresse ou de statut et suppressions apparaîtront ici.</div></div>;
  return (
    <div style={{ width: "100%", boxSizing: "border-box" }}>
      {log.map((l) => {
        const ev = (events || []).find((e) => e.id === l.evId);
        return (
          <div key={l.id} onClick={() => ev && onOpenEvent && onOpenEvent(ev)} style={{ background: C.card, border: `1px solid ${C.border}`, borderLeft: `4px solid ${l.overlaps && l.overlaps.length ? "#d97706" : C.accent}`, borderRadius: 8, padding: "8px 10px", marginBottom: 6, cursor: ev ? "pointer" : "default", boxSizing: "border-box" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: C.text, overflowWrap: "anywhere", minWidth: 0 }}>{ICON[l.type] || "•"} {l.summary}</div>
              <div style={{ fontSize: 11, color: C.textMuted, whiteSpace: "nowrap" }}>{ago(l.at)}</div>
            </div>
            {l.detail && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{l.detail}</div>}
          </div>
        );
      })}
    </div>
  );
}
