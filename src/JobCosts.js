import React, { useEffect, useMemo, useState } from "react";
import { currentLists } from "./listVersions";
import { workedMs, fmtDur } from "./TimeClock";
import { shareListImage } from "./listImage";

// Suivi par chantier (chantier = un rendez-vous du calendrier).
// Reçus: receipt.eventId — Factures sauvegardées (historique): entry.eventId.

const money = (n) => new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" }).format(n || 0);
const receiptCost = (r) => r.subtotal || Math.max(0, (r.total || 0) - (r.tps || 0) - (r.tvq || 0));

export const eventLabel = (ev) =>
  `${ev.date || ""}${ev.endDate && ev.endDate !== ev.date ? "→" + ev.endDate.slice(5) : ""} · ${[ev.clientName, ev.title].filter(Boolean).join(" – ") || "Sans titre"}`;

// Liste déroulante des rendez-vous (les plus récents d'abord)
// Les ~600 rendez-vous ne sont mis dans le menu qu'au premier toucher: l'Historique en affiche un par liste
// (470 menus × 600 choix = 11 s de gel à l'ouverture de l'onglet).
export function EventSelect({ C, events, value, onChange, style }) {
  const [open, setOpen] = useState(false);
  const list = useMemo(() => (open ? [...(events || [])].sort((a, b) => (b.date || "").localeCompare(a.date || "")) : []), [open, events]);
  const cur = !open && value ? (events || []).find((ev) => ev.id === value) : null;
  const wake = () => { if (!open) setOpen(true); };
  return (
    <select value={value || ""} onChange={(e) => onChange(e.target.value)} onTouchStart={wake} onMouseDown={wake} onFocus={wake} style={style}>
      <option value="">— Aucun chantier —</option>
      {open ? list.map((ev) => (
        <option key={ev.id} value={ev.id}>{eventLabel(ev)}</option>
      )) : value ? <option value={value}>{cur ? eventLabel(cur) : "Chantier relié"}</option> : null}
    </select>
  );
}

// Rendez-vous probables pour un achat fait à une date: ceux qui couvrent cette date (non annulés),
// en premier ceux où quelqu'un a pointé « Arrivé » ce jour-là. 3 max.
export const suggestEventsFor = (events, date) => {
  if (!date) return [];
  const onDay = (ev) => (ev.timeLog || []).some((x) => x.s && new Date(x.s).toLocaleDateString("en-CA") === date);
  return (events || [])
    .filter((ev) => ev && ev.status !== "cancelled" && ev.date && ev.date <= date && (ev.endDate || ev.date) >= date)
    .sort((a, b) => (onDay(b) ? 1 : 0) - (onDay(a) ? 1 : 0) || String(a.time || "").localeCompare(String(b.time || "")))
    .slice(0, 3)
    .map((ev) => ({ ev, here: onDay(ev) }));
};

// Données partagées (une seule lecture par session d'écran, rafraîchie à la demande)
let cache = null;
let inflight = null;
const loadAll = (force) => {
  if (cache && !force) return Promise.resolve(cache);
  if (inflight && !force) return inflight;
  inflight = Promise.all([
    fetch("/api/receipts-data").then((r) => r.json()).catch(() => []),
    fetch("/api/history-data").then((r) => r.json()).catch(() => []),
  ]).then(([receipts, history]) => {
    cache = { receipts: Array.isArray(receipts) ? receipts : [], history: Array.isArray(history) ? history : [] };
    inflight = null;
    return cache;
  });
  return inflight;
};
export const refreshJobCosts = () => { cache = null; };

