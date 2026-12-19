import { sizeOk, leadSizes } from "./sizeGuard";
import { HdTrial } from "./hdRef";
import { useEffect, useMemo, useState } from "react";
import { EmailPdfs } from "./PdfPages";
import { AddToCatalogModal } from "./SupplierToCatalog";
import { findSavings, SAV_PCT } from "./savings";
import { ProdIcon } from "./productIcons";
import { openProductSheet, openSupplierSheet } from "./sheetBus";
import PriceTable from "./PriceTable";

// Retire les faux liens au catalogue (diamètre différent) en attendant le nettoyage automatique
const cleanItems = (arr, catalog) => arr.map((it) => (it.sc && catalog[String(it.sc)] && !sizeOk(it.d, catalog[String(it.sc)]) ? { ...it, sc: null, s: null, sd: "" } : it));
// Diamètre (en pouces) d'un item: le premier nombre de la ligne fournisseur
const FR = { 0.125: "1/8", 0.25: "1/4", 0.375: "3/8", 0.5: "1/2", 0.625: "5/8", 0.75: "3/4", 0.875: "7/8" };
const fmtSize = (n) => { const w = Math.floor(n + 1e-6), f = Math.round((n - w) * 1000) / 1000; const fr = FR[f]; return (w ? w : "") + (w && fr ? " " : "") + (fr || "") + (f && !fr ? String(f).slice(1) : ""); };
const sizeOf = (it) => { const l = leadSizes(it.d); return l ? l[0] : null; };
const sizeLabel = (it) => { const n = sizeOf(it); return n == null ? "" : fmtSize(n) + '"'; };
const slugOf = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "inconnu";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });

