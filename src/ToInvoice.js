import { shareListImage } from "./listImage";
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

// Matériel à charger (avant taxes) d'un rendez-vous = somme des listes de l'historique reliées à ce rendez-vous
export const materialOf = (ev, history) => (history || []).filter((h) => h.eventId === ev.id).reduce((s, h) => s + (h.subtotal || 0), 0);
const num = (n) => (Math.round(n * 100) / 100).toFixed(2).replace(".", ","); // 1071,06 (sans espace ni $: se colle dans un champ de Sage)

// Texte prêt à coller pour recopier dans Sage
export const sageText = (ev, history) => {
  const hrs = workedMs(ev) / 3600000, mat = materialOf(ev, history);
  return [
    [ev.clientName, ev.title].filter(Boolean).join(" — ") + (ev.address ? ` (${ev.address})` : ""),
    `Date: ${ev.date}`,
    hrs > 0 ? `Heures: ${num(hrs)} h` : "Heures: —",
    mat > 0 ? `Matériel à charger (avant taxes): ${num(mat)} $` : "Matériel à charger (avant taxes): —",
  ].join("\n");
};

const copyText = async (t) => {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { /* iPhone / contexte non sécurisé: repli ci-dessous */ }
  try {
    const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.focus(); ta.select();
    const ok = document.execCommand("copy"); document.body.removeChild(ta); return ok;
  } catch (e) { return false; }
};

export default function ToInvoice({ C, events, today, onUpdate, onOpen, history }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(null);
  const copy = async (ev) => { const ok = await copyText(sageText(ev, history)); setCopied(ok ? ev.id : "err"); setTimeout(() => setCopied(null), 2500); };
  const [shot, setShot] = useState(null); // {id, msg}
  const saveImage = async (ev) => {
    setShot({ id: ev.id, msg: "…" });
    let r; try { r = await shareListImage(ev, history); } catch (e) { r = "err"; }
    setShot({ id: ev.id, msg: r === "shared" ? "✓ Prête" : r === "downloaded" ? "✓ Téléchargée" : r === "empty" ? "Aucun item" : r === "cancel" ? null : "Erreur" });
    setTimeout(() => setShot(null), 2500);
  };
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
                {materialOf(ev, history) > 0 && <div style={{ fontSize: 11, color: C.textMuted }}>📦 Matériel à charger: {num(materialOf(ev, history))} $ avant taxes</div>}
                {ev.address && <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere" }}>📍 {ev.address}</div>}
                {ev.clientPhone && <div style={{ fontSize: 11, color: C.textMuted }}>📞 {ev.clientPhone}</div>}
                {ev.notes && <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere", fontStyle: "italic" }}>📝 {ev.notes.length > 120 ? ev.notes.slice(0, 120) + "…" : ev.notes}</div>}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <button onClick={() => copy(ev)} style={{ padding: "8px 10px", fontSize: 12, fontFamily: "inherit", fontWeight: 700, background: copied === ev.id ? "#16a34a" : C.accent, color: "white", border: "none", borderRadius: 8, cursor: "pointer", whiteSpace: "nowrap" }}>{copied === ev.id ? "✓ Copié" : copied === "err" ? "Copie impossible" : "📋 Copier pour Sage"}</button>
                {materialOf(ev, history) > 0 && <button onClick={() => saveImage(ev)} style={{ padding: "8px 10px", fontSize: 12, fontFamily: "inherit", fontWeight: 700, background: "#7c3aed", color: "white", border: "none", borderRadius: 8, cursor: "pointer", whiteSpace: "nowrap" }}>{shot && shot.id === ev.id && shot.msg ? shot.msg : "📸 Image du matériel"}</button>}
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
