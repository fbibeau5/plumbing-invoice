import React, { useEffect, useState } from "react";
import { ProdIcon } from "./productIcons";
import { useSupplierIndex } from "./SupplierRefs";
import { SHEET_EVENT, openProductSheet } from "./sheetBus";
import { explainTerms } from "./sizeGuard";
import { HdRefRow } from "./hdRef";
import LinkSuggest from "./LinkSuggest";
import { ringInfo, ringDims, ringLabel, isRingProduct } from "./rings";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
const pct = (n) => (n >= 0 ? "+" : "−") + Math.abs(n * 100).toFixed(0) + " %";

function Shell({ C, onClose, children }) {
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", zIndex: 300, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ background: C.card, color: C.text, width: "100%", maxWidth: 520, maxHeight: "88vh", overflowY: "auto", borderRadius: "16px 16px 0 0", padding: "16px 16px 22px", boxSizing: "border-box", border: `1px solid ${C.border}` }}>
        {children}
      </div>
    </div>
  );
}
const Head = ({ C, name, category, dim, sub, onClose }) => (
  <div style={{ display: "flex", gap: 14, alignItems: "flex-start", marginBottom: 12 }}>
    <ProdIcon name={name} category={category} dim={dim} size={96} />
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 18, fontWeight: 700, color: C.text, overflowWrap: "anywhere", lineHeight: 1.25 }}>{name}</div>
      {sub && <div style={{ fontSize: 13, color: C.textMuted, marginTop: 3, overflowWrap: "anywhere" }}>{sub}</div>}
      {category && <span style={{ display: "inline-block", marginTop: 6, fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 10, background: C.inputBg, border: `1px solid ${C.border}`, color: C.textMuted }}>{category}</span>}
    </div>
    <button onClick={onClose} aria-label="Fermer" style={{ background: "transparent", border: "none", color: C.textMuted, fontSize: 22, cursor: "pointer", padding: "0 4px", lineHeight: 1 }}>✕</button>
  </div>
);
const Tile = ({ C, label, value, color }) => (
  <div style={{ flex: 1, background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 6px", textAlign: "center", minWidth: 0 }}>
    <div style={{ fontSize: 11, color: C.textMuted }}>{label}</div>
    <div style={{ fontSize: 16, fontWeight: 700, color: color || C.text }}>{value}</div>
  </div>
);
const Hist = ({ C, h }) => {
  const rows = (Array.isArray(h) ? h : []).slice(0, 5);
  if (!rows.length) return null;
  return <div style={{ fontSize: 11, color: C.textMuted, marginTop: 3 }}>{rows.map((r, i) => <span key={i}>{i ? " · " : ""}{String(r[0] || "").slice(0, 10)} {money(r[1])}{r[2] > 1 ? " ×" + r[2] : ""}</span>)}</div>;
};

// Marge de ce produit seulement (overrideMargin); vide / « catégorie » = suit la marge de la catégorie
function MarginEdit({ C, product, fullCost, catM, onSet }) {
  const own = product.overrideMargin != null;
  const cur = own ? product.overrideMargin : catM;
  const [v, setV] = useState(cur != null ? String(Math.round(cur * 100)) : "");
  const n = parseFloat(String(v).replace(",", "."));
  const ok = n >= 0 && n < 95;
  const preview = ok && fullCost > 0 ? fullCost / (1 - n / 100) : null;
  const same = ok && cur != null && Math.round(cur * 100) === Math.round(n) && own;
  const btn = { padding: "6px 10px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };
  return (
    <div style={{ background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: 10, marginBottom: 14, fontSize: 13 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>📊 Marge de ce produit {own ? <span style={{ color: "#e67e22" }}>(individuelle)</span> : <span style={{ color: C.textMuted, fontWeight: 400 }}>(suit la catégorie{catM != null ? ` : ${Math.round(catM * 100)} %` : ""})</span>}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <input type="number" inputMode="decimal" min="0" max="94" step="1" value={v} onChange={(e) => setV(e.target.value)} style={{ width: 70, padding: "6px 8px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontSize: 16, fontFamily: "inherit" }} />
        <span>%</span>
        {preview != null && <span style={{ color: C.textMuted }}>→ vente {money(preview)}</span>}
        <button disabled={!ok || same} onClick={() => onSet(n / 100)} style={{ ...btn, border: `1px solid ${C.accent}`, background: ok && !same ? C.accent : C.card, color: ok && !same ? "#fff" : C.textMuted }}>Appliquer</button>
        {own && <button onClick={() => { onSet(null); if (catM != null) setV(String(Math.round(catM * 100))); }} style={{ ...btn, border: `1px solid ${C.border}`, background: C.card, color: C.text }}>↩ Marge de la catégorie{catM != null ? ` (${Math.round(catM * 100)} %)` : ""}</button>}
      </div>
    </div>
  );
}

function ProductBody({ C, product, products, index, onReload, onClose, onAdd, onUpdateCost, onSetRings, onSetMargin, catMargin }) {
  const [done, setDone] = useState(null); // message après mise à jour du coût
  const applyCost = (r) => {
    const p = Math.round((Number(r.it.p) || 0) * 100) / 100;
    if (!(p > 0) || !onUpdateCost) return;
    if (!window.confirm(`Mettre le coût de « ${product.name} » à ${money(p)} (prix ${r.name}) ?\nLe prix de vente sera recalculé selon la marge de la catégorie.`)) return;
    const res = onUpdateCost(product.code, p);
    setDone(res ? `✓ Coût mis à jour: ${money(res.cost)} · vente ${money(res.sell)}` : "Mise à jour impossible");
  };
  const refs = index ? index[String(product.code)] || [] : null;
  const ri = ringInfo(product, products || {});
  const autoN = ringDims({ ...product, rings: undefined }).length;
  const isUp = ri.dims.length > 0 || autoN > 0 || product.rings != null || /uponor|propex/i.test((product.name || "") + " " + (product.category || ""));
  const fullCost = product.cost + (Number(product.ringCost) || 0);
  const margin = product.sell > 0 ? (product.sell - fullCost) / product.sell : 0;
  const setRings = (v) => { if (!onSetRings) return; const r = onSetRings(product.code, v); setDone(r ? `✓ Bagues: ${v == null ? "automatique" : v} · vente ${money(r.sell)}` : "Mise à jour impossible"); };
  return (
    <>
      <Head C={C} name={product.name} category={product.category} dim={product.dim} sub={`#${product.code}${product.dim ? " · " + product.dim : ""}`} onClose={onClose} />
      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        <Tile C={C} label={product.ringCost > 0 ? "Coût + bagues" : "Coût"} value={money(fullCost)} />
        <Tile C={C} label="Prix de vente" value={money(product.sell)} color={C.accent} />
        <Tile C={C} label="Marge" value={(margin * 100).toFixed(0) + " %"} />
      </div>
      {onSetMargin && <MarginEdit C={C} product={product} fullCost={fullCost} catM={catMargin ? catMargin(product.category) : null} onSet={(m) => { const r = onSetMargin(product.code, m); setDone(r ? `✓ Marge: ${m == null ? "celle de la catégorie" : Math.round(m * 100) + " %"} · vente ${money(r.sell)}` : "Mise à jour impossible"); }} />}
      {isUp && !isRingProduct(product) && (
        <div style={{ background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: 10, marginBottom: 14, fontSize: 13 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>🔘 Bagues UPONOR comprises</div>
          {ri.dims.length ? (
            <div>Raccord {money(product.cost)} + {ringLabel(ri.dims)} = <strong>{money(ri.cost)}</strong> de bagues → coût total {money(product.cost + ri.cost)}</div>
          ) : <div style={{ color: C.textMuted }}>Aucune bague comprise.</div>}
          {ri.missing.length > 0 && <div style={{ color: "#c2410c", marginTop: 4 }}>⚠️ Pas de prix pour la bague {ri.missing.join(", ")} (produit « Bague UPONOR » de ce diamètre introuvable).</div>}
          {onSetRings && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              <span style={{ color: C.textMuted }}>Nombre de bagues:</span>
              {[0, 1, 2, 3, 4].map((n) => (
                <button key={n} onClick={() => setRings(n)} style={{ minWidth: 34, padding: "5px 8px", borderRadius: 8, border: `1px solid ${C.border}`, background: ri.dims.length === n && product.rings != null ? C.accent : C.card, color: ri.dims.length === n && product.rings != null ? "#fff" : C.text, fontWeight: 700, cursor: "pointer" }}>{n}</button>
              ))}
              <button onClick={() => setRings(null)} style={{ padding: "5px 8px", borderRadius: 8, border: `1px solid ${C.border}`, background: product.rings == null ? C.accent : C.card, color: product.rings == null ? "#fff" : C.text, fontSize: 12, cursor: "pointer" }}>Auto ({autoN})</button>
            </div>
          )}
        </div>
      )}
      {isRingProduct(product) && <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 12 }}>🔘 Le coût de cette bague est compris automatiquement dans le prix des raccords UPONOR de ce diamètre.</div>}
      <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 6 }}>🏭 Prix fournisseurs</div>
      {refs === null && <div style={{ fontSize: 12, color: C.textMuted }}>Chargement…</div>}
      {refs && !refs.length && <div style={{ fontSize: 12, color: C.textMuted }}>Aucun achat fournisseur relié à cet item pour l'instant.</div>}
      {refs && refs.map((r) => {
        const d = product.cost > 0 ? (r.it.p - product.cost) / product.cost : null;
        return (
          <div key={r.sl} style={{ padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{r.name}</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{money(r.it.p)}</div>
            </div>
            <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere" }}>
              {r.it.d}{explainTerms(r.it.d) ? <strong style={{ color: C.accent }}> ({explainTerms(r.it.d)})</strong> : null}{r.it.dt ? " · dernier achat " + String(r.it.dt).slice(0, 10) : ""}
              {d != null && Math.abs(d) >= 0.03 && <b style={{ color: d > 0 ? "#dc2626" : "#16a34a" }}> · {pct(d)} vs ton coût</b>}
            </div>
            <Hist C={C} h={r.it.h} />
            {onUpdateCost && Number(r.it.p) > 0 && Math.abs(Number(r.it.p) - product.cost) >= 0.005 && (
              <button onClick={() => applyCost(r)} style={{ marginTop: 6, padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.accent}`, background: C.card, color: C.accent, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>💲 Utiliser {money(r.it.p)} comme coût</button>
            )}
          </div>
        );
      })}
      {refs && <LinkSuggest C={C} product={product} products={products} onLinked={onReload} />}
      {done && <div style={{ marginTop: 8, fontSize: 13, fontWeight: 700, color: "#16a34a" }}>{done}</div>}
      <HdRefRow C={C} product={product} onUseCost={onUpdateCost ? (p) => applyCost({ it: { p }, name: "Home Depot" }) : null} />
      {onAdd && (
        <button onClick={() => { onAdd(product.code); onClose(); }} style={{ marginTop: 14, width: "100%", padding: "12px", borderRadius: 10, border: "none", background: C.accent, color: "white", fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>➕ Ajouter à la liste de matériel</button>
      )}
    </>
  );
}

function SupplierBody({ C, sup, products, onClose }) {
  const it = sup.it;
  const linked = it.sc ? products[String(it.sc)] : null;
  const name = it.s || it.d || "Item";
  return (
    <>
      <Head C={C} name={name} category={it.sg} sub={`${sup.name}${it.c ? " · code " + it.c : ""}`} onClose={onClose} />
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <Tile C={C} label="Dernier prix payé" value={it.p > 0 ? money(it.p) : "—"} color={C.accent} />
        <Tile C={C} label="Unité" value={it.u || "—"} />
        <Tile C={C} label="Dernier achat" value={it.dt ? String(it.dt).slice(0, 10) : "—"} />
      </div>
      {it.s && it.d && it.s !== it.d && <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8, overflowWrap: "anywhere" }}>Description du fournisseur: {it.d}{explainTerms(it.d) ? ` (${explainTerms(it.d)})` : ""}</div>}
      {linked ? (
        <div onClick={() => openProductSheet(linked.code)} role="button" style={{ padding: "10px 12px", borderRadius: 10, border: `1px solid ${C.accent}`, cursor: "pointer", marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: C.textMuted }}>Relié à mon catalogue</div>
          <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{linked.name} <span style={{ color: C.textMuted, fontWeight: 400 }}>#{linked.code} · {linked.dim}</span></div>
          <div style={{ fontSize: 12, color: C.textMuted }}>Coût {money(linked.cost)} · vente {money(linked.sell)} — toucher pour ouvrir la fiche</div>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 12 }}>Pas relié à un produit de ton catalogue.</div>
      )}
      {Array.isArray(it.h) && it.h.length > 0 && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 4 }}>Historique des achats</div>
          {it.h.slice(0, 10).map((r, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, padding: "5px 0", borderTop: `1px solid ${C.border}`, color: C.text }}>
              <span>{String(r[0] || "").slice(0, 10)}{r[3] ? <span style={{ color: C.textMuted }}> · facture {r[3]}</span> : null}</span>
              <span><b>{money(r[1])}</b>{r[2] > 1 ? <span style={{ color: C.textMuted }}> × {r[2]}</span> : null}</span>
            </div>
          ))}
        </>
      )}
    </>
  );
}

// Monté une seule fois (App.js): écoute « open-product-sheet » envoyé par n'importe quel item cliqué
export default function SheetHost({ C, products, onAdd, onUpdateCost, onSetRings, onSetMargin, catMargin }) {
  const [sheet, setSheet] = useState(null); // { code } | { sup }
  const [ver, setVer] = useState(0); // relecture après un lien fait dans la fiche
  const index = useSupplierIndex(!!sheet, products, ver);
  useEffect(() => {
    const on = async (e) => {
      const d = e.detail || {};
      if (!d.supKey) { setSheet(d); return; }
      // item fournisseur retrouvé par sa clé
      setSheet({ loading: true });
      try {
        const sups = await fetch("/api/receipts-data?suppliers=1").then((r) => r.json());
        const list = await fetch("/api/receipts-data?items=" + encodeURIComponent(d.supKey.sl)).then((r) => r.json());
        const it = (Array.isArray(list) ? list : []).find((x) => x.k === d.supKey.k);
        setSheet(it ? { sup: { sl: d.supKey.sl, it, name: (sups[d.supKey.sl] || {}).name || d.supKey.sl } } : { missing: true });
      } catch (err) { setSheet({ missing: true }); }
    };
    window.addEventListener(SHEET_EVENT, on);
    return () => window.removeEventListener(SHEET_EVENT, on);
  }, []);
  const close = () => setSheet(null);
  if (!sheet) return null;
  if (sheet.code) {
    const product = products[sheet.code];
    if (!product) return <Shell C={C} onClose={close}><div style={{ color: C.textMuted, fontSize: 14 }}>Produit introuvable (#{sheet.code}).</div></Shell>;
    return <Shell C={C} onClose={close}><ProductBody key={product.code} C={C} product={product} products={products} index={index} onReload={() => setVer((v) => v + 1)} onClose={close} onAdd={onAdd} onUpdateCost={onUpdateCost} onSetRings={onSetRings} onSetMargin={onSetMargin} catMargin={catMargin} /></Shell>;
  }
  if (sheet.loading) return <Shell C={C} onClose={close}><div style={{ color: C.textMuted, fontSize: 14 }}>Chargement…</div></Shell>;
  if (sheet.missing) return <Shell C={C} onClose={close}><div style={{ color: C.textMuted, fontSize: 14 }}>Cet item fournisseur n'est plus dans le catalogue.</div></Shell>;
  if (sheet.sup) return <Shell C={C} onClose={close}><SupplierBody C={C} sup={sheet.sup} products={products} onClose={close} /></Shell>;
  return null;
}