// Catalogue des items facturés par les fournisseurs (lu depuis les factures PDF importées)
export default function CatalogueFournisseurs({ C, catalog = {}, onUpdateCost, onCreateProduct, categories = [], qExt, onQExt }) {
  const [suppliers, setSuppliers] = useState(null);
  const [slug, setSlug] = useState("");
  const [items, setItems] = useState(null);
  const [qLocal, setQLocal] = useState("");
  const q = qExt !== undefined ? qExt : qLocal; // qExt: recherche partagée avec l'onglet Catalogue
  const setQ = onQExt || setQLocal;
  const [open, setOpen] = useState("");
  const [byInvoice, setByInvoice] = useState({});
  const [viewId, setViewId] = useState("");
  const [mode, setMode] = useState(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mode") === "econ" ? "econ" : "fournisseur"));
  const [allItems, setAllItems] = useState(null);
  const [addFor, setAddFor] = useState(null); // { it, sl } item fournisseur à ajouter au catalogue interne
  const [applied, setApplied] = useState({});
  const [cat, setCat] = useState("");
  const [dia, setDia] = useState("");
  const [sortBy, setSortBy] = useState("nom");

  useEffect(() => {
    fetch("/api/receipts-data?suppliers=1")
      .then((r) => r.json())
      .then((d) => {
        setSuppliers(d || {});
        const first = Object.keys(d || {})[0];
        if (first) setSlug(first);
      })
      .catch(() => setSuppliers({}));
  }, []);

  useEffect(() => {
    fetch("/api/receipts-data")
      .then((r) => r.json())
      .then((list) => {
        const m = {};
        (Array.isArray(list) ? list : []).forEach((r) => {
          if (r.gmailMessageId && r.invoiceNumber) m[slugOf(r.supplier) + "|" + String(r.invoiceNumber).trim()] = r.id;
        });
        setByInvoice(m);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (mode === "fournisseur" || !suppliers || allItems) return;
    Promise.all(
      Object.keys(suppliers).map((sl) =>
        fetch("/api/receipts-data?items=" + encodeURIComponent(sl)).then((r) => r.json()).then((d) => cleanItems(Array.isArray(d) ? d : [], catalog).map((it) => ({ ...it, _sl: sl }))).catch(() => [])
      )
    ).then((parts) => setAllItems(parts.flat()));
  }, [mode, suppliers, allItems]);

  useEffect(() => {
    if (!slug) return;
    setItems(null);
    setOpen("");
    setCat("");
    setDia("");
    fetch("/api/receipts-data?items=" + encodeURIComponent(slug))
      .then((r) => r.json())
      .then((d) => setItems(cleanItems(Array.isArray(d) ? d : [], catalog)))
      .catch(() => setItems([]));
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const matches = (it, words) => {
    if (cat && it.sg !== cat) return false;
    if (dia && sizeLabel(it) !== dia) return false;
    if (!words.length) return true;
    const hay = norm((it.s || "") + " " + (it.d || "") + " " + (it.c || "") + " " + (it.sg || ""));
    return words.every((w) => hay.includes(w)); // chaque mot doit s'y trouver, accents et ordre ignorés
  };
  const title = (it) => it.s || it.d || it.c;

  const shown = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    const list = (items || []).filter((it) => matches(it, words));
    const byName = (a, b) => title(a).localeCompare(title(b), "fr");
    const byDia = (a, b) => ((sizeOf(a) ?? 99) - (sizeOf(b) ?? 99)) || byName(a, b);
    return [...list].sort(sortBy === "diam" ? byDia : byName).slice(0, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, cat, dia, sortBy]);

  // Vue « tous les fournisseurs »: un produit standard, les prix de chaque fournisseur côte à côte
  const grouped = useMemo(() => {
    if (!allItems) return null;
    const words = norm(q).split(/\s+/).filter(Boolean);
    const m = new Map();
    for (const it of allItems) {
      if (!matches(it, words)) continue;
      const key = it.sc ? "c" + it.sc : "s:" + norm(it.s || it.d);
      const g = m.get(key) || { key, name: title(it), desc: it.sd || "", cat: it.sg || "", rows: [] };
      g.rows.push(it);
      m.set(key, g);
    }
    const out = [...m.values()];
    out.forEach((g) => g.rows.sort((a, b) => a.p - b.p));
    const gs = (g) => { for (const r of g.rows) { const n = sizeOf(r); if (n != null) return n; } return 99; };
    const cmp = sortBy === "diam"
      ? (a, b) => (gs(a) - gs(b)) || a.name.localeCompare(b.name, "fr")
      : (a, b) => (b.rows.length - a.rows.length) || a.name.localeCompare(b.name, "fr");
    return out.sort(cmp).slice(0, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allItems, q, cat, dia, sortBy]);

  // Hausses / baisses: dernier prix payé comparé à la moyenne des 3 achats précédents (au moins 8 % d'écart, dans les 6 derniers mois)
  const changes = useMemo(() => {
    if (!allItems) return null;
    const limit = new Date(Date.now() - 183 * 86400000).toISOString().slice(0, 10);
    const out = [];
    for (const it of allItems) {
      const h = it.h || [];
      if (h.length < 2 || !h[0] || h[0][0] < limit) continue;
      const prev = h.slice(1, 4).map((x) => x[1]).filter((x) => x > 0);
      if (!prev.length || !(h[0][1] > 0)) continue;
      const base = prev.reduce((a, b) => a + b, 0) / prev.length;
      const pct = (h[0][1] - base) / base;
      if (Math.abs(pct) >= 0.08) out.push({ it, base, last: h[0][1], date: h[0][0], pct });
    }
    return out.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 200);
  }, [allItems]);

  // Coûts du catalogue Plomberie Révolution vs dernier prix payé (items reconnus par la normalisation)
  const costDiffs = useMemo(() => {
    if (!allItems) return null;
    const best = new Map();
    for (const it of allItems) {
      if (!it.sc || !(it.p > 0)) continue;
      const cur = best.get(String(it.sc));
      if (!cur || it.dt > cur.dt) best.set(String(it.sc), it);
    }
    const out = [];
    for (const [code, it] of best) {
      const p = catalog[code];
      if (!p || !(p.cost > 0)) continue;
      const pct = (it.p - p.cost) / p.cost;
      if (Math.abs(pct) >= 0.05) out.push({ code, p, it, pct });
    }
    return out.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 200);
  }, [allItems, catalog]);

  // Économies possibles: achats récents plus chers (≥ 10 %) que chez un autre fournisseur ou que le coût du catalogue
  const savings = useMemo(() => {
    if (!allItems || !suppliers) return null;
    return findSavings(allItems.map((it) => ({ ...it, _name: (suppliers[it._sl] || {}).name || it._sl })), catalog);
  }, [allItems, suppliers, catalog]);

  const savCard = (r) => (
    <div key={r.code + "|" + r.sl} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{r.name} {r.cat ? <span style={{ fontSize: 11, color: C.textMuted }}>· {r.cat}</span> : null}</div>
      <div style={{ fontSize: 13, color: C.text, margin: "4px 0 2px" }}>
        Payé <b>{money(r.it.p)}</b> chez {r.supName} le {r.it.dt}{r.qty ? " (qté " + r.qty + ")" : ""}
      </div>
      {r.best && (
        <div style={{ fontSize: 12, color: C.textMuted }}>
          Chez {r.best._name}: <b style={{ color: C.text }}>{money(r.best.p)}</b> ({r.best.dt}) <span style={{ color: "#dc2626", fontWeight: 700 }}>+{Math.round(r.vsSup * 100)} %</span>
        </div>
      )}
      {r.vsCat != null && (
        <div style={{ fontSize: 12, color: C.textMuted }}>
          Coût du catalogue: <b style={{ color: C.text }}>{money(r.cost)}</b> <span style={{ color: "#dc2626", fontWeight: 700 }}>+{Math.round(r.vsCat * 100)} %</span>
        </div>
      )}
      {r.save > 0 && !r.suspect && <div style={{ fontSize: 12, color: "#16a34a", fontWeight: 700, marginTop: 2 }}>≈ {money(r.save)} d'économie sur cet achat</div>}
      {r.suspect && <div style={{ fontSize: 12, color: "#d97706", marginTop: 2 }}>⚠️ Écart énorme: vérifie l'unité (pièce, boîte, pied) ou le lien avec le catalogue.</div>}
    </div>
  );

  // Home Depot: tes vrais prix payés chez eux, comparés au coût de ton catalogue quand l'item est reconnu
  const hdItems = useMemo(() => {
    if (!allItems || !suppliers) return null;
    const isHd = (sl) => /home-?depot|homedepot/.test(sl) || /home\s*depot/i.test((suppliers[sl] || {}).name || "");
    const q2 = norm(q).split(/\s+/).filter(Boolean);
    return allItems.filter((it) => isHd(it._sl) && matches(it, q2)).sort((a, b) => title(a).localeCompare(title(b), "fr")).slice(0, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allItems, suppliers, q]);

  const dias = useMemo(() => {
    const src = (mode === "tous" ? allItems : items) || [];
    const m = new Map();
    src.forEach((it) => { const n = sizeOf(it); if (n != null) m.set(n, (m.get(n) || 0) + 1); });
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([n]) => fmtSize(n) + '"');
  }, [items, allItems, mode]);

  const cats = useMemo(() => {
    const src = mode === "tous" ? allItems : items;
    const m = {};
    (src || []).forEach((it) => { if (it.sg) m[it.sg] = (m[it.sg] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [items, allItems, mode]);

  const chip = (active) => ({
    padding: "8px 12px", borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: "pointer",
    border: `1px solid ${active ? C.accent : C.border}`, background: active ? C.accent : "transparent", color: active ? "#fff" : C.text,
  });

  const costCard = (d) => (
        <div key={d.code} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{d.p.name}{d.p.dim ? " " + d.p.dim : ""} <span style={{ fontSize: 11, color: C.textMuted }}>· {d.p.category}</span></div>
          <div style={{ fontSize: 12, color: C.textMuted, margin: "2px 0 6px" }}>
            Dernier prix payé chez {(suppliers[d.it._sl] || {}).name} le {d.it.dt} ({d.it.d})
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div style={{ fontSize: 13, color: C.text }}>
              Coût catalogue {money(d.p.cost)} → <b>{money(d.it.p)}</b>{" "}
              <span style={{ color: d.pct > 0 ? "#dc2626" : "#16a34a", fontWeight: 700 }}>({d.pct > 0 ? "+" : ""}{(d.pct * 100).toFixed(0)} %)</span>
            </div>
            {applied[d.code] ? (
              <span style={{ fontSize: 12, color: "#16a34a", fontWeight: 700 }}>✅ Mis à jour (vente {money(applied[d.code].sell)})</span>
            ) : (
              <button
                onClick={() => {
                  if (!onUpdateCost) return;
                  if (!window.confirm("Mettre le coût de « " + d.p.name + " » à " + money(d.it.p) + " ? Le prix de vente sera recalculé avec ta marge actuelle.")) return;
                  const r = onUpdateCost(d.code, d.it.p);
                  if (r) setApplied((a) => ({ ...a, [d.code]: r }));
                }}
                style={{ padding: "8px 10px", borderRadius: 8, border: "none", background: C.accent, color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
              >
                Mettre à jour
              </button>
            )}
          </div>
        </div>
  );

  // Bouton « Ajouter à mon catalogue » (seulement pour un item pas encore relié à un produit)
  const addBtn = (it, sl) => (!it.sc && onCreateProduct ? (
    <button onClick={(e) => { e.stopPropagation(); setAddFor({ it, sl }); }} style={{ marginTop: 6, padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.accent}`, background: "transparent", color: C.accent, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>➕ Ajouter à mon catalogue</button>
  ) : null);
  const onAdded = (prod) => {
    const { it, sl } = addFor;
    const mark = (x) => (x.k === it.k ? { ...x, sc: prod.code, s: prod.name, sd: "", man: true } : x);
    setItems((arr) => (arr && sl === slug ? arr.map(mark) : arr));
    setAllItems((arr) => (arr ? arr.map((x) => (x._sl === sl ? mark(x) : x)) : arr));
    setAddFor(null);
  };

  if (suppliers === null) return <div style={{ color: C.textMuted, fontSize: 13, padding: 12 }}>Chargement…</div>;
  const slugs = Object.keys(suppliers);
  if (!slugs.length) {
  return (
      <div style={{ color: C.textMuted, fontSize: 13, padding: 16, textAlign: "center" }}>
        Le catalogue est vide pour l'instant. Il se remplit avec les factures PDF importées par courriel.
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        {[["fournisseur", "Par fournisseur"], ["tous", "Comparer"], ["tableau", "📊 Tableau"], ["econ", "💸 Économies"], ["hausses", "📈 Prix"], ["couts", "💲 Coûts"], ["hd", "🏠 Home Depot"]].map(([id, label]) => (
          <button key={id} onClick={() => setMode(id)} style={{ ...chip(mode === id), flex: "1 1 30%", padding: "8px 6px", fontSize: 12 }}>{label}</button>
        ))}
      </div>
      {mode === "fournisseur" && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {slugs.map((s) => (
          <button key={s} onClick={() => setSlug(s)} style={chip(s === slug)}>
            {suppliers[s].name} ({suppliers[s].count})
          </button>
        ))}
      </div>}
      {(mode === "fournisseur" || mode === "tous") && cats.length > 1 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 6 }}>
          {[["", "Toutes"], ...cats.map(([c]) => [c, c])].map(([c, label]) => (
            <button key={c || "all"} onClick={() => setCat(c)} style={{ ...chip(cat === c), padding: "5px 10px", fontSize: 12, whiteSpace: "nowrap", flexShrink: 0 }}>{label}</button>
          ))}
        </div>
      )}
      {(mode === "fournisseur" || mode === "tous") && dias.length > 1 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6, marginBottom: 6, alignItems: "center" }}>
          <button onClick={() => setSortBy(sortBy === "diam" ? "nom" : "diam")} style={{ ...chip(sortBy === "diam"), padding: "5px 10px", fontSize: 12, whiteSpace: "nowrap", flexShrink: 0 }}>↕ Trier par diamètre</button>
          {[["", "Tous diamètres"], ...dias.map((d) => [d, d])].map(([d, label]) => (
            <button key={d || "all"} onClick={() => setDia(d)} style={{ ...chip(dia === d), padding: "5px 10px", fontSize: 12, whiteSpace: "nowrap", flexShrink: 0 }}>{label}</button>
          ))}
        </div>
      )}
      {qExt === undefined && (mode === "fournisseur" || mode === "tous" || mode === "hd" || mode === "tableau") && <form onSubmit={(e) => { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); }} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="🔍 Chercher un item ou un code…"
          style={{ flex: 1, minWidth: 0, boxSizing: "border-box", padding: "12px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 16 }}
        />
        <button type="submit" style={{ padding: "0 14px", borderRadius: 10, border: "none", background: C.accent, color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>Chercher</button>
        {q && <button type="button" onClick={() => setQ("")} style={{ padding: "0 12px", borderRadius: 10, border: `1px solid ${C.border}`, background: "transparent", color: C.text, fontSize: 15, cursor: "pointer" }}>✕</button>}
      </form>}
      {mode === "fournisseur" && items && <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>{q.trim() ? shown.length + " résultat(s) pour « " + q.trim() + " » sur " + items.length + " items" : items.length + " items"}</div>}
      {mode === "fournisseur" && items === null && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement…</div>}
      {mode === "fournisseur" && items && !shown.length && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucun item.</div>}
      {mode === "fournisseur" && shown.map((it) => (
        <div key={it.k} onClick={() => setOpen(open === it.k ? "" : it.k)} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6, cursor: "pointer" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div onClick={(e) => { e.stopPropagation(); openSupplierSheet(slug, it, (suppliers[slug] || {}).name); }} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, fontWeight: 600, color: C.text }}><ProdIcon name={it.s || it.d} category={it.sg} size={32} /><span style={{ textDecoration: "underline dotted" }}>{title(it)}</span></div>
              {it.d && <div style={{ fontSize: 12, color: C.textMuted }}>Nom chez {((suppliers[slug] || {}).name || "").toUpperCase()} : {it.d}{it.c ? " (code " + it.c + ")" : ""}</div>}
              {it.sd && <div style={{ fontSize: 12, color: C.textMuted, fontStyle: "italic" }}>{it.sd}</div>}
              <div style={{ fontSize: 12, color: C.textMuted }}>
                {it.c ? "Code " + it.c + " · " : ""}acheté {it.n}× · dernier achat {it.dt}
              </div>
              {addBtn(it, slug)}
            </div>
            <div style={{ fontSize: 15, fontWeight: 700, color: C.text, whiteSpace: "nowrap" }}>
              {money(it.p)}{it.u ? <span style={{ fontSize: 11, color: C.textMuted }}> /{it.u}</span> : null}
            </div>
          </div>
          {open === it.k && (
            <div style={{ marginTop: 8, borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
              {(it.h || []).map((h, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.textMuted, padding: "2px 0" }}>
                  <span>
                    {h[0]}{h[3] ? " · fact. " + h[3] : ""}
                    {byInvoice[slug + "|" + String(h[3]).trim()] && (
                      <button
                        onClick={(e) => { e.stopPropagation(); setViewId(byInvoice[slug + "|" + String(h[3]).trim()]); }}
                        style={{ marginLeft: 8, background: "none", border: `1px solid ${C.accent}`, borderRadius: 6, color: C.accent, fontSize: 12, fontWeight: 600, padding: "3px 8px", cursor: "pointer" }}
                      >
                        📄 Voir la facture
                      </button>
                    )}
                  </span>
                  <span>{h[2]} × {money(h[1])}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      {mode === "tous" && grouped === null && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement de tous les fournisseurs…</div>}
      {mode === "tous" && grouped && !grouped.length && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucun produit.</div>}
      {mode === "tous" && grouped && grouped.map((g) => (
        <div key={g.key} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6 }}>
          <div onClick={() => (g.key[0] === "c" ? openProductSheet(g.key.slice(1)) : g.rows[0] && openSupplierSheet(g.rows[0]._sl, g.rows[0], (suppliers[g.rows[0]._sl] || {}).name))} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, fontWeight: 700, color: C.text, cursor: "pointer" }}><ProdIcon name={g.name} category={g.rows[0] && g.rows[0].sg} size={32} /><span style={{ textDecoration: "underline dotted" }}>{g.name}</span></div>
          {g.desc && <div style={{ fontSize: 12, color: C.textMuted, fontStyle: "italic" }}>{g.desc}</div>}
          {g.key[0] === "c" && <div style={{ fontSize: 11, color: C.accent }}>Dans ton catalogue Plomberie Révolution</div>}
          <div style={{ marginTop: 6 }}>
            {g.rows.map((it, i) => (
              <div key={it._sl + it.k} style={{ padding: "5px 0", borderTop: i ? `1px solid ${C.border}` : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: C.text }}>
                  <b>{(suppliers[it._sl] || {}).name || it._sl}{i === 0 && g.rows.length > 1 ? " ✅" : ""}</b>
                  <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{money(it.p)}{it.u ? " /" + it.u : ""}</span>
                </div>
                <div style={{ fontSize: 12, color: C.textMuted }}>
                  Nom chez {((suppliers[it._sl] || {}).name || it._sl).toUpperCase()} : {it.d}{it.c ? " (code " + it.c + ")" : ""} · dernier achat {it.dt}
                </div>
                {addBtn(it, it._sl)}
              </div>
            ))}
          </div>
        </div>
      ))}
      {mode === "tableau" && <PriceTable C={C} q={q} allItems={allItems} suppliers={suppliers} catalog={catalog} />}
      {mode === "hd" && <HdTrial C={C} catalog={catalog} />}
      {mode === "hd" && hdItems === null && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement…</div>}
      {mode === "hd" && hdItems && !hdItems.length && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucun achat Home Depot trouvé pour l'instant. Les factures de Home Depot reçues par courriel (PDF) s'ajoutent ici automatiquement.</div>}
      {mode === "hd" && hdItems && hdItems.map((it) => {
        const cat = it.sc ? catalog[String(it.sc)] : null;
        const pct = cat && cat.cost > 0 ? (it.p - cat.cost) / cat.cost : null;
        return (
          <div key={it._sl + it.k} onClick={() => setOpen(open === it.k ? "" : it.k)} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6, cursor: "pointer" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{title(it)}</div>
                {it.d && <div style={{ fontSize: 12, color: C.textMuted }}>Nom chez Home Depot : {it.d}{it.c ? " (code " + it.c + ")" : ""}</div>}
                <div style={{ fontSize: 12, color: C.textMuted }}>acheté {it.n}× · dernier achat {it.dt}</div>
                {addBtn(it, it._sl)}
                {cat && <div style={{ fontSize: 12, color: C.text }}>Ton catalogue : {cat.name}{cat.dim ? " " + cat.dim : ""} — coût {money(cat.cost)}{pct !== null ? <b style={{ color: pct > 0 ? "#16a34a" : "#dc2626" }}> · Home Depot {pct > 0 ? "+" : ""}{(pct * 100).toFixed(0)} %</b> : null}</div>}
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: C.text, whiteSpace: "nowrap" }}>{money(it.p)}{it.u ? " /" + it.u : ""}</div>
            </div>
            {open === it.k && (
              <div style={{ marginTop: 8, borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
                {(it.h || []).map((h, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.textMuted, padding: "2px 0" }}>
                    <span>{h[0]}{h[3] ? " · fact. " + h[3] : ""}</span><span>{h[2]} × {money(h[1])}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {mode === "hausses" && changes === null && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement…</div>}
      {mode === "hausses" && changes && !changes.length && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucune variation de prix de 8 % ou plus dans les 6 derniers mois.</div>}
      {mode === "hausses" && changes && changes.map((c) => (
        <div key={c.it._sl + c.it.k} style={{ background: C.card, border: `1px solid ${c.pct > 0 ? "#dc2626" : "#16a34a"}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{title(c.it)}</div>
              <div style={{ fontSize: 12, color: C.textMuted }}>{(suppliers[c.it._sl] || {}).name} · dernier achat {c.date}</div>
            </div>
            <div style={{ textAlign: "right", whiteSpace: "nowrap" }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: c.pct > 0 ? "#dc2626" : "#16a34a" }}>{c.pct > 0 ? "▲ +" : "▼ "}{(c.pct * 100).toFixed(0)} %</div>
              <div style={{ fontSize: 12, color: C.textMuted }}>{money(c.base)} → {money(c.last)}</div>
            </div>
          </div>
        </div>
      ))}
      {mode === "hausses" && changes && <div style={{ fontSize: 11, color: C.textMuted, marginTop: 6 }}>Dernier prix payé comparé à la moyenne des 3 achats précédents. Vérifie l'unité (pièce, boîte, pied) avant de t'inquiéter.</div>}

      {mode === "econ" && savings === null && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement…</div>}
      {mode === "econ" && savings && !savings.length && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucun achat des 6 derniers mois n'est {Math.round(SAV_PCT * 100)} % ou plus plus cher qu'ailleurs ou que ton catalogue (ou la normalisation des noms n'est pas terminée).</div>}
      {mode === "econ" && savings && savings.length > 0 && (() => {
        const ok = savings.filter((r) => !r.suspect), odd = savings.filter((r) => r.suspect);
        const total = ok.reduce((a, r) => a + r.save, 0);
        return (
          <div>
            <div style={{ background: "rgba(22,163,74,0.12)", border: "1px solid #16a34a", borderRadius: 10, padding: "8px 12px", marginBottom: 10, fontSize: 13, color: C.text }}>
              💸 <b>{ok.length}</b> achat(s) trop cher(s) dans les 6 derniers mois{total > 0 ? <> · économie possible ≈ <b>{money(total)}</b></> : null}
            </div>
            {ok.map(savCard)}
            {odd.length > 0 && <div style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: "12px 0 6px" }}>À vérifier ({odd.length})</div>}
            {odd.map(savCard)}
            <div style={{ fontSize: 11, color: C.textMuted, marginTop: 6 }}>Compare le dernier achat de chaque fournisseur (12 mois) pour un même produit du catalogue. L'estimation = écart × quantité du dernier achat. Une notification est envoyée chaque matin quand un nouvel écart apparaît (autres fournisseurs seulement).</div>
          </div>
        );
      })()}
      {mode === "couts" && costDiffs === null && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement…</div>}
      {mode === "couts" && costDiffs && !costDiffs.length && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucun écart de 5 % ou plus entre ton catalogue et les derniers prix payés (ou la normalisation des noms n'est pas terminée).</div>}
      {mode === "couts" && costDiffs && costDiffs.length > 0 && [
        ["bas", "⚠️ Coût trop bas", "Ton catalogue est plus bas que le dernier prix payé : tu vends peut-être à perte ou à marge réduite.", costDiffs.filter((d) => d.pct > 0)],
        ["haut", "💡 Coût trop haut", "Ton catalogue est plus haut que le dernier prix payé : tes prix de vente sont peut-être trop élevés.", costDiffs.filter((d) => d.pct < 0)],
      ].map(([id, title2, hint, list]) => list.length > 0 && (
        <div key={id} style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: "8px 0 2px" }}>{title2} ({list.length})</div>
          <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 6 }}>{hint}</div>
          {list.map(costCard)}
        </div>
      ))}
      {mode === "couts" && costDiffs && <div style={{ fontSize: 11, color: C.textMuted, marginTop: 6 }}>Chaque mise à jour demande ta confirmation. Vérifie que l'unité est la même (pièce vs boîte vs pied) avant d'appliquer.</div>}
      {mode === "fournisseur" && shown.length === 300 && <div style={{ fontSize: 12, color: C.textMuted, textAlign: "center" }}>300 premiers résultats — précise ta recherche.</div>}
      {viewId && (
        <div style={{ position: "fixed", inset: 0, zIndex: 300, background: C.card, display: "flex", flexDirection: "column", paddingTop: "env(safe-area-inset-top, 0px)" }}>
          <div style={{ flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: 8, background: "#f1f5f9" }}>
            <EmailPdfs C={C} receiptId={viewId} />
          </div>
          <div style={{ padding: "10px 12px", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)", borderTop: `1px solid ${C.border}` }}>
            <button onClick={() => setViewId("")} style={{ width: "100%", background: "#475569", border: "none", borderRadius: 10, color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", padding: "14px 10px" }}>← Retour</button>
          </div>
        </div>
      )}
      {addFor && <AddToCatalogModal C={C} item={addFor.it} slug={addFor.sl} categories={categories} onCreateProduct={onCreateProduct} onClose={() => setAddFor(null)} onCreated={onAdded} />}
    </div>
  );
}
