import React, { useMemo, useState } from "react";

// Palmarès des items les plus vendus (d'après l'historique des listes de matériel, avant taxes) + simulateur de hausse de marge.
// Marge = (prix de vente − coût) / prix de vente. Les copies identiques d'une même liste (même client, même chantier, mêmes items) ne comptent qu'une fois.
const money = (n) => new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(n || 0);

export const buildPalmares = (history) => {
  const seen = new Map();
  [...(history || [])].sort((a, b) => String(a.savedAt).localeCompare(String(b.savedAt))).forEach((e) => {
    if (!e || !(e.items || []).length) return;
    const k = String(e.clientName || "").trim().toLowerCase() + "|" + (e.eventId || "") + "|" + JSON.stringify(e.items.map((i) => [i.product && i.product.code, i.qty]).sort());
    if (!seen.has(k)) seen.set(k, e);
  });
  const lists = [...seen.values()];
  const P = {};
  lists.forEach((e) => {
    const b = e.margeBonus || 0, codes = new Set();
    e.items.forEach((i) => {
      const p = i.product; if (!p) return;
      const q = parseFloat(i.qty) || 0, code = String(p.code);
      const o = P[code] || (P[code] = { code, name: p.name, dim: p.dim, cat: p.category, qty: 0, rev: 0, cost: 0, lists: 0 });
      o.qty += q; o.rev += q * p.sell * (1 + b); o.cost += q * ((Number(p.cost) || 0) + (Number(p.ringCost) || 0)); // bagues UPONOR comprises
      if (!codes.has(code)) { o.lists++; codes.add(code); }
    });
  });
  const rows = Object.values(P).map((o) => ({ ...o, m: o.rev - o.cost, pct: o.rev ? (o.rev - o.cost) / o.rev : 0 }));
  return { rows, nLists: lists.length, rev: rows.reduce((s, o) => s + o.rev, 0), margin: rows.reduce((s, o) => s + o.m, 0) };
};

// Gain si la marge de chaque item monte de `pts` points (mêmes quantités): nouveau prix = coût / (1 − marge)
export const simGain = (rows, pts) => rows.reduce((s, o) => s + (o.cost / (1 - Math.min(o.pct + pts, 0.6)) - o.rev), 0);

const SORTS = [["rev", "Ventes $"], ["m", "Marge $"], ["qty", "Quantité"], ["lists", "Nb de listes"]];

export default function Palmares({ C, history }) {
  const data = useMemo(() => buildPalmares(history), [history]);
  const [sort, setSort] = useState("rev");
  const [cat, setCat] = useState("");
  const [top, setTop] = useState(20);
  const [pts, setPts] = useState(5);

  const cats = useMemo(() => [...new Set(data.rows.map((o) => o.cat).filter(Boolean))].sort(), [data]);
  const ranked = useMemo(() => data.rows.filter((o) => !cat || o.cat === cat).sort((a, b) => b[sort] - a[sort]), [data, sort, cat]);
  const shown = ranked.slice(0, top);
  const gain = simGain(shown, pts / 100);
  const chip = (on) => ({ padding: "6px 10px", fontSize: 12, fontFamily: "inherit", borderRadius: 16, cursor: "pointer", border: `1px solid ${on ? C.accent : C.border}`, background: on ? C.accent : C.inputBg, color: on ? "#fff" : C.text });

  if (!data.rows.length) return null;
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 16, marginTop: 16 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>🏆 Palmarès des items les plus vendus</div>
      <div style={{ fontSize: 11, color: C.textMuted, margin: "2px 0 10px" }}>
        D'après {data.nLists} listes de l'historique (copies identiques ignorées) · ventes avant taxes {money(data.rev)} · marge {money(data.margin)} ({data.rev ? Math.round((data.margin / data.rev) * 1000) / 10 : 0} %)
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
        {SORTS.map(([k, l]) => <button key={k} onClick={() => setSort(k)} style={chip(sort === k)}>{l}</button>)}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
        <button onClick={() => setCat("")} style={chip(!cat)}>Toutes catégories</button>
        {cats.map((c) => <button key={c} onClick={() => setCat(c)} style={chip(cat === c)}>{c}</button>)}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {[10, 20, 50, 100].map((n) => <button key={n} onClick={() => setTop(n)} style={chip(top === n)}>Top {n}</button>)}
      </div>

      <div style={{ background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", marginBottom: 10 }}>
        <div style={{ fontSize: 12, color: C.text, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          🧮 Et si la marge montait de
          <input type="number" min="0" max="30" step="1" value={pts} onChange={(e) => setPts(Math.max(0, Math.min(30, parseFloat(e.target.value) || 0)))} aria-label="Points de marge" style={{ width: 54, padding: "6px 8px", fontSize: 14, fontFamily: "inherit", background: C.card, color: C.text, border: `1px solid ${C.border}`, borderRadius: 6 }} />
          points sur ces {shown.length} items?
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, color: "#16a34a", marginTop: 4 }}>
          ≈ +{money(gain)} de marge (mêmes quantités){data.margin ? ` · +${Math.round((gain / data.margin) * 100)} % de profit` : ""}
        </div>
        <div style={{ fontSize: 10, color: C.textMuted, marginTop: 2 }}>Estimation sur toute la période de l'historique. Ne tient pas compte d'une baisse possible des ventes.</div>
      </div>

      {shown.map((o, i) => (
        <div key={o.code} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderTop: `1px solid ${C.border}` }}>
          <div style={{ width: 26, fontSize: 12, fontWeight: 700, color: C.textMuted, textAlign: "right" }}>{i + 1}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.name}{o.dim ? ` ${o.dim}` : ""}</div>
            <div style={{ fontSize: 11, color: C.textMuted }}>{o.cat} · {Math.round(o.qty)} unités · {o.lists} liste{o.lists > 1 ? "s" : ""}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>{money(o.rev)}</div>
            <div style={{ fontSize: 11, color: o.pct < 0.2 ? "#c0392b" : C.textMuted }}>marge {Math.round(o.pct * 100)} % · {money(o.m)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
