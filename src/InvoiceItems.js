import { useEffect, useState } from "react";
import { sizeOk, ruleOk } from "./sizeGuard";
import { SAV_PCT, SAV_REF_DAYS } from "./savings";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
const slugOf = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "inconnu";
const pctTxt = (p) => (p > 0 ? "+" : "") + Math.round(p * 100) + " %";

let cache = null; // { at, data } — évite de relire tous les fichiers fournisseurs à chaque ouverture
async function loadAll() {
  if (cache && Date.now() - cache.at < 120000) return cache.data;
  const sup = await fetch("/api/receipts-data?suppliers=1").then((r) => r.json());
  const parts = await Promise.all(Object.keys(sup).map((sl) =>
    fetch("/api/receipts-data?items=" + encodeURIComponent(sl)).then((r) => r.json()).then((d) => (Array.isArray(d) ? d : []).map((it) => ({ ...it, _sl: sl, _name: (sup[sl] || {}).name || sl }))).catch(() => [])
  ));
  const data = { sup, items: parts.flat() };
  cache = { at: Date.now(), data };
  return data;
}

// Liste défilante des items de CETTE facture (catalogue fournisseur), comparés aux autres fournisseurs et au coût du catalogue
export default function InvoiceItems({ C, receipt, catalog = {} }) {
  const [state, setState] = useState(null);
  useEffect(() => {
    let dead = false;
    loadAll().then((d) => !dead && setState(d)).catch(() => !dead && setState({ sup: {}, items: [] }));
    return () => { dead = true; };
  }, [receipt.id]);

  if (!receipt.invoiceNumber) return null;
  if (!state) return <div style={{ fontSize: 12, color: C.textMuted, margin: "8px 0" }}>Chargement des items de la facture…</div>;

  const num = String(receipt.invoiceNumber).trim();
  const mySl = Object.keys(state.sup).find((s) => s === slugOf(receipt.supplier)) || Object.keys(state.sup).find((s) => (state.sup[s].name || "").toLowerCase() === String(receipt.supplier || "").toLowerCase());
  const limit = new Date(Date.now() - SAV_REF_DAYS * 86400000).toISOString().slice(0, 10);

  const lines = [];
  for (const it of state.items) {
    if (it._sl !== mySl) continue;
    const hi = (it.h || []).findIndex((x) => String(x[3] || "").trim() === num);
    if (hi < 0) continue;
    const here = it.h[hi];
    const prev = (it.h || []).slice(hi + 1).find((x) => x[1] > 0 && String(x[3] || "").trim() !== num);
    const prod = it.sc ? catalog[String(it.sc)] : null;
    const linked = prod && (it.man || (sizeOk(it.d, prod) && ruleOk(it.d, prod, it._sl))) ? prod : null;
    const others = [];
    if (linked) {
      const best = {};
      for (const o of state.items) {
        if (o._sl === mySl || String(o.sc) !== String(it.sc) || !(o.p > 0) || !o.dt || o.dt < limit) continue;
        if (!o.man && (!sizeOk(o.d, prod) || !ruleOk(o.d, prod, o._sl))) continue;
        if (!best[o._sl] || o.dt > best[o._sl].dt) best[o._sl] = o;
      }
      others.push(...Object.values(best).sort((a, b) => a.p - b.p));
    }
    lines.push({ it, price: here[1], qty: here[2], prev: prev ? prev[1] : 0, prod: linked, cost: linked && linked.cost > 0 ? linked.cost : 0, others });
  }
  lines.sort((a, b) => (a.it.s || a.it.d || "").localeCompare(b.it.s || b.it.d || "", "fr"));

  const flagged = lines.filter((l) => (l.others[0] && l.price >= l.others[0].p * (1 + SAV_PCT)) || (l.cost && l.price >= l.cost * (1 + SAV_PCT))).length;

  return (
    <div style={{ margin: "10px 0 14px" }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 4 }}>
        🏭 Items de la facture ({lines.length}){flagged > 0 && <span style={{ color: "#dc2626" }}> · {flagged} à vérifier</span>}
      </div>
      {!lines.length ? (
        <div style={{ fontSize: 12, color: C.textMuted }}>Aucun item du catalogue fournisseur n'est lié à cette facture (facture non lue par l'import, ou lignes trop anciennes).</div>
      ) : (
        <div style={{ maxHeight: 380, overflowY: "auto", WebkitOverflowScrolling: "touch", border: `1px solid ${C.border}`, borderRadius: 8, padding: 6, background: C.inputBg }}>
          {lines.map((l) => {
            const bestOther = l.others[0];
            const vsOther = bestOther ? (l.price - bestOther.p) / bestOther.p : null;
            const vsCost = l.cost ? (l.price - l.cost) / l.cost : null;
            const bad = (vsOther != null && vsOther >= SAV_PCT) || (vsCost != null && vsCost >= SAV_PCT);
            const good = !bad && ((vsOther != null && vsOther <= -SAV_PCT) || (vsCost != null && vsCost <= -SAV_PCT));
            const col = (p) => (p >= SAV_PCT ? "#dc2626" : p <= -SAV_PCT ? "#16a34a" : C.textMuted);
            return (
              <div key={l.it.k} style={{ background: C.card, border: `1px solid ${bad ? "#dc2626" : C.border}`, borderRadius: 8, padding: "8px 10px", marginBottom: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{bad ? "⚠️ " : good ? "✅ " : ""}{l.prod ? l.prod.name + (l.prod.dim ? " " + l.prod.dim : "") : l.it.s || l.it.d}</div>
                <div style={{ fontSize: 11, color: C.textMuted }}>{l.it.c ? l.it.c + " · " : ""}{l.it.d}</div>
                <div style={{ fontSize: 13, color: C.text, margin: "3px 0" }}>
                  Payé <b>{money(l.price)}</b>{l.qty ? " × " + l.qty : ""}
                  {l.prev > 0 && Math.abs(l.price - l.prev) / l.prev >= 0.03 && <span style={{ color: col((l.price - l.prev) / l.prev), fontWeight: 700 }}> ({pctTxt((l.price - l.prev) / l.prev)} vs achat précédent {money(l.prev)})</span>}
                </div>
                {l.cost > 0 && <div style={{ fontSize: 12, color: C.textMuted }}>Coût du catalogue: <b style={{ color: C.text }}>{money(l.cost)}</b> <span style={{ color: col(vsCost), fontWeight: 700 }}>{pctTxt(vsCost)}</span></div>}
                {l.others.map((o) => {
                  const p = (l.price - o.p) / o.p;
                  return <div key={o._sl} style={{ fontSize: 12, color: C.textMuted }}>{o._name}: <b style={{ color: C.text }}>{money(o.p)}</b> ({o.dt}) <span style={{ color: col(p), fontWeight: 700 }}>{pctTxt(p)}</span></div>;
                })}
                {!l.prod && <div style={{ fontSize: 11, color: C.textMuted, fontStyle: "italic" }}>Pas relié à ton catalogue: aucune comparaison.</div>}
                {l.prod && !l.cost && !l.others.length && <div style={{ fontSize: 11, color: C.textMuted, fontStyle: "italic" }}>Aucun autre fournisseur ni coût de catalogue à comparer.</div>}
              </div>
            );
          })}
        </div>
      )}
      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Pourcentage = ce que tu as payé sur cette facture par rapport à l'autre prix (+ = tu as payé plus cher). Vérifie l'unité avant de conclure.</div>
    </div>
  );
}
