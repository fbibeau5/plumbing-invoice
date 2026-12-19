import { useEffect, useMemo, useState } from "react";
import { sizeOk, ruleOk } from "./sizeGuard";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
export const GAP = 0.05; // écart minimal (5 %) entre le coût du catalogue et le dernier prix payé

// Charge (une fois) les items fournisseurs reconnus dans le catalogue Révolution: { "<code>": [{ sl, name, it }] }
// ver: changer ce nombre force une relecture (ex. après avoir relié un item). En cas d'erreur (panne du serveur),
// la liste vide n'est pas gardée: on réessaie à la prochaine ouverture (active false → true).
export function useSupplierIndex(active, catalog, ver = 0) {
  const [data, setData] = useState(null);
  const [okVer, setOkVer] = useState(null); // version chargée sans erreur
  useEffect(() => {
    if (!active || okVer === ver) return;
    let dead = false;
    (async () => {
      try {
        const getJson = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
        const sup = await getJson("/api/receipts-data?suppliers=1");
        const parts = await Promise.all(
          Object.keys(sup).map((sl) =>
            getJson("/api/receipts-data?items=" + encodeURIComponent(sl)).then((d) => (Array.isArray(d) ? d : []).map((it) => ({ it, sl, name: (sup[sl] || {}).name || sl })))
          )
        );
        const index = {};
        for (const row of parts.flat()) {
          if (!row.it.sc || !(row.it.p > 0)) continue;
          if (!row.it.man && catalog && catalog[String(row.it.sc)] && (!sizeOk(row.it.d, catalog[String(row.it.sc)]) || !ruleOk(row.it.d, catalog[String(row.it.sc)], row.sl))) continue; // diamètre différent: faux lien (sauf lien choisi à la main)
          const k = String(row.it.sc);
          (index[k] = index[k] || []).push(row);
        }
        // un seul item par fournisseur (le plus récent), plus récent d'abord
        for (const k of Object.keys(index)) {
          const best = {};
          index[k].forEach((r) => { if (!best[r.sl] || r.it.dt > best[r.sl].it.dt) best[r.sl] = r; });
          index[k] = Object.values(best).sort((a, b) => (b.it.dt > a.it.dt ? 1 : -1));
        }
        if (!dead) { setData(index); setOkVer(ver); }
      } catch (e) { if (!dead) setData((d) => d || {}); } // okVer inchangé → nouvel essai plus tard
    })();
    return () => { dead = true; };
  }, [active, ver, okVer]); // eslint-disable-line
  return data;
}

