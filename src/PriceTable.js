import { useMemo, useState } from "react";
import { openProductSheet, openSupplierSheet } from "./sheetBus";

// Tableau comparatif des prix fournisseurs, côte à côte (demande de Bibe, déc. 2026: pour montrer à un fournisseur
// sur quels produits il est plus cher que les autres). Une ligne = un produit du catalogue Révolution (it.sc) acheté
// chez au moins 2 fournisseurs; une colonne = un fournisseur; case = dernier prix payé (12 mois max).
// Aucune donnée dans le dépôt: tout vient des items fournisseurs chargés dans l'app.
const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const SUSPECT = 4; // écart de 4× ou plus: probablement une autre unité (boîte vs pièce)

export function buildPriceTable(allItems, catalog = {}, now = Date.now()) {
  const limit = new Date(now - 365 * 86400000).toISOString().slice(0, 10);
  const groups = new Map();
  for (const it of allItems || []) {
    if (!it.sc || !(it.p > 0) || !it.dt || it.dt < limit) continue;
    const code = String(it.sc);
    const g = groups.get(code) || {};
    if (!g[it._sl] || it.dt > g[it._sl].dt) g[it._sl] = it; // le plus récent par fournisseur
    groups.set(code, g);
  }
  const rows = [];
  for (const [code, g] of groups) {
    const sl = Object.keys(g);
    if (sl.length < 2) continue;
    const p = catalog[code];
    const prices = sl.map((s) => g[s].p);
    const min = Math.min(...prices), max = Math.max(...prices);
    rows.push({
      code, cells: g, min, max,
      name: p ? p.name + (p.dim && p.dim !== "n/a" ? " " + p.dim : "") : g[sl[0]].s || g[sl[0]].d,
      cat: p ? p.category : g[sl[0]].sg || "",
      suspect: max >= min * SUSPECT,
    });
  }
  return rows;
}

