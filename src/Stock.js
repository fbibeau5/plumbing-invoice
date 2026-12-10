import React, { useEffect, useMemo, useState } from "react";
import { useSupplierIndex } from "./SupplierRefs";
import { openStockSheet } from "./sheetBus";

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
        .then((d) => (Array.isArray(d) ? d : []).map((it) => ({ sl, k: it.k, sc: it.sc, name: it.s || it.d || "", raw: it.d || "", p: Number(it.p) || 0, from: (sup[sl] || {}).name || sl })))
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
  const [countDate, setCountDate] = useState(new Date().toLocaleDateString("en-CA"));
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
      const out = await api({ action: "import", mode, items, countDate });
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
              <label style={{ fontSize: 12, fontWeight: 700, color: C.textMuted, display: "block", marginBottom: 4 }}>Date du décompte (jour où l'inventaire a été fait)</label>
              <input type="date" value={countDate} onChange={(e) => setCountDate(e.target.value)} style={{ background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "9px 10px", color: C.text, fontSize: 15, fontFamily: "inherit" }} />
            </div>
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

// ── Recherche automatique des lignes « À relier » dans les items fournisseurs ───────────────────────────
async function matchSupplierBatch(batch) {
  const body = batch.map((l, i) => `L${i}: ${l.q}\n` + l.cands.map((c, j) => `   ${j + 1}) ${c.x.name}${c.x.raw && c.x.raw !== c.x.name ? ` | ${c.x.raw}` : ""} [${c.x.from}]`).join("\n")).join("\n");
  const prompt = `You match plumbing stock-inventory lines to supplier catalog items. For each line (L0, L1…) a numbered list of candidate supplier items is given. Pick the candidates that are the SAME product (same material, same fitting type, same size).

${body}

Rules:
- The first number in a supplier description is almost always the pipe diameter: it must agree with the line's diameter.
- The line starts with its section in the note (e.g. "ABS", "Fonte" = cast iron, "bnq" = PVC BNQ, Uponor, Pex, Propress); the material must agree. "MJ" clips are cast-iron couplings. "22" = 22.5° elbow, "45" = 45° elbow, "90" = 90° elbow, "TY" = sanitary tee, "Y" = wye.
- If no candidate is clearly the same product, return an empty list for that line.

Return ONLY a compact JSON array with no explanation and no markdown fences, one object per line: {"i": line index (integer), "c": confidence 0 to 1 that the first pick is right, "m": [up to 3 candidate numbers, best first]}`;
  const res = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 4000, messages: [{ role: "user", content: prompt }] }),
  });
  const txt = await res.text();
  let data;
  try { data = JSON.parse(txt); } catch (e) { throw new Error(`Serveur (${res.status})`); }
  if (data.error) throw new Error((data.error.message || JSON.stringify(data.error)).slice(0, 160));
  const raw = (data.content || []).map((i) => i.text || "").join("");
  const a = raw.indexOf("["), b = raw.lastIndexOf("]");
  if (a < 0 || b < a) throw new Error("Réponse illisible");
  return JSON.parse(raw.slice(a, b + 1));
}

