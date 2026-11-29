import { useEffect, useMemo, useState } from "react";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });

// Liste d'achats d'un chantier: chaque produit au fournisseur le moins cher (dernier prix payé), groupé par fournisseur
export default function ShoppingList({ C, items, onClose, title }) {
  const [supp, setSupp] = useState(null); // {slug: {name}}
  const [all, setAll] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const sup = await fetch("/api/receipts-data?suppliers=1").then((r) => r.json());
        const parts = await Promise.all(
          Object.keys(sup).map((sl) =>
            fetch("/api/receipts-data?items=" + encodeURIComponent(sl)).then((r) => r.json()).then((d) => (Array.isArray(d) ? d : []).map((it) => ({ ...it, _sl: sl }))).catch(() => [])
          )
        );
        if (!dead) { setSupp(sup); setAll(parts.flat()); }
      } catch (e) {
        if (!dead) { setSupp({}); setAll([]); }
      }
    })();
    return () => { dead = true; };
  }, []);

  const plan = useMemo(() => {
    if (!all) return null;
    // dernier prix payé par fournisseur pour chaque code du catalogue
    const byCode = {};
    for (const it of all) {
      if (!it.sc || !(it.p > 0)) continue;
      const code = String(it.sc);
      byCode[code] = byCode[code] || {};
      const cur = byCode[code][it._sl];
      if (!cur || it.dt > cur.dt) byCode[code][it._sl] = it;
    }
    const groups = {}; // slug -> lignes
    const missing = [];
    for (const row of items) {
      const p = row.product || {};
      const opts = Object.values(byCode[String(p.code)] || {}).sort((a, b) => a.p - b.p);
      const label = (p.name || "") + (p.dim ? " " + p.dim : "");
      if (!opts.length) { missing.push({ label, qty: row.qty, cost: p.cost || 0 }); continue; }
      const best = opts[0];
      (groups[best._sl] = groups[best._sl] || []).push({ label, qty: row.qty, price: best.p, supplierName: best.d, code: best.c, alt: opts[1] ? { sl: opts[1]._sl, p: opts[1].p } : null });
    }
    return { groups, missing };
  }, [all, items]);

  const supplierTotal = (list) => list.reduce((t, l) => t + l.qty * l.price, 0);

  const asText = () => {
    if (!plan) return "";
    const lines = ["Liste d'achats" + (title ? " — " + title : "")];
    Object.entries(plan.groups).forEach(([sl, list]) => {
      lines.push("", ((supp[sl] || {}).name || sl).toUpperCase() + " (≈ " + money(supplierTotal(list)) + ")");
      list.forEach((l) => lines.push("- " + l.qty + " × " + l.label + (l.supplierName ? " [" + l.supplierName + (l.code ? " #" + l.code : "") + "]" : "") + " ≈ " + money(l.price)));
    });
    if (plan.missing.length) {
      lines.push("", "SANS PRIX FOURNISSEUR");
      plan.missing.forEach((l) => lines.push("- " + l.qty + " × " + l.label));
    }
    return lines.join("\\n");
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(asText()); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) { window.prompt("Copie la liste:", asText()); }
  };

  const grandTotal = plan ? Object.values(plan.groups).reduce((t, l) => t + supplierTotal(l), 0) : 0;
  const btn = (bg) => ({ flex: 1, background: bg, border: "none", borderRadius: 10, color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer", padding: "14px 10px" });

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 400, background: C.card, display: "flex", flexDirection: "column", paddingTop: "env(safe-area-inset-top, 0px)" }}>
      <div style={{ flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: 14 }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: C.text, marginBottom: 2 }}>🛒 Liste d'achats</div>
        {title && <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 10 }}>{title}</div>}
        {plan === null && <div style={{ color: C.textMuted, fontSize: 13 }}>Recherche des meilleurs prix…</div>}
        {plan && !items.length && <div style={{ color: C.textMuted, fontSize: 13 }}>La liste de matériaux est vide.</div>}
        {plan && Object.entries(plan.groups).map(([sl, list]) => (
          <div key={sl} style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, color: C.text, fontSize: 14, marginBottom: 4 }}>
              <span>{(supp[sl] || {}).name || sl}</span><span>≈ {money(supplierTotal(list))}</span>
            </div>
            {list.map((l, i) => (
              <div key={i} style={{ padding: "4px 0", borderTop: i ? `1px solid ${C.border}` : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: C.text }}>
                  <span><b>{l.qty} ×</b> {l.label}</span><span style={{ whiteSpace: "nowrap" }}>{money(l.price)}</span>
                </div>
                {l.supplierName && <div style={{ fontSize: 11, color: C.textMuted }}>Nom chez {((supp[sl] || {}).name || sl).toUpperCase()} : {l.supplierName}{l.code ? " (code " + l.code + ")" : ""}</div>}
              </div>
            ))}
          </div>
        ))}
        {plan && plan.missing.length > 0 && (
          <div style={{ border: `1px dashed ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}>
            <div style={{ fontWeight: 800, color: C.textMuted, fontSize: 14, marginBottom: 4 }}>Sans prix fournisseur connu</div>
            {plan.missing.map((l, i) => <div key={i} style={{ fontSize: 13, color: C.text, padding: "2px 0" }}><b>{l.qty} ×</b> {l.label}</div>)}
          </div>
        )}
        {plan && <div style={{ fontSize: 15, fontWeight: 800, color: C.text }}>Total estimé (avant taxes) : {money(grandTotal)}</div>}
        <div style={{ fontSize: 11, color: C.textMuted, marginTop: 8, lineHeight: 1.5 }}>
          Chaque produit est mis chez le fournisseur où tu l'as payé le moins cher récemment. Seuls les items reconnus dans ton catalogue ont un prix; les autres sont listés à part. Vérifie l'unité (pièce, boîte, pied) au comptoir.
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, padding: "10px 12px", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)", borderTop: `1px solid ${C.border}` }}>
        <button onClick={copy} disabled={!plan} style={btn("#2563eb")}>{copied ? "✅ Copié" : "📋 Copier"}</button>
        <button onClick={onClose} style={btn("#475569")}>← Retour</button>
      </div>
    </div>
  );
}
