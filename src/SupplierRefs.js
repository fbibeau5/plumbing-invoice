import { useEffect, useMemo, useState } from "react";
import { sizeOk } from "./sizeGuard";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
export const GAP = 0.05; // écart minimal (5 %) entre le coût du catalogue et le dernier prix payé

// Charge (une fois) les items fournisseurs reconnus dans le catalogue Révolution: { "<code>": [{ sl, name, it }] }
export function useSupplierIndex(active, catalog) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!active || data) return;
    let dead = false;
    (async () => {
      try {
        const sup = await fetch("/api/receipts-data?suppliers=1").then((r) => r.json());
        const parts = await Promise.all(
          Object.keys(sup).map((sl) =>
            fetch("/api/receipts-data?items=" + encodeURIComponent(sl)).then((r) => r.json()).then((d) => (Array.isArray(d) ? d : []).map((it) => ({ it, sl, name: (sup[sl] || {}).name || sl }))).catch(() => [])
          )
        );
        const index = {};
        for (const row of parts.flat()) {
          if (!row.it.sc || !(row.it.p > 0)) continue;
          if (catalog && catalog[String(row.it.sc)] && !sizeOk(row.it.d, catalog[String(row.it.sc)])) continue; // diamètre différent: faux lien
          const k = String(row.it.sc);
          (index[k] = index[k] || []).push(row);
        }
        // un seul item par fournisseur (le plus récent), plus récent d'abord
        for (const k of Object.keys(index)) {
          const best = {};
          index[k].forEach((r) => { if (!best[r.sl] || r.it.dt > best[r.sl].it.dt) best[r.sl] = r; });
          index[k] = Object.values(best).sort((a, b) => (b.it.dt > a.it.dt ? 1 : -1));
        }
        if (!dead) setData(index);
      } catch (e) { if (!dead) setData({}); }
    })();
    return () => { dead = true; };
  }, [active, data]);
  return data;
}

// Écart entre le coût du catalogue et le dernier prix payé (null si pas de données ou écart faible)
export function gapOf(index, product) {
  const refs = index && index[String(product.code)];
  if (!refs || !refs.length || !(product.cost > 0)) return null;
  const last = refs[0].it;
  const pct = (last.p - product.cost) / product.cost;
  return Math.abs(pct) >= GAP ? { pct, last, refs } : null;
}

export default function SupplierRefs({ C, product, index, onUpdateCost }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(null);
  const refs = index && index[String(product.code)];
  if (!refs || !refs.length) return null;
  const gap = gapOf(index, product);
  const cheapest = [...refs].sort((a, b) => a.it.p - b.it.p)[0];

  return (
    <div style={{ marginTop: 6 }} onClick={(e) => e.stopPropagation()}>
      {gap && !done && (
        <div style={{ fontSize: 12, borderRadius: 8, padding: "6px 8px", marginBottom: 4, background: gap.pct > 0 ? "rgba(220,38,38,0.12)" : "rgba(22,163,74,0.12)", color: C.text }}>
          {gap.pct > 0 ? "⚠️ Coût trop bas" : "💡 Coût trop haut"} : catalogue {money(product.cost)} · dernier prix payé <b>{money(gap.last.p)}</b> chez {refs[0].name} ({gap.pct > 0 ? "+" : ""}{(gap.pct * 100).toFixed(0)} %)
          {onUpdateCost && (
            <button
              onClick={() => {
                if (!window.confirm("Mettre le coût de « " + product.name + " » à " + money(gap.last.p) + " ? Le prix de vente sera recalculé avec ta marge actuelle.")) return;
                const r = onUpdateCost(product.code, gap.last.p);
                if (r) setDone(r);
              }}
              style={{ marginLeft: 8, padding: "4px 8px", borderRadius: 6, border: "none", background: C.accent, color: "#fff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
            >
              Mettre à jour
            </button>
          )}
        </div>
      )}
      {done && <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 700, marginBottom: 4 }}>✅ Coût mis à jour ({money(done.cost)}, vente {money(done.sell)})</div>}
      <button onClick={() => setOpen(!open)} style={{ background: "none", border: "none", padding: 0, color: C.accent, fontSize: 11, cursor: "pointer", textDecoration: "underline" }}>
        🏷️ {refs.length} fournisseur(s) · le moins cher {money(cheapest.it.p)} ({cheapest.name}) {open ? "▲" : "▼"}
      </button>
      {open && (
        <div style={{ marginTop: 4 }}>
          {refs.map((r) => (
            <div key={r.sl} style={{ fontSize: 11, color: C.textMuted, padding: "2px 0" }}>
              <b style={{ color: C.text }}>{r.name.toUpperCase()}</b> · {r.it.d}{r.it.c ? " (code " + r.it.c + ")" : ""} · <b style={{ color: C.text }}>{money(r.it.p)}</b>{r.it.u ? " /" + r.it.u : ""} · {r.it.dt}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Bandeau « N écarts » avec filtre (la liste affichée est classée en coût trop bas / trop haut)
export function GapBanner({ C, lowCount, highCount, gapOnly, onToggle }) {
  if (!lowCount && !highCount) return null;
  return (
    <div style={{ background: "rgba(217,119,6,0.12)", border: "1px solid #d97706", borderRadius: 10, padding: "8px 12px", marginBottom: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
      <span style={{ fontSize: 13, color: C.text }}>⚠️ <b>{lowCount + highCount}</b> produit(s) dont le coût diffère de 5 % ou plus des prix fournisseurs ({lowCount} trop bas · {highCount} trop haut)</span>
      <button onClick={onToggle} style={{ padding: "6px 10px", borderRadius: 8, border: "none", background: gapOnly ? "#475569" : "#d97706", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
        {gapOnly ? "Tout voir" : "Voir"}
      </button>
    </div>
  );
}