function SupplierMatchModal({ C, items, catalog, onClose, onApplied }) {
  const [phase, setPhase] = useState("matching"); // matching | review | saving
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [rows, setRows] = useState([]); // { it, cands, status, pick }
  const [noCands, setNoCands] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const sup = await loadSupplierItems();
        const lines = items.map((it) => {
          const q = cleanNote(it.text).replace(/ · /g, " ");
          const cands = sup.map((x) => ({ x, s: score(q, `${x.name} ${x.raw}`) })).filter((c) => c.s >= 0.5).sort((a, b) => b.s - a.s).slice(0, 8);
          return { it, q, cands };
        });
        const withC = lines.filter((l) => l.cands.length);
        if (!dead) setNoCands(lines.length - withC.length);
        const batches = [];
        for (let i = 0; i < withC.length; i += 15) batches.push(withC.slice(i, i + 15));
        setProgress({ done: 0, total: batches.length });
        const built = [];
        let next = 0, done = 0, lastErr = "";
        const worker = async () => {
          while (next < batches.length) {
            const bi = next++;
            const batch = batches[bi];
            let out = null;
            for (let a = 0; a < 2 && !out; a++) { try { out = await matchSupplierBatch(batch); } catch (e) { lastErr = e.message; } }
            (out || []).forEach((r) => {
              const l = batch[Number(r.i)];
              const picks = (Array.isArray(r.m) ? r.m : []).map((n) => l && l.cands[Number(n) - 1]).filter(Boolean);
              if (!l || !picks.length) return;
              const conf = Number(r.c) || 0;
              built.push({ it: l.it, cands: picks, status: conf >= 0.85 ? "auto" : "uncertain", pick: conf >= 0.85 ? picks[0] : null });
            });
            if (!dead) setProgress({ done: ++done, total: batches.length });
          }
        };
        await Promise.all([worker(), worker(), worker()]);
        if (dead) return;
        if (lastErr && !built.length) setError("Détail de l'erreur: " + lastErr);
        setRows(built);
        setPhase("review");
      } catch (e) { if (!dead) { setError(e.message); setPhase("review"); } }
    })();
    return () => { dead = true; };
    // eslint-disable-next-line
  }, []);

  const picks = rows.filter((r) => r.pick);
  const apply = async () => {
    setPhase("saving");
    const links = picks.map((r) => {
      const x = r.pick.x;
      return { id: r.it.id, ...(x.sc && catalog[String(x.sc)] ? { code: x.sc } : { sup: { sl: x.sl, k: x.k, name: x.name, p: x.p } }) };
    });
    try {
      const out = await api({ action: "linkMany", links });
      if (Array.isArray(out)) onApplied(out);
      onClose();
    } catch (e) { setError(e.message); setPhase("review"); }
  };
  const chip = (on) => ({ padding: "7px 10px", borderRadius: 8, border: `1px solid ${on ? C.accent : C.border}`, background: on ? C.accent : C.card, color: on ? "#fff" : C.text, fontSize: 12, cursor: "pointer", fontFamily: "inherit", textAlign: "left", marginRight: 6, marginBottom: 6 });
  const candLabel = (c) => `${c.x.name} · ${c.x.from}${c.x.p > 0 ? " · " + money(c.x.p) : ""}`;

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 300, overflowY: "auto", padding: 12 }}>
      <div style={{ maxWidth: 640, margin: "30px auto", background: C.bg, borderRadius: 12, padding: 14, border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>🔎 Chercher chez les fournisseurs</div>
          {phase === "review" && <button onClick={onClose} style={{ background: "none", border: "none", color: C.textMuted, fontSize: 22, cursor: "pointer" }}>✕</button>}
        </div>
        {phase === "matching" && (
          <div style={{ padding: "24px 0", textAlign: "center", color: C.text }}>
            <div style={{ fontSize: 14, marginBottom: 8 }}>⏳ Recherche… paquet {Math.min(progress.done + 1, Math.max(progress.total, 1))} / {progress.total || "…"}</div>
            <div style={{ height: 8, background: C.border, borderRadius: 4, overflow: "hidden" }}><div style={{ height: "100%", width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%`, background: C.accent }} /></div>
            <div style={{ fontSize: 12, color: C.textMuted, marginTop: 8 }}>Garde cet écran ouvert.</div>
          </div>
        )}
        {(phase === "review" || phase === "saving") && (
          <>
            <div style={{ fontSize: 13, color: C.text, marginBottom: 8 }}>
              ✅ {rows.filter((r) => r.status === "auto").length} trouvées · ❓ {rows.filter((r) => r.status === "uncertain").length} à vérifier · ➖ {items.length - rows.length} sans correspondance chez les fournisseurs{noCands > 0 ? ` (dont ${noCands} sans aucun candidat)` : ""}
            </div>
            {error && <div style={{ fontSize: 12, color: "#c0392b", marginBottom: 8 }}>{error}</div>}
            {rows.map((r, idx) => (
              <div key={r.it.id} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 6 }}>« {cleanNote(r.it.text)} » <span style={{ color: C.textMuted, fontWeight: 400 }}>· qté {r.it.qty}</span></div>
                {r.cands.map((c) => (
                  <button key={c.x.sl + c.x.k} onClick={() => setRows((prev) => prev.map((z, i) => (i === idx ? { ...z, pick: c } : z)))} style={chip(r.pick === c)}>{candLabel(c)}</button>
                ))}
                <button onClick={() => setRows((prev) => prev.map((z, i) => (i === idx ? { ...z, pick: null } : z)))} style={chip(r.pick === null)}>Laisser à relier</button>
              </div>
            ))}
            <button onClick={apply} disabled={phase === "saving" || !picks.length} style={{ width: "100%", padding: 12, background: "#16a34a", border: "none", borderRadius: 10, color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer", fontFamily: "inherit", opacity: picks.length ? 1 : 0.5 }}>
              {phase === "saving" ? "Enregistrement…" : `Relier ${picks.length} ligne${picks.length > 1 ? "s" : ""}`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Copies datées de l'inventaire (valeur figée) ──────────────────────────────────────────────────────────
function SnapshotView({ C, snap, onClose }) {
  const [full, setFull] = useState(null);
  useEffect(() => { fetch("/api/catalog-data?stock=1&snapshot=" + encodeURIComponent(snap.id)).then((r) => r.json()).then(setFull).catch(() => setFull(false)); }, [snap.id]);
  const csv = () => {
    const m = (n) => String(Number(n || 0).toFixed(2)).replace(".", ",");
    const esc = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
    const rows = [["Date du décompte", "Produit", "Quantité", "Coût unitaire", "Valeur"], ...(full.lines || []).map((l) => [snap.date, l.name, String(l.qty).replace(".", ","), m(l.unit), m(l.total)])];
    const blob = new Blob(["﻿" + rows.map((r) => r.map(esc).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `inventaire_${snap.date}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
  };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 300, overflowY: "auto", padding: 12 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 640, margin: "30px auto", background: C.bg, borderRadius: 12, padding: 14, border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>📌 Inventaire du {snap.date}</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: C.textMuted, fontSize: 22, cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ fontSize: 20, fontWeight: 800, color: C.text, margin: "4px 0" }}>{money(snap.value)}</div>
        <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 10 }}>{snap.count} lignes{snap.noCost > 0 ? ` · ${snap.noCost} sans coût (non comptées)` : ""} · valeur figée à l'enregistrement</div>
        {full === null && <div style={{ color: C.textMuted, fontSize: 13 }}>Chargement…</div>}
        {full && (
          <>
            <button onClick={csv} style={{ padding: "8px 12px", background: C.accent, border: "none", borderRadius: 8, color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", marginBottom: 10 }}>⬇️ Télécharger en CSV</button>
            {(full.lines || []).map((l, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, color: C.text, padding: "4px 0", borderBottom: `1px solid ${C.border}` }}>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{l.qty} × {l.name}</span>
                <span style={{ whiteSpace: "nowrap", color: l.total > 0 ? C.text : C.textMuted }}>{l.total > 0 ? money(l.total) : "—"}</span>
              </div>
            ))}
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
  const [meta, setMeta] = useState({});
  const [snaps, setSnaps] = useState([]);
  const [viewSnap, setViewSnap] = useState(null);
  const [showSupMatch, setShowSupMatch] = useState(false);
  const supIndex = useSupplierIndex(true, catalog); // code → items fournisseurs (pour suggérer où commander)

  const load = () =>
    fetch("/api/catalog-data?stock=1")
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) { setItems(d); setError(""); } else setError("Réponse inattendue du serveur"); })
      .catch((e) => setError(e.message));
  const loadExtra = () => {
    fetch("/api/catalog-data?stock=1&meta=1").then((r) => r.json()).then((m) => setMeta(m || {})).catch(() => {});
    fetch("/api/catalog-data?stock=1&snapshots=1").then((r) => r.json()).then((l) => Array.isArray(l) && setSnaps(l)).catch(() => {});
  };
  useEffect(() => { load(); loadExtra(); }, []);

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
  const setMin = (it, v) => {
    const min = v === "" ? undefined : Math.max(0, Number(v) || 0);
    setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, min } : x)));
    api({ action: "set", id: it.id, fields: { min: min === undefined ? "" : min } }).catch(() => {});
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
  const isLow = (it) => Number(it.min) > 0 && (Number(it.qty) || 0) < Number(it.min);
  const reorder = (items || []).filter(isLow).sort((a, b) => labelOf(a).name.localeCompare(labelOf(b).name, "fr"));
  const supplierHint = (it) => {
    const refs = it.code && supIndex && supIndex[String(it.code)];
    if (refs && refs.length) { const c = [...refs].sort((a, b) => a.it.p - b.it.p)[0]; return `${money(c.it.p)} chez ${c.name}`; }
    if (it.sup && Number(it.sup.p) > 0) return `${money(it.sup.p)} (item fournisseur)`;
    return "";
  };
  const freeCount = (items || []).filter((it) => !labelOf(it).linked).length; // eslint-disable-line
  const totalUnits = (items || []).reduce((s, it) => s + (Number(it.qty) || 0), 0);

  const saveSnapshot = async () => {
    const date = window.prompt("Date du décompte (AAAA-MM-JJ):", meta.countDate || new Date().toLocaleDateString("en-CA"));
    if (!date) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) { window.alert("Format de date invalide. Exemple: 2026-10-20"); return; }
    const lines = (items || []).map((it) => ({ name: labelOf(it).name, qty: Number(it.qty) || 0, unit: unitCost(it), total: lineValue(it) }));
    const out = await api({ action: "snapshot", date: date.trim(), value: totalValue, noCost: noCost.length, lines }).catch(() => null);
    if (out && out.ok) loadExtra(); else window.alert("Erreur: la copie n'a pas été enregistrée.");
  };
  const deleteSnapshot = (sn) => {
    if (!window.confirm(`Supprimer la copie du ${sn.date}?`)) return;
    setSnaps((prev) => prev.filter((x) => x.id !== sn.id));
    api({ action: "snapshotDelete", id: sn.id }).catch(() => {});
  };

  const inputS = { background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontFamily: "inherit" };
  const small = { width: 34, height: 34, ...inputS, fontSize: 18, cursor: "pointer", padding: 0 };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.text }}>
          🗃️ Stock {items && <span style={{ fontWeight: 400, color: C.textMuted }}>· {items.length} lignes · {Math.round(totalUnits * 100) / 100} unités</span>}
          {meta.countDate && <div style={{ fontWeight: 400, fontSize: 12, color: C.textMuted }}>Dernier décompte importé: {meta.countDate}</div>}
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
          {reorder.length > 0 && (
            <div style={{ background: C.card, border: "1px solid #c0392b", borderRadius: 10, padding: "10px 12px", marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#c0392b", marginBottom: 6 }}>🛒 À recommander ({reorder.length})</div>
              {reorder.map((it) => (
                <div key={it.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12, color: C.text, padding: "4px 0", borderTop: `1px solid ${C.border}` }}>
                  <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                    <div onClick={() => openStockSheet(it)} style={{ fontWeight: 600, cursor: "pointer" }}>{labelOf(it).name}</div>
                    {supplierHint(it) && <div style={{ color: C.textMuted }}>{supplierHint(it)}</div>}
                  </div>
                  <div style={{ whiteSpace: "nowrap", textAlign: "right" }}><b>{Number(it.qty) || 0}</b> / min {it.min}</div>
                </div>
              ))}
            </div>
          )}
          {freeCount > 0 && (
            <button onClick={() => setShowSupMatch(true)} style={{ width: "100%", padding: 10, marginBottom: 10, background: C.card, border: `1px solid ${C.accent}`, borderRadius: 8, color: C.accent, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>🔎 Chercher les {freeCount} lignes « À relier » chez les fournisseurs</button>
          )}
          {groups.length === 0 && <div style={{ color: C.textMuted, fontSize: 13 }}>Aucun résultat</div>}
          {groups.map(([cat, list]) => (
            <div key={cat} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: cat === "À RELIER" ? "#d97706" : C.textMuted, margin: "6px 2px" }}>{cat} ({list.length}){cat !== "À RELIER" && <span style={{ fontWeight: 400 }}> · {money(list.reduce((s, r) => s + lineValue(r.it), 0))}</span>}</div>
              {list.map(({ it, name, linked }) => (
                <div key={it.id} style={{ background: C.card, border: `1px solid ${isLow(it) ? "#c0392b" : linked ? C.border : "#d97706"}`, borderRadius: 10, padding: "8px 10px", marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                    <div onClick={() => openStockSheet(it)} style={{ fontSize: 13, color: C.text, fontWeight: 600, cursor: linked ? "pointer" : "default", textDecoration: linked ? "underline dotted" : "none" }}>{name}</div>
                    <label style={{ fontSize: 11, color: isLow(it) ? "#c0392b" : C.textMuted, display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {isLow(it) ? "⚠️ sous le min" : "min"}
                      <input key={it.id + ":min:" + (it.min ?? "")} type="number" inputMode="decimal" defaultValue={it.min ?? ""} placeholder="—" onBlur={(e) => { if (e.target.value !== String(it.min ?? "")) setMin(it, e.target.value); }} style={{ ...inputS, width: 44, height: 22, textAlign: "center", fontSize: 12 }} />
                    </label>{" "}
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
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: C.textMuted, marginBottom: 6 }}>📌 COPIES DATÉES DE L'INVENTAIRE</div>
            <button onClick={saveSnapshot} style={{ width: "100%", padding: 10, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", marginBottom: 8 }}>📌 Enregistrer une copie datée (valeur figée)</button>
            {snaps.length === 0 && <div style={{ fontSize: 12, color: C.textMuted }}>Aucune copie. Une copie garde la liste et la valeur du jour, même si le stock change ensuite (utile pour la fin d'année fiscale).</div>}
            {snaps.map((sn) => (
              <div key={sn.id} style={{ display: "flex", alignItems: "center", gap: 8, background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 10px", marginBottom: 6 }}>
                <button onClick={() => setViewSnap(sn)} style={{ flex: 1, textAlign: "left", background: "none", border: "none", padding: 0, color: C.text, cursor: "pointer", fontFamily: "inherit" }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>Inventaire du {sn.date} · {money(sn.value)}</div>
                  <div style={{ fontSize: 11, color: C.textMuted }}>{sn.count} lignes{sn.noCost > 0 ? ` · ${sn.noCost} sans coût` : ""}</div>
                </button>
                <button onClick={() => deleteSnapshot(sn)} style={{ background: "none", border: "none", color: C.textMuted, fontSize: 16, cursor: "pointer" }}>✕</button>
              </div>
            ))}
          </div>
        </>
      )}
      {showImport && <ImportModal C={C} catalog={catalog} existingCount={(items || []).length} onClose={() => setShowImport(false)} onDone={() => { setShowImport(false); load(); loadExtra(); }} />}
      {showSupMatch && <SupplierMatchModal C={C} items={(items || []).filter((it) => !labelOf(it).linked)} catalog={catalog} onClose={() => setShowSupMatch(false)} onApplied={(list) => setItems(list)} />}
      {viewSnap && <SnapshotView C={C} snap={viewSnap} onClose={() => setViewSnap(null)} />}
      {linkFor && <LinkModal C={C} item={linkFor} catalog={catalog} onClose={() => setLinkFor(null)} onLinked={(list) => setItems(list)} />}
    </div>
  );
}

function it_text(it) { return it.text || ""; }
