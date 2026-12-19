import { useEffect, useMemo, useState } from "react";
import { dimFromDesc } from "./SupplierRefs";
import { leadSizes } from "./sizeGuard";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
const DEFAULT_CAT = "NOUVEAUX ITEMS";

// Catégorie proposée pour un item fournisseur: celle déduite (it.sg) si elle existe dans le catalogue, sinon « NOUVEAUX ITEMS »
export const suggestCategory = (it, categories) => (it && it.sg && categories.includes(it.sg) ? it.sg : DEFAULT_CAT);

// Lie l'item fournisseur au produit créé (pour qu'il apparaisse relié et alimente les écarts de coût)
export async function linkSupplierItem(slug, it, prod) {
  try {
    await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "linkMatch", slug, k: it.k, code: prod.code, name: prod.name }) });
  } catch (e) { /* le produit est créé; le lien se refera à la prochaine normalisation */ }
}

// Tous les items de tous les fournisseurs (chargés une fois, gardés en mémoire)
let ALL_CACHE = null;
export function useAllSupplierItems(active) {
  const [rows, setRows] = useState(ALL_CACHE);
  useEffect(() => {
    if (!active || ALL_CACHE) { if (ALL_CACHE && !rows) setRows(ALL_CACHE); return; }
    let dead = false;
    (async () => {
      try {
        const getJson = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); // panne: rien n'est gardé, on réessaie plus tard
        const sup = await getJson("/api/receipts-data?suppliers=1");
        const parts = await Promise.all(Object.keys(sup).map((sl) =>
          getJson("/api/receipts-data?items=" + encodeURIComponent(sl)).then((d) => (Array.isArray(d) ? d : []).map((it) => ({ it, sl, name: (sup[sl] || {}).name || sl })))
        ));
        ALL_CACHE = parts.flat().filter((r) => r.it && r.it.p > 0);
        if (!dead) setRows(ALL_CACHE);
      } catch (e) { if (!dead) setRows([]); }
    })();
    return () => { dead = true; };
  }, [active]); // eslint-disable-line
  return rows;
}

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, " ").replace(/[^a-z0-9/.]+/g, " ");
const STOP = new Set(["de", "du", "des", "la", "le", "les", "en", "et", "po", "pouce", "pouces", "pc", "x", "a", "au", "avec", "pour", "un", "une"]);
const words = (s) => norm(s).split(/\s+/).filter((w) => w && !STOP.has(w));

// Les 3 meilleurs items fournisseurs pour un texte de facture (mots en commun + même diamètre de tête)
export function suggestFromSuppliers(note, rows, max = 3) {
  const nw = words(note);
  if (!nw.length || !rows) return [];
  const ns = leadSizes(note);
  const scored = [];
  for (const r of rows) {
    const it = r.it;
    if (ns) { const is = leadSizes(it.d); if (is && !is.includes(ns[0])) continue; } // diamètre différent
    const hay = new Set(words([it.s, it.d, it.sd].filter(Boolean).join(" ")));
    let hit = 0;
    for (const w of nw) if (hay.has(w)) hit++;
    const score = hit / nw.length;
    if (score >= 0.5 && hit >= 1) scored.push({ r, score });
  }
  scored.sort((a, b) => b.score - a.score || (b.r.it.dt > a.r.it.dt ? 1 : -1));
  const seen = new Set(), out = [];
  for (const { r } of scored) { // un seul item par produit (même nom standard / même code)
    const key = r.it.sc ? "c" + r.it.sc : norm(r.it.s || r.it.d);
    if (seen.has(key)) continue; seen.add(key); out.push(r);
    if (out.length >= max) break;
  }
  return out;
}

