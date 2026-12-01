import React, { useEffect, useMemo, useState } from "react";

// Inventaire (un seul stock global). Données: /api/catalog-data?stock=1
// Chaque ligne: produit du catalogue Révolution (code), item fournisseur (sup) ou ligne libre (text).

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const tokens = (s) => norm(s).replace(/[^a-z0-9. ]/g, " ").split(" ").filter(Boolean);
// proportion des mots de la recherche retrouvés dans le texte (début de mot accepté: « coude » ~ « coudes »)
const score = (q, text) => {
  const qt = tokens(q);
  const tt = tokens(text);
  if (!qt.length) return 0;
  return qt.filter((a) => tt.some((b) => b === a || (a.length >= 3 && (b.startsWith(a) || a.startsWith(b))))).length / qt.length;
};

const api = (body) =>
  fetch("/api/catalog-data?stock=1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

let supCache = null;
async function loadSupplierItems() {
  if (supCache) return supCache;
  const sup = await fetch("/api/receipts-data?suppliers=1").then((r) => r.json());
  const parts = await Promise.all(
    Object.keys(sup).map((sl) =>
      fetch("/api/receipts-data?items=" + encodeURIComponent(sl))
        .then((r) => r.json())
        .then((d) => (Array.isArray(d) ? d : []).map((it) => ({ sl, k: it.k, sc: it.sc, name: it.s || it.d || "", p: Number(it.p) || 0, from: (sup[sl] || {}).name || sl })))
        .catch(() => [])
    )
  );
  supCache = parts.flat().filter((x) => x.name);
  return supCache;
}

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
const prodLabel = (p) => `${p.name}${p.dim ? ` (${p.dim})` : ""}`;

// ── Relier une ligne à un produit (catalogue Révolution ou item fournisseur) ─────────────────────────────
function LinkModal({ C, item, catalog, onClose, onLinked }) {
  const [q, setQ] = useState(cleanNote(item.text).replace(/ · /g, " "));
  const [sup, setSup] = useState(null);
  useEffect(() => { loadSupplierItems().then(setSup).catch(() => setSup([])); }, []);
  const internal = useMemo(
    () => Object.values(catalog).map((p) => ({ p, s: score(q, `${p.name} ${p.dim || ""} ${p.code}`) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 8),
    [q, catalog]
  );
  const suppliers = useMemo(
    () => (sup || []).map((x) => ({ x, s: score(q, x.name) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 8),
    [q, sup]
  );
  const link = async (body) => {
    const out = await api({ action: "link", id: item.id, ...body });
    if (Array.isArray(out)) onLinked(out);
    onClose();
  };
  const btn = { display: "block", width: "100%", textAlign: "left", background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: "9px 10px", marginBottom: 6, color: C.text, fontSize: 13, cursor: "pointer", fontFamily: "inherit" };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 300, overflowY: "auto", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520, margin: "40px auto", background: C.bg, borderRadius: 12, padding: 14, border: `1px solid ${C.border}` }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 4 }}>Relier à un produit</div>
        <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>Ligne: « {cleanNote(item.text)} » · quantité {item.qty}</div>
        <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="Chercher un produit…" style={{ width: "100%", boxSizing: "border-box", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px", color: C.text, fontSize: 15, fontFamily: "inherit", marginBottom: 10 }} />
        <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, margin: "6px 0" }}>CATALOGUE RÉVOLUTION</div>
        {internal.length === 0 && <div style={{ fontSize: 12, color: C.textMuted }}>Aucun résultat</div>}
        {internal.map(({ p }) => (
          <button key={p.code} onClick={() => link({ code: p.code })} style={btn}>{prodLabel(p)} <span style={{ color: C.textMuted, fontSize: 11 }}>· {p.code} · {p.category}</span></button>
        ))}
        <div style={{ fontSize: 11, fontWeight: 700, color: C.textMuted, margin: "10px 0 6px" }}>ITEMS FOURNISSEURS {sup === null && "(chargement…)"}</div>
        {sup && suppliers.length === 0 && <div style={{ fontSize: 12, color: C.textMuted }}>Aucun résultat</div>}
        {suppliers.map(({ x }) => (
          <button key={x.sl + x.k} onClick={() => (x.sc && catalog[String(x.sc)] ? link({ code: x.sc }) : link({ sup: { sl: x.sl, k: x.k, name: x.name, p: x.p } }))} style={btn}>
            {x.name} <span style={{ color: C.textMuted, fontSize: 11 }}>· {x.from}{x.sc && catalog[String(x.sc)] ? ` → ${prodLabel(catalog[String(x.sc)])}` : ""}</span>
          </button>
        ))}
        <button onClick={onClose} style={{ ...btn, textAlign: "center", marginTop: 10, color: C.textMuted }}>Annuler</button>
      </div>
    </div>
  );
}

// ── Import d'une note d'inventaire (collée), reliée au catalogue par paquets ─────────────────────────────
const BATCH = 25;
// Découpe la note en lignes, chacune avec son titre de section. Un bloc (lignes collées, séparé par des lignes vides)
// dont AUCUNE ligne ne commence par un chiffre est un titre (ex. « BNQ », « ABS », « Truck / Uponor 1/2 »).
export function parseInventory(text) {
  const blocks = String(text || "").split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((b) => b.length);
  let section = "";
  const out = [];
  for (const b of blocks) {
    if (b.every((l) => !/^\d/.test(l))) { section = b.join(" / "); continue; }
    for (const l of b) out.push({ section, line: l });
  }
  return out;
}
export const cleanNote = (n) => String(n || "").replace(/^\[(.*?)\]\s*/, "$1 · ");
async function matchBatch(lines, catalog) {
  const productList = Object.values(catalog).map((p) => `${p.code}: ${p.name} (${p.dim}) [${p.category}]`).join("\n");
  const prompt = `You are a plumbing stock-inventory assistant. Below is part of a plumber's stock inventory note (one item per line, usually with a quantity in stock). Extract every stock item with its quantity and match it to the product catalog.

PRODUCT CATALOG (code: name (dimension) [category]):
${productList}

INVENTORY LINES (the [bracketed] prefix is the section title of the note, e.g. BNQ, ABS, Fonte, Uponor 1/2, Propress, Pex, Truck):
${lines.join("\n")}

Return ONLY a JSON array with no explanation, no markdown fences. One object per line that describes a stock item (skip titles, dates, section headers and empty lines). Each object:
- "n": the line text exactly as given, keeping the [section] prefix but WITHOUT the leading quantity
- "q": quantity in stock as a decimal number (if no quantity is written, use 1; "2.5 longueurs" → 2.5)
- "c": confidence 0 to 1 that the first code in "m" is right
- "m": array of up to 3 best catalog product codes (integers only, best first); use [] if nothing in the catalog fits
Keep the output compact: no extra fields, no spaces or line breaks beyond what JSON needs.

Rules:
- Use the section title to pick the right material: a line "22 4\"" under [ABS] is an ABS 22° elbow 4\", under [Fonte] cast iron, "bnq" = BNQ PVC; "uponor"/"pex"/"propress" sections decide the system. 'MJ' clips are cast-iron couplings.
- Only use product codes that exist in the catalog above. Never invent a code.
- "c" >= 0.85 only for a very sure (exact or near-exact name and dimension) match; otherwise give 2-3 alternatives
- If a product code is written directly (like "1003"), "c" = 1.0
- NEVER match "valve" to a T or TY pipe fitting; NEVER match "coude" to a valve
- "valve antibelier uponor" → code 4044; "valve antibelier" → code 4043; "valve angle" → 4034 or 4069 only; "valve droite" → 4035 or 4070 only
- The first code in "m" is always your best guess`;
  const res = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 8000, messages: [{ role: "user", content: prompt }] }),
  });
  const txt = await res.text();
  let data;
  try { data = JSON.parse(txt); } catch (e) { throw new Error(`Serveur (${res.status}): ${txt.replace(/<[^>]+>/g, " ").trim().slice(0, 120)}`); }
  if (data.error) throw new Error((data.error.message || JSON.stringify(data.error)).slice(0, 160));
  const raw = (data.content || []).map((i) => i.text || "").join("");
  const a = raw.indexOf("["), b = raw.lastIndexOf("]");
  if (a < 0 || b < a) throw new Error("Réponse illisible: " + raw.slice(0, 80));
  const arr = JSON.parse(raw.slice(a, b + 1));
  if (!Array.isArray(arr)) throw new Error("Réponse invalide");
  return arr;
}