export default function PriceTable({ C, q = "", allItems, suppliers, catalog }) {
  const [focus, setFocus] = useState(""); // fournisseur rencontré
  const [onlyHigher, setOnlyHigher] = useState(true);
  const [cat, setCat] = useState("");
  const rows = useMemo(() => buildPriceTable(allItems, catalog), [allItems, catalog]);
  const sname = (s) => (suppliers[s] || {}).name || s;
  const cols = useMemo(() => {
    const n = {};
    rows.forEach((r) => Object.keys(r.cells).forEach((s) => { n[s] = (n[s] || 0) + 1; }));
    const list = Object.keys(n).sort((a, b) => n[b] - n[a]);
    return focus ? [focus, ...list.filter((s) => s !== focus)] : list;
  }, [rows, focus]);
  const cats = useMemo(() => [...new Set(rows.map((r) => r.cat).filter(Boolean))].sort(), [rows]);

  // écart du fournisseur rencontré vs le meilleur prix des AUTRES fournisseurs
  const diffOf = (r) => {
    const mine = r.cells[focus];
    if (!mine) return null;
    const others = Object.keys(r.cells).filter((s) => s !== focus).map((s) => r.cells[s].p);
    const best = Math.min(...others);
    return { pct: (mine.p - best) / best, best };
  };

  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    let list = rows.filter((r) => (!cat || r.cat === cat) && words.every((w) => norm(r.name + " " + r.code + " " + r.cat).includes(w)));
    if (focus) {
      list = list.filter((r) => r.cells[focus]);
      if (onlyHigher) list = list.filter((r) => { const d = diffOf(r); return d && d.pct > 0.005; });
      return list.sort((a, b) => (a.suspect - b.suspect) || diffOf(b).pct - diffOf(a).pct);
    }
    return list.sort((a, b) => (a.suspect - b.suspect) || (b.max - b.min) / b.min - (a.max - a.min) / a.min);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, cat, focus, onlyHigher]);

  const summary = useMemo(() => {
    if (!focus) return null;
    let higher = 0, lower = 0, same = 0, sum = 0, n = 0;
    rows.forEach((r) => {
      if (r.suspect) return;
      const d = diffOf(r);
      if (!d) return;
      n++;
      if (d.pct > 0.005) { higher++; sum += d.pct; } else if (d.pct < -0.005) lower++; else same++;
    });
    return { n, higher, lower, same, avg: higher ? sum / higher : 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, focus]);

  const exportCsv = () => {
    const esc = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
    const num = (v) => (v == null ? "" : String(v.toFixed(2)).replace(".", ","));
    const head = ["Produit", "Catégorie", ...cols.map(sname), ...(focus ? ["Écart " + sname(focus) + " vs meilleur autre (%)"] : [])];
    const lines = shown.map((r) => {
      const d = focus ? diffOf(r) : null;
      return [esc(r.name), esc(r.cat), ...cols.map((s) => (r.cells[s] ? num(r.cells[s].p) : "")), ...(focus ? [d ? num(d.pct * 100) : ""] : [])].join(";");
    });
    const blob = new Blob(["\ufeff" + [head.map(esc).join(";"), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Comparatif_prix" + (focus ? "_" + sname(focus).replace(/[^\w]+/g, "_") : "") + "_" + new Date().toLocaleDateString("en-CA") + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
  };

  if (!allItems) return <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement de tous les fournisseurs…</div>;

  const chip = (on) => ({ padding: "6px 10px", borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0, border: `1px solid ${on ? C.accent : C.border}`, background: on ? C.accent : "transparent", color: on ? "#fff" : C.text });
  const th = { position: "sticky", top: 0, background: C.card, zIndex: 2, padding: "8px 6px", fontSize: 11, fontWeight: 700, color: C.textMuted, borderBottom: `2px solid ${C.border}`, textAlign: "right", whiteSpace: "nowrap" };
  const first = { position: "sticky", left: 0, background: C.card, zIndex: 1, minWidth: 140, maxWidth: 170, padding: "7px 8px", borderBottom: `1px solid ${C.border}`, textAlign: "left" };

  return (
    <div>
      <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>
        Dernier prix payé chez chaque fournisseur (12 derniers mois), pour les produits de ton catalogue achetés chez au moins 2 fournisseurs. <span style={{ color: "#16a34a", fontWeight: 700 }}>Vert</span> = moins cher, <span style={{ color: "#dc2626", fontWeight: 700 }}>rouge</span> = plus cher.
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 4 }}>Fournisseur à rencontrer</div>
      <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 4 }}>
        <button onClick={() => setFocus("")} style={chip(!focus)}>Tous</button>
        {cols.slice().sort((a, b) => sname(a).localeCompare(sname(b), "fr")).map((s) => <button key={s} onClick={() => setFocus(s)} style={chip(focus === s)}>{sname(s)}</button>)}
      </div>
      {focus && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: C.text, margin: "4px 0 8px" }}>
          <input type="checkbox" checked={onlyHigher} onChange={(e) => setOnlyHigher(e.target.checked)} /> Seulement les produits où {sname(focus)} est plus cher
        </label>
      )}
      {summary && (
        <div style={{ background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", fontSize: 13, color: C.text, marginBottom: 8 }}>
          Sur <b>{summary.n}</b> produits comparables, <b>{sname(focus)}</b> est plus cher sur <b style={{ color: "#dc2626" }}>{summary.higher}</b>
          {summary.higher ? <> (en moyenne <b>+{(summary.avg * 100).toFixed(0)} %</b> vs le meilleur autre prix)</> : null}, moins cher sur <b style={{ color: "#16a34a" }}>{summary.lower}</b>{summary.same ? <>, égal sur {summary.same}</> : null}.
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
        <button onClick={exportCsv} style={{ padding: "8px 12px", borderRadius: 8, border: `1px solid ${C.accent}`, background: "transparent", color: C.accent, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>⬇️ Exporter (Excel)</button>
      </div>
      {cats.length > 1 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 6 }}>
          <button onClick={() => setCat("")} style={chip(!cat)}>Toutes catégories</button>
          {cats.map((c) => <button key={c} onClick={() => setCat(c)} style={chip(cat === c)}>{c}</button>)}
        </div>
      )}
      <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 6 }}>{shown.length} produit(s){focus ? " · trié du plus grand écart au plus petit" : " · trié par écart entre fournisseurs"}</div>
      {!shown.length ? <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucun produit à comparer.</div> : (
        <div style={{ overflow: "auto", maxHeight: "70vh", border: `1px solid ${C.border}`, borderRadius: 10, background: C.card }}>
          <table style={{ borderCollapse: "separate", borderSpacing: 0, width: "100%", fontSize: 13, color: C.text }}>
            <thead>
              <tr>
                <th style={{ ...th, ...first, zIndex: 3, top: 0, textAlign: "left", borderBottom: `2px solid ${C.border}` }}>Produit</th>
                {cols.map((s) => <th key={s} style={{ ...th, color: s === focus ? C.accent : C.textMuted }}>{sname(s)}</th>)}
                {focus && <th style={th}>Écart</th>}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const d = focus ? diffOf(r) : null;
                return (
                  <tr key={r.code}>
                    <td style={first}>
                      <div onClick={() => openProductSheet(r.code)} style={{ fontWeight: 600, cursor: "pointer", textDecoration: "underline dotted", lineHeight: 1.25 }}>{r.name}</div>
                      <div style={{ fontSize: 10, color: C.textMuted }}>{r.cat}{r.suspect ? " · ⚠️ unité à vérifier" : ""}</div>
                    </td>
                    {cols.map((s) => {
                      const it = r.cells[s];
                      if (!it) return <td key={s} style={{ padding: "7px 6px", borderBottom: `1px solid ${C.border}`, textAlign: "right", color: C.textMuted }}>—</td>;
                      const lo = it.p === r.min, hi = it.p === r.max && r.max > r.min;
                      return (
                        <td key={s} onClick={() => openSupplierSheet(s, it, sname(s))} title={it.d + " · " + it.dt} style={{ padding: "7px 6px", borderBottom: `1px solid ${C.border}`, textAlign: "right", whiteSpace: "nowrap", cursor: "pointer", fontWeight: lo || hi ? 700 : 400, color: lo ? "#16a34a" : hi ? "#dc2626" : C.text, background: s === focus ? "rgba(26,107,181,0.07)" : "transparent" }}>
                          {money(it.p)}
                          <div style={{ fontSize: 9, color: C.textMuted, fontWeight: 400 }}>{it.dt}</div>
                        </td>
                      );
                    })}
                    {focus && (
                      <td style={{ padding: "7px 6px", borderBottom: `1px solid ${C.border}`, textAlign: "right", whiteSpace: "nowrap", fontWeight: 700, color: d && d.pct > 0.005 ? "#dc2626" : d && d.pct < -0.005 ? "#16a34a" : C.textMuted }}>
                        {d ? (d.pct > 0 ? "+" : "") + (d.pct * 100).toFixed(0) + " %" : ""}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 6 }}>Touche un nom pour la fiche du produit, ou un prix pour le détail de l'achat (nom chez le fournisseur, historique). Vérifie l'unité (pièce, boîte, pied) avant de montrer un écart; les lignes « unité à vérifier » sont exclues du résumé.</div>
    </div>
  );
}