// Résumé d'un chantier, affiché sous le pointage des heures
// « 📸 Image » d'UNE liste (même image que dans À facturer), pour la joindre à la facture Sage.
// Partage iPhone (Enregistrer dans Fichiers / Photos / Copier) ou téléchargement sur l'ordinateur.
function ImgBtn({ ev, h }) {
  const [msg, setMsg] = useState(null);
  const go = async () => {
    setMsg("…");
    let r; try { r = await shareListImage(ev, [{ ...h, eventId: ev.id }]); } catch (e) { r = "err"; }
    setMsg(r === "shared" ? "✓" : r === "downloaded" ? "✓ Téléchargée" : r === "empty" ? "Aucun item" : r === "cancel" ? null : "Erreur");
    setTimeout(() => setMsg(null), 2500);
  };
  return <button onClick={go} title="Image de la liste (pour la facture Sage)" style={{ padding: "8px 10px", borderRadius: 8, border: "none", background: "#7c3aed", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>{msg || "📸 Image"}</button>;
}

export default function JobCosts({ ev, C, onOpenList, onDeleteList, history }) {
  const [data, setData] = useState(cache);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    loadAll(false).then((d) => alive && setData(d));
    return () => { alive = false; };
  }, []);

  if (!data) return null;
  const rcs = data.receipts.filter((r) => r.eventId === ev.id && r.status !== "pending");
  const invs = currentLists(Array.isArray(history) ? history : data.history).filter((h) => h.eventId === ev.id); // history = copie locale de l'app (toujours à jour, même juste après une sauvegarde)
  const mat = rcs.reduce((s, r) => s + receiptCost(r), 0);
  const billed = invs.reduce((s, h) => s + (h.subtotal || 0), 0);
  const hours = workedMs(ev);
  if (!rcs.length && !invs.length && !hours) return null;

  const cell = { flex: 1, minWidth: 90 };
  const lab = { fontSize: 10, color: C.textMuted };
  const val = { fontSize: 14, fontWeight: 700, color: C.text };
  return (
    <div style={{ marginTop: 8, padding: "8px 10px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8 }} onClick={(e) => e.stopPropagation()}>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, marginBottom: 4 }}>📊 Chantier</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <div style={cell}><div style={lab}>Heures</div><div style={val}>{hours ? fmtDur(hours) : "—"}</div></div>
        <div style={cell}><div style={lab}>Matériel ({rcs.length} reçu{rcs.length > 1 ? "s" : ""})</div><div style={val}>{rcs.length ? money(mat) : "—"}</div></div>
        <div style={cell}><div style={lab}>Matériel à charger ({invs.length} liste{invs.length > 1 ? "s" : ""}, avant taxes)</div><div style={val}>{invs.length ? money(billed) : "—"}</div></div>
      </div>
      {invs.length > 0 && onOpenList && [...invs].sort((a, b) => String(b.savedAt || "").localeCompare(String(a.savedAt || ""))).map((h) => (
        <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6, padding: "6px 0", borderTop: `1px solid ${C.border}` }}>
          <div style={{ flex: "1 1 100%", minWidth: 0, fontSize: 12, color: C.text }}>
            📋 Liste du {String(h.savedAt || "").slice(0, 10)}{h.ver > 1 && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: "#7c3aed" }}>V{h.ver}</span>}
            <div style={{ fontSize: 11, color: C.textMuted }}>{(h.items || []).length} item{(h.items || []).length > 1 ? "s" : ""} · {money(h.subtotal)} avant taxes</div>
          </div>
          <button onClick={() => onOpenList(h)} style={{ padding: "8px 10px", borderRadius: 8, border: "none", background: C.accent, color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>↩ Ouvrir / modifier</button>
          <ImgBtn ev={ev} h={h} />
          {onDeleteList && <button onClick={() => onDeleteList(h)} aria-label="Supprimer la liste" title="Supprimer la liste" style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #f5c6c6", background: "#fdecea", color: "#c0392b", fontSize: 13, cursor: "pointer" }}>🗑️</button>}
        </div>
      ))}
      {invs.length > 0 && rcs.length > 0 && (
        <div style={{ fontSize: 12, marginTop: 6, color: billed - mat >= 0 ? "#16a34a" : "#c0392b", fontWeight: 700 }}>
          À charger − matériel acheté : {money(billed - mat)}
        </div>
      )}
      {rcs.length > 0 && (
        <>
          <button onClick={() => setOpen((o) => !o)} style={{ marginTop: 4, background: "none", border: "none", padding: 0, color: C.accent, fontSize: 11, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>
            {open ? "Masquer les reçus" : "Voir les reçus"}
          </button>
          {open && rcs.map((r) => (
            <div key={r.id} style={{ fontSize: 11, color: C.textMuted, display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span>{r.date} · {r.supplier}</span><span>{money(receiptCost(r))}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