function ImportModal({ C, catalog, existingCount, onClose, onDone }) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState("replace");
  const [phase, setPhase] = useState("paste"); // paste | matching | review | saving
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState("");
  const [rows, setRows] = useState([]); // { note, qty, status: auto|uncertain|free, matches: [{p}], pick: code|null }
  const [failed, setFailed] = useState([]); // lignes de paquets qui ont échoué

  const run = async () => {
    const lines = parseInventory(text).map((x) => (x.section ? `[${x.section}] ${x.line}` : x.line));
    if (!lines.length) return;
    const batches = [];
    for (let i = 0; i < lines.length; i += BATCH) batches.push(lines.slice(i, i + BATCH));
    setPhase("matching");
    setError("");
    setProgress({ done: 0, total: batches.length });
    const results = new Array(batches.length);
    const bad = [];
    let lastErr = "";
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < batches.length) {
        const i = next++;
        let out = null;
        for (let attempt = 0; attempt < 2 && !out; attempt++) {
          try { out = await matchBatch(batches[i], catalog); } catch (e) { lastErr = e.message || String(e); }
        }
        if (out) results[i] = out; else bad.push(...batches[i]);
        setProgress({ done: ++done, total: batches.length });
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const built = [];
    results.filter(Boolean).flat().forEach((i) => {
      const valid = (Array.isArray(i.m) ? i.m : []).map((c) => catalog[String(c && typeof c === "object" ? c.code : c)]).filter(Boolean);
      const conf = Number(i.c) || 0;
      const qty = Number(i.q);
      const base = { note: String(i.n || ""), qty: Number.isFinite(qty) ? qty : 1 };
      if (valid.length && conf >= 0.85) built.push({ ...base, status: "auto", matches: valid.slice(0, 1).map((p) => ({ p })), pick: valid[0].code });
      else if (valid.length) built.push({ ...base, status: "uncertain", matches: valid.map((p) => ({ p })), pick: null });
      else built.push({ ...base, status: "free", matches: [], pick: null });
    });
    setRows(built);
    setFailed(bad);
    setError(bad.length ? `Détail de l'erreur: ${lastErr}` : "");
    setPhase("review");
  };

  const counts = useMemo(() => ({
    auto: rows.filter((r) => r.status === "auto").length,
    uncertain: rows.filter((r) => r.status === "uncertain").length,
    free: rows.filter((r) => r.status === "free").length,
  }), [rows]);

  const save = async () => {
    if (mode === "replace" && existingCount > 0 && !window.confirm(`Remplacer les ${existingCount} lignes du stock actuel par cet inventaire?`)) return;
    setPhase("saving");
    const items = rows.map((r) => (r.pick ? { code: r.pick, text: r.note, qty: r.qty } : { text: r.note, qty: r.qty }));
    try {
      const out = await api({ action: "import", mode, items });
      if (out.error) throw new Error(out.error);
      onDone();
    } catch (e) { setError(e.message); setPhase("review"); }
  };

  const pickRow = (idx, code) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, pick: code } : r)));
  const chip = (on) => ({ padding: "7px 10px", borderRadius: 8, border: `1px solid ${on ? C.accent : C.border}`, background: on ? C.accent : C.card, color: on ? "#fff" : C.text, fontSize: 12, cursor: "pointer", fontFamily: "inherit", textAlign: "left", marginRight: 6, marginBottom: 6 });

  return (
    <div onClick={phase === "paste" ? onClose : undefined} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 300, overflowY: "auto", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, margin: "30px auto", background: C.bg, borderRadius: 12, padding: 14, border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>📥 Importer un inventaire</div>
          {phase !== "matching" && phase !== "saving" && <button onClick={onClose} style={{ background: "none", border: "none", color: C.textMuted, fontSize: 22, cursor: "pointer" }}>✕</button>}
        </div>

        {phase === "paste" && (
          <>
            <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>Colle ta note d'inventaire (une ligne par item, avec la quantité). Les lignes sont reliées au catalogue par paquets; tu ne vérifies que les incertaines.</div>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} placeholder={"6x coude 90 1.5\"\n2 valve antibélier UPONOR\n…"} style={{ width: "100%", boxSizing: "border-box", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, color: C.text, fontSize: 14, fontFamily: "inherit", marginBottom: 10 }} />
            <div style={{ marginBottom: 10 }}>
              <label style={{ display: "flex", gap: 8, fontSize: 13, color: C.text, marginBottom: 4 }}><input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} /> Remplacer tout le stock (nouveau décompte)</label>
              <label style={{ display: "flex", gap: 8, fontSize: 13, color: C.text }}><input type="radio" checked={mode === "add"} onChange={() => setMode("add")} /> Ajouter aux quantités actuelles</label>
            </div>
            <button onClick={run} disabled={!text.trim()} style={{ width: "100%", padding: 12, background: C.accent, border: "none", borderRadius: 10, color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer", fontFamily: "inherit", opacity: text.trim() ? 1 : 0.5 }}>Relier au catalogue →</button>
          </>
        )}

        {phase === "matching" && (
          <div style={{ padding: "24px 0", textAlign: "center", color: C.text }}>
            <div style={{ fontSize: 14, marginBottom: 8 }}>⏳ Liaison au catalogue… paquet {Math.min(progress.done + 1, progress.total)} / {progress.total}</div>
            <div style={{ height: 8, background: C.border, borderRadius: 4, overflow: "hidden" }}><div style={{ height: "100%", width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`, background: C.accent }} /></div>
            <div style={{ fontSize: 12, color: C.textMuted, marginTop: 8 }}>Garde cet écran ouvert.</div>
          </div>
        )}

        {(phase === "review" || phase === "saving") && (
          <>
            <div style={{ fontSize: 13, color: C.text, marginBottom: 8 }}>
              ✅ {counts.auto} reliées · ❓ {counts.uncertain} à vérifier · ➖ {counts.free} sans match (gardées comme lignes libres)
            </div>
            {failed.length > 0 && <div style={{ fontSize: 12, color: "#c0392b", marginBottom: 8 }}>⚠️ {failed.length} lignes n'ont pas pu être lues (erreur réseau) et ne seront pas importées. Tu peux les réimporter ensuite avec « Ajouter aux quantités ».</div>}
            {error && <div style={{ fontSize: 12, color: "#c0392b", marginBottom: 8 }}>{error}</div>}
            {rows.map((r, idx) => r.status === "uncertain" && (
              <div key={idx} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 6 }}>« {cleanNote(r.note)} » <span style={{ color: C.textMuted, fontWeight: 400 }}>· qté {r.qty}</span></div>
                {r.matches.map(({ p }) => (
                  <button key={p.code} onClick={() => pickRow(idx, p.code)} style={chip(r.pick === p.code)}>{prodLabel(p)}</button>
                ))}
                <button onClick={() => pickRow(idx, null)} style={chip(r.pick === null)}>Garder en ligne libre</button>
              </div>
            ))}
            {counts.uncertain === 0 && <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>Rien à vérifier.</div>}
            <button onClick={save} disabled={phase === "saving"} style={{ width: "100%", padding: 12, background: "#16a34a", border: "none", borderRadius: 10, color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer", fontFamily: "inherit" }}>
              {phase === "saving" ? "Enregistrement…" : `Importer ${rows.length} lignes`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Page Stock ─────────────────────────────────────────────────────────────────────────────────────────
export default function Stock({ C, catalog }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [onlyFree, setOnlyFree] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [linkFor, setLinkFor] = useState(null);

  const load = () =>
    fetch("/api/catalog-data?stock=1")
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) { setItems(d); setError(""); } else setError("Réponse inattendue du serveur"); })
      .catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const labelOf = (it) => {
    const p = it.code && catalog[String(it.code)];
    if (p) return { name: prodLabel(p), cat: p.category || "Autre", linked: true };
    if (it.sup) return { name: it.sup.name, cat: "ITEMS FOURNISSEURS", linked: true };
    return { name: cleanNote(it.text), cat: "À RELIER", linked: false };
  };

  const setQty = (it, v) => {
    const qty = Number(v);
    if (!Number.isFinite(qty) || qty < 0) return;
    setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, qty } : x)));
    api({ action: "set", id: it.id, fields: { qty } }).catch(() => {});
  };
  const remove = (it) => {
    if (!window.confirm(`Retirer « ${labelOf(it).name} » du stock?`)) return;
    setItems((prev) => prev.filter((x) => x.id !== it.id));
    api({ action: "delete", id: it.id }).catch(() => {});
  };

  const view = useMemo(() => {
    if (!items) return [];
    return items
      .map((it) => ({ it, ...labelOf(it) }))
      .filter((r) => (!onlyFree || !r.linked) && (!q.trim() || score(q, `${r.name} ${it_text(r.it)}`) >= 1))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    // eslint-disable-next-line
  }, [items, q, onlyFree, catalog]);
  const groups = useMemo(() => {
    const g = {};
    view.forEach((r) => { (g[r.cat] = g[r.cat] || []).push(r); });
    return Object.entries(g).sort(([a], [b]) => (a === "À RELIER" ? -1 : b === "À RELIER" ? 1 : a.localeCompare(b, "fr")));
  }, [view]);

  // Valeur au coûtant: coût du catalogue Révolution, sinon dernier prix payé de l'item fournisseur relié
  const unitCost = (it) => {
    const p = it.code && catalog[String(it.code)];
    if (p && Number(p.cost) > 0) return Number(p.cost);
    if (it.sup && Number(it.sup.p) > 0) return Number(it.sup.p);
    return 0;
  };
  const lineValue = (it) => (Number(it.qty) || 0) * unitCost(it);
  const totalValue = (items || []).reduce((s, it) => s + lineValue(it), 0);
  const noCost = (items || []).filter((it) => (Number(it.qty) || 0) > 0 && unitCost(it) === 0);
  const freeCount = (items || []).filter((it) => !labelOf(it).linked).length; // eslint-disable-line
  const totalUnits = (items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);

  const inputS = { background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontFamily: "inherit" };
  const small = { width: 34, height: 34, ...inputS, fontSize: 18, cursor: "pointer", padding: 0 };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>
          🗃️ Stock {items && <span style={{ fontWeight: 400, color: C.textMuted }}>· {items.length} lignes · {Math.round(totalUnits * 100) / 100} unités</span>}
        </div>
        <button onClick={() => setShowImport(true)} style={{ padding: "9px 14px", background: C.accent, border: "none", borderRadius: 8, color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>📥 Importer un inventaire</button>
      </div>
      {error && <div style={{ color: "#c0392b", fontSize: 13, marginBottom: 8 }}>{error}</div>}
      {items === null && !error && <div style={{ color: C.textMuted, fontSize: 13 }}>Chargement…</div>}
      {items && items.length === 0 && <div style={{ textAlign: "center", color: C.textLight || C.textMuted, fontSize: 14, padding: "40px 20px" }}>Aucun stock pour l'instant.<br />Importe ta note d'inventaire pour commencer.</div>}
      {items && items.length > 0 && (
        <>
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher dans le stock…" style={{ ...inputS, flex: 1, minWidth: 0, padding: "10px 12px", fontSize: 14 }} />
            {freeCount > 0 && (
              <button onClick={() => setOnlyFree((v) => !v)} style={{ ...inputS, padding: "0 12px", fontSize: 12, cursor: "pointer", background: onlyFree ? C.accent : C.card, color: onlyFree ? "#fff" : C.text }}>⚠️ À relier ({freeCount})</button>
            )}
          </div>
          {groups.length === 0 && <div style={{ color: C.textMuted, fontSize: 13 }}>Aucun résultat</div>}
          {groups.map(([cat, list]) => (
            <div key={cat} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: cat === "À RELIER" ? "#d97706" : C.textMuted, margin: "6px 2px" }}>{cat} ({list.length}){cat !== "À RELIER" && <span style={{ fontWeight: 400 }}> · {money(list.reduce((s, r) => s + lineValue(r.it), 0))}</span>}</div>
              {list.map(({ it, name, linked }) => (
                <div key={it.id} style={{ background: C.card, border: `1px solid ${linked ? C.border : "#d97706"}`, borderRadius: 10, padding: "8px 10px", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                    <div style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>{name}</div>
                    {!linked && <button onClick={() => setLinkFor(it)} style={{ background: "none", border: "none", padding: 0, color: C.accent, fontSize: 12, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>Relier à un produit</button>}
                  </div>
                  <button onClick={() => setQty(it, Math.max(0, (Number(it.qty) || 0) - 1))} style={small}>−</button>
                  <input key={it.id + ":" + it.qty} type="number" inputMode="decimal" defaultValue={it.qty} onBlur={(e) => { if (Number(e.target.value) !== Number(it.qty)) setQty(it, e.target.value); }} style={{ ...inputS, width: 56, height: 34, textAlign: "center", fontSize: 15, fontWeight: 700 }} />
                  <button onClick={() => setQty(it, (Number(it.qty) || 0) + 1)} style={small}>+</button>
                  <button onClick={() => remove(it)} style={{ background: "none", border: "none", color: C.textMuted, fontSize: 16, cursor: "pointer" }}>✕</button>
                </div>
              ))}
            </div>
          ))}
          <div style={{ background: C.card, border: `1px solid ${C.accent}`, borderRadius: 10, padding: "12px 14px", marginTop: 8 }}>
            <div style={{ fontSize: 12, color: C.textMuted }}>💰 Valeur du stock au prix coûtant</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: C.text }}>{money(totalValue)}</div>
            {noCost.length > 0 && (
              <div style={{ fontSize: 12, color: "#d97706", marginTop: 4 }}>
                ⚠️ {noCost.length} ligne{noCost.length > 1 ? "s" : ""} sans coût (non comptée{noCost.length > 1 ? "s" : ""}) — les lignes « À relier » et les produits sans coût dans le catalogue.
              </div>
            )}
          </div>
        </>
      )}
      {showImport && <ImportModal C={C} catalog={catalog} existingCount={(items || []).length} onClose={() => setShowImport(false)} onDone={() => { setShowImport(false); load(); }} />}
      {linkFor && <LinkModal C={C} item={linkFor} catalog={catalog} onClose={() => setLinkFor(null)} onLinked={(list) => setItems(list)} />}
    </div>
  );
}

function it_text(it) { return it.text || ""; }