// Fonction 2: propositions du catalogue fournisseur sous un item « à confirmer » d'une facture
export function SupplierSuggest({ C, note, rows, products, categories, onCreateProduct, onPick }) {
  const list = useMemo(() => suggestFromSuppliers(note, rows), [note, rows]);
  const [busy, setBusy] = useState(false);
  if (rows === null) return <div style={{ fontSize: 12, color: C.textMuted, marginTop: 10 }}>Recherche chez tes fournisseurs…</div>;
  if (!list.length) return <div style={{ fontSize: 12, color: C.textMuted, marginTop: 10 }}>Aucune proposition chez tes fournisseurs.</div>;
  const choose = async (r) => {
    const it = r.it;
    const existing = it.sc && products[String(it.sc)];
    if (existing) { // déjà dans ton catalogue: une seule confirmation (la proposition vient d'un fournisseur)
      if (!window.confirm("Ajouter « " + (existing.name || it.s || it.d) + " » (#" + it.sc + ") à la facture ?")) return;
      onPick(String(it.sc)); return;
    }
    const category = suggestCategory(it, categories);
    const name = String(it.s || it.d || "").trim();
    if (!window.confirm("Ajouter « " + name + " » à ton catalogue (coût " + money(it.p) + ", catégorie " + category + ") et à la facture ?")) return;
    setBusy(true);
    const prod = onCreateProduct({ name, dim: dimFromDesc(it.d), category, cost: it.p });
    if (!prod) { setBusy(false); window.alert("Impossible de créer le produit."); return; }
    await linkSupplierItem(r.sl, it, prod);
    setBusy(false);
    onPick(String(prod.code), prod);
  };
  return (
    <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px dashed " + C.border }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 6 }}>💡 Proposé par tes fournisseurs</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {list.map((r) => {
          const inCat = r.it.sc && products[String(r.it.sc)];
          return (
            <button key={r.sl + r.it.k} disabled={busy} onClick={() => choose(r)} style={{ textAlign: "left", padding: "10px 12px", borderRadius: 8, border: "1px solid " + C.border, background: C.inputBg, color: C.text, cursor: "pointer", fontFamily: "inherit" }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{r.it.s || r.it.d}</div>
              <div style={{ fontSize: 11, color: C.textMuted }}>{r.name} · {money(r.it.p)}{r.it.u ? " /" + r.it.u : ""} · {inCat ? "déjà dans ton catalogue (#" + r.it.sc + ")" : "ajouter au catalogue"}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Fonction 1: fiche « Ajouter à mon catalogue » depuis un item du catalogue fournisseurs
export function AddToCatalogModal({ C, item, slug, categories, onCreateProduct, onClose, onCreated }) {
  const [f, setF] = useState({ name: String(item.s || item.d || ""), dim: dimFromDesc(item.d), category: suggestCategory(item, categories), cost: String(item.p) });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const inp = { display: "block", width: "100%", boxSizing: "border-box", marginTop: 2, padding: "10px 12px", borderRadius: 8, border: "1px solid " + C.border, background: C.inputBg, color: C.text, fontSize: 16, fontFamily: "inherit" };
  const submit = async () => {
    setErr("");
    const cost = parseFloat(String(f.cost).replace(",", "."));
    if (!f.name.trim()) return setErr("Le nom est requis.");
    if (!(cost > 0)) return setErr("Coût invalide.");
    setBusy(true);
    const prod = onCreateProduct({ name: f.name, dim: f.dim, category: f.category, cost });
    if (!prod) { setBusy(false); return setErr("Impossible de créer le produit."); }
    await linkSupplierItem(slug, item, prod);
    setBusy(false);
    onCreated && onCreated(prod);
  };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.card, color: C.text, borderRadius: 12, padding: 16, width: "100%", maxWidth: 420, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 2 }}>➕ Ajouter à mon catalogue</div>
        <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 12 }}>Chez le fournisseur : {item.d}{item.c ? " (code " + item.c + ")" : ""}</div>
        <label style={{ display: "block", fontSize: 12, color: C.textMuted, marginBottom: 10 }}>Nom
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} style={inp} />
        </label>
        <label style={{ display: "block", fontSize: 12, color: C.textMuted, marginBottom: 10 }}>Dimension
          <input value={f.dim} onChange={(e) => setF({ ...f, dim: e.target.value })} style={inp} />
        </label>
        <label style={{ display: "block", fontSize: 12, color: C.textMuted, marginBottom: 10 }}>Coût ($) — dernier prix payé
          <input type="number" step="0.01" inputMode="decimal" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} style={inp} />
        </label>
        <label style={{ display: "block", fontSize: 12, color: C.textMuted, marginBottom: 12 }}>Catégorie (le prix de vente se calcule avec sa marge)
          <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} style={inp}>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        {err && <div style={{ fontSize: 13, color: "#dc2626", marginBottom: 8 }}>{err}</div>}
        <div style={{ display: "flex", gap: 8 }}>
          <button disabled={busy} onClick={submit} style={{ flex: 1, padding: "12px", borderRadius: 8, border: "none", background: C.accent, color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>{busy ? "…" : "Ajouter"}</button>
          <button onClick={onClose} style={{ padding: "12px 16px", borderRadius: 8, border: "1px solid " + C.border, background: "transparent", color: C.textMuted, fontSize: 14, cursor: "pointer" }}>Annuler</button>
        </div>
      </div>
    </div>
  );
}
