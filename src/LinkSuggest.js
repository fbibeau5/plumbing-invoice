import React, { useMemo, useState } from "react";
import { useAllSupplierItems } from "./SupplierToCatalog";
import { leadOk, ruleOk } from "./sizeGuard";
import { searchSupplierRows } from "./CatalogSections";

// Fiche d'un produit sans achat fournisseur relié: propose les items fournisseurs non reliés qui lui ressemblent
// (mots du nom, préfixes acceptés: « auto » = « automatique »; même diamètre). Rien n'est relié sans un toucher.
const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9/.]+/g, " ");
const STOP = new Set(["de", "du", "des", "la", "le", "les", "en", "et", "po", "pouce", "pouces", "pc", "x", "a", "au", "avec", "pour", "un", "une", "custom"]);
const words = (s) => norm(s).split(/\s+/).filter((w) => w && !STOP.has(w));
const MAT = [[/ABS/, "abs"], [/PVC/, "pvc"], [/UPONOR/, "uponor"], [/PROPRESS/, "propress"], [/FONTE/, "fonte"], [/BNQ/, "bnq"]];

function same(w, h) {
  if (w === h) return true;
  if (/^\d/.test(w) || /^\d/.test(h)) return false; // nombres: égalité stricte
  return Math.min(w.length, h.length) >= 4 && (h.startsWith(w) || w.startsWith(h));
}

export function linkCandidates(product, rows, max = 5) {
  if (!product || !rows) return [];
  const nw = words(product.name).filter((w) => !/^\d+(\.\d+)?$/.test(w) || /^(45|90|22\.5)$/.test(w)); // les diamètres sont vérifiés par leadOk
  if (!nw.length) return [];
  const label = String(product.name || "") + " " + String(product.category || "") + " " + String(product.dim || "");
  const mat = (MAT.find(([re]) => re.test(label.toUpperCase())) || [])[1];
  const code = String(product.code);
  const scored = [];
  for (const r of rows) {
    const it = r.it;
    if (it.sc || (it.bad || []).includes(code)) continue; // déjà relié ailleurs, ou refusé à la main pour ce produit
    if (!leadOk(it.d, product) || !ruleOk(it.d, product, r.sl)) continue;
    const hayText = [it.s, it.d, it.sd].filter(Boolean).join(" ");
    const hay = words(hayText);
    let hit = 0;
    for (const w of nw) if (hay.some((h) => same(w, h))) hit++;
    const score = hit / nw.length;
    if (hit < 1 || score < 0.5) continue;
    if (mat && !hay.includes(mat) && /abs|pvc|uponor|propress|fonte|bnq|pex|cuivre|copper/.test(norm(hayText))) continue; // autre matériau
    scored.push({ r, score: score + (mat && hay.includes(mat) ? 0.1 : 0) });
  }
  scored.sort((a, b) => b.score - a.score || (b.r.it.dt > a.r.it.dt ? 1 : -1));
  return scored.slice(0, max).map((x) => x.r);
}

export default function LinkSuggest({ C, product, products, onLinked }) {
  const rows = useAllSupplierItems(true);
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState("");
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState(null); // null = recherche fermée
  const list = useMemo(() => linkCandidates(product, rows), [product, rows, tick]); // eslint-disable-line
  const code = String(product.code);
  const found = useMemo(() => (q && q.trim() && rows ? searchSupplierRows(rows, q).filter((r) => String(r.it.sc || "") !== code).slice(0, 15) : []), [q, rows, code, tick]); // eslint-disable-line
  if (!rows) return null;
  const otherName = (it) => { const o = it.sc && products && products[String(it.sc)]; return o ? `${o.name}${o.dim ? " " + o.dim : ""} (#${it.sc})` : it.sc ? `#${it.sc}` : ""; };
  const link = async (r) => {
    const nm = r.it.s || r.it.d;
    const other = otherName(r.it);
    if (!window.confirm(`Relier « ${nm} » (${r.name}) à « ${product.name}${product.dim ? " " + product.dim : ""} » (#${product.code}) ?` + (other ? `\n\nAttention: cet achat est relié maintenant à ${other}. Il sera déplacé.` : ""))) return;
    setBusy(r.sl + r.it.k);
    try {
      const res = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "linkMatch", slug: r.sl, k: r.it.k, code: product.code, name: product.name + (product.dim ? " " + product.dim : "") }) }).then((x) => x.json());
      if (!res || !res.ok) throw new Error((res && res.error) || "Erreur");
      if (r.it.sc && String(r.it.sc) !== code) r.it.bad = [...new Set([...(r.it.bad || []), String(r.it.sc)])];
      r.it.sc = product.code; r.it.man = true; // copie en mémoire à jour (recherche du catalogue)
      setMsg(`✓ Relié: ${nm}`);
      setTick((t) => t + 1);
      if (onLinked) onLinked();
    } catch (e) { setMsg("Lien impossible: " + e.message); }
    setBusy(null);
  };
  const row = (r) => (
    <div key={r.sl + r.it.k} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderTop: `1px solid ${C.border}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.text, overflowWrap: "anywhere" }}>{r.it.s || r.it.d}</div>
        <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere" }}>{r.name} · {money(r.it.p)}{r.it.dt ? " · " + String(r.it.dt).slice(0, 10) : ""}{r.it.s && r.it.d && r.it.s !== r.it.d ? " · " + r.it.d : ""}</div>
        {r.it.sc && <div style={{ fontSize: 11, color: "#c2410c" }}>Déjà relié à {otherName(r.it)}</div>}
      </div>
      <button disabled={!!busy} onClick={() => link(r)} style={{ padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.accent}`, background: C.card, color: C.accent, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>{busy === r.sl + r.it.k ? "…" : "🔗 Relier"}</button>
    </div>
  );
  return (
    <div style={{ marginTop: 8, padding: 10, borderRadius: 10, border: `1px dashed ${C.border}`, background: C.inputBg }}>
      {list.length > 0 && (
        <>
          <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 4 }}>🔗 Achats qui pourraient être ce produit</div>
          <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 6 }}>Pas encore reliés. Touche « Relier » si c'est le même article.</div>
          {list.map(row)}
        </>
      )}
      {q === null ? (
        <button onClick={() => setQ("")} style={{ marginTop: list.length ? 8 : 0, padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>🔎 Chercher un achat à relier</button>
      ) : (
        <div style={{ marginTop: list.length ? 8 : 0 }}>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mots ou code fournisseur (ex. lave vaiss)" type="search" autoComplete="off"
            style={{ width: "100%", boxSizing: "border-box", padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontSize: 16, fontFamily: "inherit" }} />
          {q.trim() && !found.length && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 6 }}>Aucun achat trouvé.</div>}
          {found.map(row)}
        </div>
      )}
      {msg && <div style={{ marginTop: 6, fontSize: 12, fontWeight: 700, color: msg.startsWith("✓") ? "#16a34a" : "#dc2626" }}>{msg}</div>}
    </div>
  );
}
