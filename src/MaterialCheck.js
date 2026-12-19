import React, { useEffect, useMemo, useState } from "react";
import { currentLists } from "./listVersions";
import { eventLabel } from "./JobCosts";
import { monthName } from "./financeCalc";

// Carte « 🔎 Matériel acheté vs chargé » (onglet Finances).
// Règle de Bibe: le matériel acheté en trop pour un chantier repart dans le stock du camion → on ne compare PAS chantier par chantier.
// 1) Chantiers terminés/facturés avec des reçus reliés mais AUCUNE liste de matériel reliée (oubli de charger probable).
// 2) Bilan du mois: acheté (reçus Matériaux, avant taxes) vs chargé au coûtant (listes sauvegardées ce mois-ci, main-d'œuvre exclue),
//    comparé à la variation de la valeur du stock entre les deux dernières copies datées.
const money = (n) => (Math.round(n || 0)).toLocaleString("fr-CA") + " $";
const receiptCost = (r) => r.subtotal || Math.max(0, (r.total || 0) - (r.tps || 0) - (r.tvq || 0));
const isLabor = (p) => !p || [1251, 1252, "1251", "1252"].includes(p.code) || /plombier seul|equipe de 2|équipe de 2|main.d.?(oe|œ)uvre/i.test(p.name || "");
const listCost = (h) => (h.items || []).reduce((s, i) => (isLabor(i.product) ? s : s + (Number(i.qty) || 0) * ((Number(i.product.cost) || 0) + (Number(i.product.ringCost) || 0))), 0);
const done = (ev) => ev.status === "completed" || ev.invoiced;

export default function MaterialCheck({ C, month }) {
  const [d, setD] = useState(null);
  const [open, setOpen] = useState("");
  useEffect(() => {
    let alive = true;
    const j = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([j("/api/receipts-data"), j("/api/history-data"), j("/api/schedule-data"), j("/api/catalog-data?stock=1&snapshots=1")])
      .then(([receipts, history, events, snaps]) => alive && setD({
        receipts: Array.isArray(receipts) ? receipts : [],
        history: currentLists(Array.isArray(history) ? history : []),
        events: Array.isArray(events) ? events : [],
        snaps: Array.isArray(snaps) ? snaps : [],
      }));
    return () => { alive = false; };
  }, []);

  const r = useMemo(() => {
    if (!d) return null;
    const ok = d.receipts.filter((x) => x.status !== "pending");
    const listed = new Set(d.history.map((h) => h.eventId).filter(Boolean));
    const byEv = {};
    ok.forEach((x) => { if (x.eventId) (byEv[x.eventId] = byEv[x.eventId] || []).push(x); });
    const noList = d.events
      .filter((ev) => ev.status !== "cancelled" && done(ev) && byEv[ev.id] && !listed.has(ev.id))
      .map((ev) => ({ ev, amt: byEv[ev.id].reduce((s, x) => s + receiptCost(x), 0), n: byEv[ev.id].length }))
      .sort((a, b) => (a.ev.date < b.ev.date ? 1 : -1));
    const inMonth = (s) => String(s || "").slice(0, 7) === month;
    const bought = ok.filter((x) => inMonth(x.date) && (x.category || "Matériaux") === "Matériaux").reduce((s, x) => s + receiptCost(x), 0);
    const lists = d.history.filter((h) => inMonth(h.savedAt || h.date));
    const charged = lists.reduce((s, h) => s + listCost(h), 0);
    const snaps = [...d.snaps].filter((s) => s.date && s.value != null).sort((a, b) => (a.date < b.date ? -1 : 1));
    const last2 = snaps.slice(-2);
    return { noList, bought, charged, nLists: lists.length, last2 };
  }, [d, month]);

  if (!r) return null;
  const card = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, marginBottom: 12 };
  const row = { display: "flex", justifyContent: "space-between", fontSize: 14, color: C.text, padding: "3px 0" };
  const gap = r.bought - r.charged;
  const [s1, s2] = r.last2.length === 2 ? r.last2 : [null, null];
  const stockDelta = s1 && s2 ? s2.value - s1.value : null;
  return (
    <div style={card}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 6 }}>🔎 Matériel acheté vs chargé ({monthName(month)})</div>
      <div style={row}><span>Acheté (reçus Matériaux, avant taxes)</span><b>{money(r.bought)}</b></div>
      <div style={row}><span>Chargé au coûtant ({r.nLists} liste{r.nLists > 1 ? "s" : ""}, sans main-d'œuvre)</span><b>{money(r.charged)}</b></div>
      <div style={{ ...row, borderTop: `1px solid ${C.border}`, marginTop: 4, paddingTop: 6 }}>
        <span>Écart (acheté − chargé)</span><b style={{ color: gap > 0 ? "#b45309" : "#16a34a" }}>{gap > 0 ? "+" : ""}{money(gap)}</b>
      </div>
      <div style={{ fontSize: 12, color: C.textMuted, marginTop: 4, lineHeight: 1.45 }}>
        {stockDelta != null
          ? <>Stock: {money(s1.value)} le {s1.date} → {money(s2.value)} le {s2.date} ({stockDelta >= 0 ? "+" : ""}{money(stockDelta)}). Un écart beaucoup plus grand que la hausse du stock = du matériel acheté qui n'a été ni chargé ni gardé.</>
          : <>Le surplus acheté va dans le stock du camion. Pour comparer l'écart avec la hausse du stock, enregistre une copie datée du stock (onglet Stock) au début et à la fin du mois.</>}
      </div>

      <div style={{ marginTop: 10 }}>
        <button onClick={() => setOpen(open ? "" : "nolist")} style={{ background: "none", border: "none", padding: 0, color: r.noList.length ? "#b45309" : C.textMuted, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          {r.noList.length ? `⚠️ ${r.noList.length} chantier${r.noList.length > 1 ? "s" : ""} terminé${r.noList.length > 1 ? "s" : ""} avec du matériel acheté mais aucune liste chargée ${open ? "▲" : "▼"}` : "✓ Aucun chantier terminé avec du matériel acheté sans liste"}
        </button>
        {open === "nolist" && r.noList.map(({ ev, amt, n }) => (
          <div key={ev.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: C.text, padding: "4px 0", borderTop: `1px solid ${C.border}` }}>
            <span>{eventLabel(ev)}{ev.invoiced ? " · 🧾 facturé" : ""}</span><span style={{ whiteSpace: "nowrap" }}>{money(amt)} ({n} reçu{n > 1 ? "s" : ""})</span>
          </div>
        ))}
        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Seuls les reçus reliés à un chantier comptent ici (menu « Chantier du calendrier » ou suggestion dans la fiche du reçu).</div>
      </div>
    </div>
  );
}