// Écart entre le coût du catalogue et le dernier prix payé (null si pas de données ou écart faible)
export function gapOf(index, product) {
  // it.ng = prix de ce fournisseur ignoré dans les alertes (« 🚫 Ignorer ce prix »): on prend le fournisseur suivant
  const refs = index && (index[String(product.code)] || []).filter((r) => !r.it.ng);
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

// Page dédiée: produits dont le coût diffère de 5 % ou plus, classés « coût trop bas » / « coût trop haut »
// « 1-1/2 ABS COUDE » → « 1.5 »; « 2X1-1/2 » → « 2x1.5 » (même format que les dimensions du catalogue)
export function dimFromDesc(desc) {
  const m = String(desc || "").toUpperCase().match(/^\s*(\d+(?:[-\s]\d+\/\d+|\/\d+|\.\d+)?(?:\s*X\s*\d+(?:[-\s]\d+\/\d+|\/\d+|\.\d+)?)*)/);
  if (!m) return "";
  return m[1].split(/\s*X\s*/).map((t) => {
    const w = t.match(/^(\d+)[-\s](\d+)\/(\d+)$/);
    if (w) return String(Math.round((+w[1] + +w[2] / +w[3]) * 100) / 100);
    return t.trim();
  }).join("x");
}

export function GapPage({ C, products, index, onUpdateCost, onCreateProduct, categories = [], onBack }) {
  const [applied, setApplied] = useState({});
  const [form, setForm] = useState(null); // { code (produit remplacé), name, dim, category, cost }
  const [hidden, setHidden] = useState({});
  const [fixed, setFixed] = useState({}); // code produit -> prix unitaire corrigé
  const [notice, setNotice] = useState("");
  const [pick, setPick] = useState(null); // { code (produit remplacé), q }
  const [menu, setMenu] = useState(null); // code du produit dont le menu « Mauvais match » est ouvert
  const [ngVer, setNgVer] = useState(0); // relance le calcul après « Ignorer ce prix » / « Rétablir »
  const rows = useMemo(() => {
    const out = [];
    for (const p of products || []) {
      if (hidden[p.code]) continue;
      let g = gapOf(index, p);
      if (g && fixed[p.code] > 0) {
        const np = fixed[p.code];
        const pct = (np - p.cost) / p.cost;
        if (Math.abs(pct) < GAP) continue; // l'écart a disparu avec la correction
        g = { ...g, pct, last: { ...g.last, p: np } };
      }
      if (g) out.push({ p, g });
    }
    return out.sort((a, b) => Math.abs(b.g.pct) - Math.abs(a.g.pct));
  }, [products, index, hidden, fixed, ngVer]); // eslint-disable-line
  // Prix ignorés (tous produits): pour pouvoir les rétablir
  const ignoredRows = useMemo(() => {
    const byCode = {};
    (products || []).forEach((x) => { byCode[String(x.code)] = x; });
    const out = [];
    Object.keys(index || {}).forEach((code) => (index[code] || []).forEach((r) => { if (r.it.ng && byCode[code]) out.push({ p: byCode[code], r }); }));
    return out;
  }, [products, index, ngVer]); // eslint-disable-line
  const setIgnore = async (p, r, on) => {
    if (on && !window.confirm("Ne plus utiliser le prix de " + r.name + " pour « " + p.name + (p.dim ? " " + p.dim : "") + " » dans les alertes coût trop bas / trop haut ?\n\nFacture : « " + r.it.d + " » à " + money(r.it.p) + "\n\nLe prix d'un autre fournisseur sera utilisé s'il y en a un. Tu pourras le rétablir en bas de la page.")) return;
    try {
      const x = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "gapIgnore", slug: r.sl, k: r.it.k, on }) }).then((y) => y.json());
      if (!x.ok) throw new Error(x.error || "Erreur");
      r.it.ng = on ? true : undefined; // même objet que l'index chargé: les compteurs suivent
      setNgVer((v) => v + 1);
      setNotice(on ? "🚫 Prix de " + r.name + " ignoré pour « " + p.name + " »." : "↩ Prix de " + r.name + " rétabli pour « " + p.name + " ».");
    } catch (e) { window.alert("Impossible : " + e.message); }
  };
  const badMatch = async (p, g) => {
    if (!window.confirm("Mauvais match ?\n\nFacture fournisseur : « " + g.last.d + " » (" + g.refs[0].name + ")\nProduit du catalogue : « " + p.name + (p.dim ? " " + p.dim : "") + " »\n\nLe lien sera retiré et ne sera plus refait automatiquement.")) return;
    try {
      const r = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "badMatch", slug: g.refs[0].sl, k: g.last.k }) }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error || "Erreur");
      setHidden((h) => ({ ...h, [p.code]: true }));
    } catch (e) { window.alert("Impossible de retirer le lien : " + e.message); }
  };
  const unitFix = async (p, g) => {
    const v = window.prompt("Le prix de la facture (" + money(g.last.p) + ") est pour combien d'unités ?\n\nEx.: 100 si c'est le prix pour 100 pieds. Le prix sera divisé par ce nombre, aussi pour les prochaines factures de cet item.", "100");
    if (!v) return;
    const div = parseFloat(String(v).replace(",", "."));
    if (!(div >= 1)) { window.alert("Entre un nombre de 1 ou plus."); return; }
    try {
      const r = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "unitFix", slug: g.refs[0].sl, k: g.last.k, div }) }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error || "Erreur");
      setFixed((f) => ({ ...f, [p.code]: r.p }));
      setNotice("✅ Prix corrigé : « " + g.last.d + " » = " + money(r.p) + " par unité (facture ÷ " + div + ").");
    } catch (e) { window.alert("Impossible de corriger : " + e.message); }
  };
  const perFoot = async (p, g) => {
    const guess = (String(p.name || "").match(/(\d+)\s*(?:'|pi\b|pieds?\b)/i) || [])[1] || "12"; // « Longueur 12' » → 12
    const v = window.prompt("Le fournisseur vend « " + g.last.d + " » au pied (" + money(g.last.p) + " / pi).\n\nLongueur de « " + p.name + " » en pieds ? Le prix sera multiplié par ce nombre, aussi pour les prochaines factures de cet item.", guess);
    if (!v) return;
    const mul = parseFloat(String(v).replace(",", "."));
    if (!(mul >= 1 && mul <= 1000)) { window.alert("Entre une longueur de 1 à 1000 pieds."); return; }
    try {
      const r = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "unitFix", slug: g.refs[0].sl, k: g.last.k, mul }) }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error || "Erreur");
      setFixed((f) => ({ ...f, [p.code]: r.p }));
      setNotice("✅ Prix corrigé : « " + g.last.d + " » = " + money(r.p) + " pour " + mul + " pi (prix au pied × " + mul + ").");
    } catch (e) { window.alert("Impossible de corriger : " + e.message); }
  };
  const strip = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const pickResults = (q) => {
    const toks = strip(q).split(/\s+/).filter(Boolean);
    if (!toks.length) return [];
    return (products || []).filter((x) => { const h = strip(x.name + " " + (x.dim || "") + " " + x.code + " " + (x.category || "")); return toks.every((t) => h.includes(t)); }).slice(0, 8);
  };
  const linkTo = async (p, g, target) => {
    if (String(target.code) === String(p.code)) { window.alert("C'est déjà le produit actuel."); return; }
    if (!window.confirm("Relier la ligne de facture\n« " + g.last.d + " » (" + g.refs[0].name + ")\n\nau produit du catalogue\n« " + target.name + (target.dim ? " " + target.dim : "") + " » ?")) return;
    try {
      const r = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "linkMatch", slug: g.refs[0].sl, k: g.last.k, code: target.code, name: target.name + (target.dim ? " " + target.dim : "") }) }).then((x) => x.json());
      if (!r.ok) throw new Error(r.error || "Erreur");
      const pct = target.cost > 0 ? (g.last.p - target.cost) / target.cost : 0;
      setNotice("✅ Relié à « " + target.name + (target.dim ? " " + target.dim : "") + " » : coût catalogue " + money(target.cost) + ", prix payé " + money(g.last.p) + (Math.abs(pct) >= GAP ? " (" + (pct > 0 ? "+" : "") + (pct * 100).toFixed(0) + " % — il apparaîtra dans les écarts au prochain chargement)" : " (aucun écart)"));
      setHidden((h) => ({ ...h, [p.code]: true }));
      setPick(null);
    } catch (e) { window.alert("Impossible de relier : " + e.message); }
  };
  const openCreate = (p, g) => setForm({ code: p.code, name: g.last.d, dim: dimFromDesc(g.last.d), category: "NOUVEAUX ITEMS", cost: String(g.last.p) });
  const submitCreate = async (p, g) => {
    const prod = onCreateProduct && onCreateProduct(form);
    if (!prod) { window.alert("Nom et coût valides requis."); return; }
    try {
      await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "linkMatch", slug: g.refs[0].sl, k: g.last.k, code: prod.code, name: prod.name }) });
    } catch (e) { /* le produit est créé; le lien se refera à la prochaine normalisation */ }
    setHidden((h) => ({ ...h, [p.code]: true }));
    setForm(null);
  };
  const sections = [
    ["⚠️ Coût trop bas", "Tu paies plus cher que le coût de ton catalogue. Ta marge est plus petite que prévu: pense à monter le coût (et le prix de vente).", rows.filter((r) => r.g.pct > 0), "#dc2626"],
    ["💡 Coût trop haut", "Tu paies moins cher que le coût de ton catalogue. Tes prix de vente sont peut-être plus élevés que nécessaire.", rows.filter((r) => r.g.pct < 0), "#16a34a"],
  ];
  const card = ({ p, g }, color) => (
    <div key={p.code} style={{ background: C.card, border: "1px solid " + C.border, borderRadius: 10, padding: "10px 12px", marginBottom: 6 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{p.name}{p.dim ? " " + p.dim : ""} <span style={{ fontSize: 11, color: C.textMuted }}>· {p.category}</span></div>
      <div style={{ fontSize: 12, color: C.textMuted, margin: "2px 0 6px" }}>Facture {g.refs[0].name} du {g.last.dt} : <b style={{ color: C.text }}>{g.last.d}</b></div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div style={{ fontSize: 13, color: C.text }}>
          Coût catalogue {money(p.cost)} → <b>{money(g.last.p)}</b>{" "}
          <span style={{ color, fontWeight: 700 }}>({g.pct > 0 ? "+" : ""}{(g.pct * 100).toFixed(0)} %)</span>
        </div>
        {applied[p.code] ? (
          <span style={{ fontSize: 12, color: "#16a34a", fontWeight: 700 }}>✅ Mis à jour (vente {money(applied[p.code].sell)})</span>
        ) : onUpdateCost && (
          <button
            onClick={() => {
              if (!window.confirm("Mettre le coût de « " + p.name + " » à " + money(g.last.p) + " ? Le prix de vente sera recalculé avec ta marge actuelle.")) return;
              const r = onUpdateCost(p.code, g.last.p);
              if (r) setApplied((a) => ({ ...a, [p.code]: r }));
            }}
            style={{ padding: "8px 10px", borderRadius: 8, border: "none", background: C.accent, color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
          >
            Mettre à jour
          </button>
        )}
      </div>
      {!applied[p.code] && (
        <button onClick={() => setMenu(menu === p.code ? null : p.code)} style={{ marginTop: 8, padding: "6px 10px", borderRadius: 8, border: "1px solid " + C.border, background: "transparent", color: C.textMuted, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          ✗ Mauvais match
        </button>
      )}
      {!applied[p.code] && (
        <button onClick={() => unitFix(p, g)} style={{ marginTop: 8, marginLeft: 8, padding: "6px 10px", borderRadius: 8, border: "1px solid " + C.border, background: "transparent", color: C.textMuted, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          ÷ Prix pour plusieurs unités
        </button>
      )}
      {!applied[p.code] && (
        <button onClick={() => perFoot(p, g)} style={{ marginTop: 8, marginLeft: 8, padding: "6px 10px", borderRadius: 8, border: "1px solid " + C.border, background: "transparent", color: C.textMuted, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          📏 Prix au pied
        </button>
      )}
      {!applied[p.code] && (
        <button onClick={() => setIgnore(p, g.refs[0], true)} style={{ marginTop: 8, marginLeft: 8, padding: "6px 10px", borderRadius: 8, border: "1px solid " + C.border, background: "transparent", color: C.textMuted, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          🚫 Ignorer le prix de {g.refs[0].name}
        </button>
      )}
      {menu === p.code && !applied[p.code] && !(pick && pick.code === p.code) && !(form && form.code === p.code) && (
        <div style={{ marginTop: 8, padding: 10, border: "1px solid " + C.border, borderRadius: 8, background: C.inputBg }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 8 }}>Que faire avec ce lien ?</div>
          <button onClick={() => { setMenu(null); setPick({ code: p.code, q: "" }); }} style={{ display: "block", width: "100%", textAlign: "left", padding: "10px 12px", marginBottom: 6, borderRadius: 8, border: "1px solid " + C.accent, background: "transparent", color: C.accent, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>🔗 Relier à un autre item du catalogue</button>
          {onCreateProduct && <button onClick={() => { setMenu(null); openCreate(p, g); }} style={{ display: "block", width: "100%", textAlign: "left", padding: "10px 12px", marginBottom: 6, borderRadius: 8, border: "1px solid " + C.accent, background: "transparent", color: C.accent, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>➕ Créer le bon item</button>}
          <button onClick={() => { setMenu(null); badMatch(p, g); }} style={{ display: "block", width: "100%", textAlign: "left", padding: "10px 12px", marginBottom: 6, borderRadius: 8, border: "1px solid " + C.border, background: "transparent", color: C.text, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Juste retirer le lien</button>
          <button onClick={() => setMenu(null)} style={{ background: "none", border: "none", color: C.textMuted, fontSize: 12, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>Annuler</button>
        </div>
      )}
      {pick && pick.code === p.code && (
        <div style={{ marginTop: 8, padding: 10, border: "1px solid " + C.accent, borderRadius: 8, background: C.inputBg }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.accent }}>Relier à quel produit du catalogue ?</div>
            <button onClick={() => setPick(null)} style={{ background: "none", border: "none", color: C.textMuted, fontSize: 18, cursor: "pointer", lineHeight: 1 }}>×</button>
          </div>
          <input autoFocus value={pick.q} onChange={(e) => setPick({ ...pick, q: e.target.value })} placeholder="Nom, dimension ou code…" style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 8, border: "1px solid " + C.border, background: C.card, color: C.text, fontSize: 16, fontFamily: "inherit", marginBottom: 6 }} />
          {pick.q.trim() && pickResults(pick.q).length === 0 && <div style={{ fontSize: 12, color: C.textMuted }}>Aucun produit trouvé.</div>}
          {pickResults(pick.q).map((x) => (
            <button key={x.code} onClick={() => linkTo(p, g, x)} style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", marginBottom: 4, borderRadius: 8, border: "1px solid " + C.border, background: C.card, color: C.text, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>
              <b>{x.name}{x.dim ? " " + x.dim : ""}</b> <span style={{ color: C.textMuted, fontSize: 11 }}>· #{x.code} · {x.category} · coût {money(x.cost)}</span>
            </button>
          ))}
        </div>
      )}
      {form && form.code === p.code && (
        <div style={{ marginTop: 8, padding: 10, border: "1px solid " + C.accent, borderRadius: 8, background: C.inputBg }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: C.accent, marginBottom: 6 }}>Nouveau produit du catalogue</div>
          {[["Nom", "name", "text"], ["Dimension", "dim", "text"], ["Coût ($)", "cost", "number"]].map(([label, f, type]) => (
            <label key={f} style={{ display: "block", fontSize: 11, color: C.textMuted, marginBottom: 6 }}>{label}
              <input type={type} step={type === "number" ? "0.01" : undefined} value={form[f]} onChange={(e) => setForm({ ...form, [f]: e.target.value })} style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 2, padding: "8px 10px", borderRadius: 8, border: "1px solid " + C.border, background: C.card, color: C.text, fontSize: 16, fontFamily: "inherit" }} />
            </label>
          ))}
          <label style={{ display: "block", fontSize: 11, color: C.textMuted, marginBottom: 8 }}>Catégorie
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 2, padding: "8px 10px", borderRadius: 8, border: "1px solid " + C.border, background: C.card, color: C.text, fontSize: 16, fontFamily: "inherit" }}>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => submitCreate(p, g)} style={{ flex: 1, padding: "9px 10px", borderRadius: 8, border: "none", background: C.accent, color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>Créer et relier</button>
            <button onClick={() => setForm(null)} style={{ padding: "9px 12px", borderRadius: 8, border: "1px solid " + C.border, background: "transparent", color: C.textMuted, fontSize: 13, cursor: "pointer" }}>Annuler</button>
          </div>
        </div>
      )}
    </div>
  );
  return (
    <div>
      <button onClick={onBack} style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid " + C.border, background: "transparent", color: C.text, fontSize: 13, fontWeight: 600, cursor: "pointer", marginBottom: 10 }}>← Retour au catalogue</button>
      <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 2 }}>Écarts de coût (5 % ou plus)</div>
      <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 12 }}>{rows.length} produit(s). Chaque mise à jour demande ta confirmation — vérifie que l'unité est la même (pièce, boîte, pied).</div>
      {notice && <div style={{ background: "rgba(22,163,74,0.12)", border: "1px solid #16a34a", borderRadius: 8, padding: "8px 10px", fontSize: 12, color: C.text, marginBottom: 10 }}>{notice}</div>}
      {sections.map(([title, hint, list, color]) => (
        <div key={title} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>{title} ({list.length})</div>
          <div style={{ fontSize: 11, color: C.textMuted, margin: "2px 0 8px" }}>{hint}</div>
          {list.length === 0 ? <div style={{ fontSize: 12, color: C.textMuted }}>Aucun.</div> : list.map((r) => card(r, color))}
        </div>
      ))}
      {ignoredRows.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>🚫 Prix ignorés ({ignoredRows.length})</div>
          <div style={{ fontSize: 11, color: C.textMuted, margin: "2px 0 8px" }}>Ces prix fournisseurs ne servent pas aux alertes (ils restent visibles dans la fiche du produit).</div>
          {ignoredRows.map(({ p, r }) => (
            <div key={p.code + "|" + r.sl + "|" + r.it.k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: C.card, border: "1px solid " + C.border, borderRadius: 10, padding: "8px 12px", marginBottom: 6 }}>
              <div style={{ fontSize: 12, color: C.text }}><b>{p.name}{p.dim ? " " + p.dim : ""}</b><div style={{ color: C.textMuted }}>{r.name} : {r.it.d} · {money(r.it.p)}</div></div>
              <button onClick={() => setIgnore(p, r, false)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid " + C.accent, background: "transparent", color: C.accent, fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>↩ Rétablir</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
