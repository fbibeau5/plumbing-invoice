import React, { useEffect, useMemo, useState } from "react";
import { useAllSupplierItems } from "./SupplierToCatalog";
import { searchSupplierRows, normS } from "./CatalogSections";

// Traducteur: Bibe explique les termes des fournisseurs que l'IA ne comprend pas.
// Règles = Redis plombinvoice_translator_v1 (api/receipts-data.js: trAdd / trDelete / trIgnore).
// L'IA les reçoit à chaque normalisation (api/_normalize.js, glossaire).
const post = (body) => fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

export default function Traducteur({ C }) {
  const rows = useAllSupplierItems(true);
  const [rules, setRules] = useState(null);
  const [view, setView] = useState("queue");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null); // clé de l'item en cours d'explication
  const [term, setTerm] = useState("");
  const [meaning, setMeaning] = useState("");
  const [scope, setScope] = useState("sup"); // sup = ce fournisseur, all = tous
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [ver, setVer] = useState(0);
  const bump = (f) => setVer(f);

  useEffect(() => { fetch("/api/receipts-data?translator=1").then((r) => r.json()).then((d) => setRules(Array.isArray(d) ? d : [])).catch(() => setRules([])); }, []);

  const keyOf = (r) => r.sl + "|" + r.it.k;
  const supNames = useMemo(() => { const m = {}; (rows || []).forEach((r) => { m[r.sl] = r.name; }); return m; }, [rows]);
  const queue = useMemo(() => {
    const base = (rows || []).filter((r) => !r.it.sc && !r.it.ig);
    const list = q.trim() ? searchSupplierRows(base, q) : base;
    return [...list].sort((a, b) => (b.it.n || 0) - (a.it.n || 0));
  }, [rows, q, rules, ver]); // eslint-disable-line

  const startOpen = (r) => { setOpen(keyOf(r)); setTerm(""); setMeaning(""); setScope("sup"); setMsg(""); };
  const save = async (r) => {
    if (!term.trim() || !meaning.trim()) { setMsg("Choisis le terme et écris ce que ça veut dire."); return; }
    setBusy(true); setMsg("");
    try {
      const d = await post({ action: "trAdd", t: term.trim(), m: meaning.trim(), sl: scope === "all" ? "*" : r.sl });
      if (!d.ok) throw new Error(d.error || "Erreur");
      setRules((x) => [d.rule, ...(x || [])]);
      // même effet qu'au serveur, pour que la liste se mette à jour tout de suite
      const t = normS(term.trim());
      (rows || []).forEach((x) => { if ((scope === "all" || x.sl === r.sl) && !x.it.sc && !x.it.man && normS(x.it.d).includes(t)) { x.it.s = null; x.it.ig = true; } });
      setOpen(null);
      setMsg(`✓ Règle enregistrée. ${d.reset} item${d.reset > 1 ? "s" : ""} seront relus par l'IA à la prochaine normalisation (automatique chaque soir).`);
      bump((n) => n + 1);
    } catch (e) { setMsg("Erreur: " + e.message); }
    setBusy(false);
  };
  const ignore = async (r, ok) => {
    r.it.ig = true; if (ok) r.it.ok = true; bump((n) => n + 1);
    try { await post({ action: "trIgnore", slug: r.sl, k: r.it.k, ok: !!ok }); } catch (e) { r.it.ig = false; r.it.ok = undefined; bump((n) => n + 1); }
  };
  const del = async (rule) => {
    if (!window.confirm(`Supprimer la règle « ${rule.t} » ?`)) return;
    setRules((x) => (x || []).filter((y) => y.id !== rule.id));
    try { await post({ action: "trDelete", id: rule.id }); } catch (e) { /* réessayer au prochain affichage */ }
  };

  const card = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 8 };
  const inp = { width: "100%", boxSizing: "border-box", background: C.inputBg || C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px", color: C.text, fontFamily: "inherit", fontSize: 16 };
  const btn = (primary) => ({ padding: "9px 12px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", border: `1px solid ${primary ? C.accent : C.border}`, background: primary ? C.accent : "transparent", color: primary ? "#fff" : C.text });
  const ruleList = (rules || []).filter((r) => !q.trim() || normS(r.t + " " + r.m).includes(normS(q.trim())));

  return (
    <div>
      <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 10 }}>
        Explique les termes des fournisseurs que l'IA ne comprend pas. Elle s'en sert pour mieux nommer et relier les items.
      </div>
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        {[["queue", `À clarifier${rows ? ` (${rows.filter((r) => !r.it.sc && !r.it.ig).length})` : ""}`], ["rules", `Mes règles${rules ? ` (${rules.length})` : ""}`]].map(([id, label]) => (
          <button key={id} onClick={() => setView(id)} style={{ flex: 1, ...btn(view === id) }}>{label}</button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder="Rechercher…" style={{ ...inp, marginBottom: 10 }} />
      {msg && <div style={{ fontSize: 13, marginBottom: 10, color: msg.startsWith("✓") ? C.green || C.text : "#d33" }}>{msg}</div>}

      {view === "queue" && (
        <div>
          {!rows && <div style={{ fontSize: 13, color: C.textMuted }}>Chargement des fournisseurs…</div>}
          {rows && !queue.length && <div style={{ fontSize: 13, color: C.textMuted }}>Rien à clarifier 🎉</div>}
          {queue.slice(0, 40).map((r) => {
            const k = keyOf(r); const isOpen = open === k;
            const wordsD = String(r.it.d || "").split(/\s+/).filter(Boolean);
            return (
              <div key={k} style={card}>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.text, overflowWrap: "anywhere" }}>{r.it.d || r.it.c}</div>
                <div style={{ fontSize: 11, color: C.textMuted, overflowWrap: "anywhere" }}>
                  {r.name}{r.it.c ? ` · ${r.it.c}` : ""}{r.it.n > 1 ? ` · vu ${r.it.n} fois` : ""}
                </div>
                {r.it.s && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>L'IA pense: {r.it.s}{r.it.sd ? ` — ${r.it.sd}` : ""}</div>}
                {!isOpen && (
                  <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    {r.it.s && <button onClick={() => ignore(r, true)} style={btn(true)}>✓ Bonne réponse</button>}
                    <button onClick={() => startOpen(r)} style={btn(!r.it.s)}>💬 Expliquer</button>
                    <button onClick={() => ignore(r)} style={btn(false)}>Pas dans mon catalogue</button>
                  </div>
                )}
                {isOpen && (
                  <div style={{ marginTop: 8 }}>
                    <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 4 }}>Touche les mots à expliquer (ou écris-les):</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                      {wordsD.slice(0, 14).map((w, i) => (
                        <button key={i} onClick={() => setTerm((t) => (t ? t + " " : "") + w)} style={{ ...btn(false), padding: "6px 9px", fontWeight: 600 }}>{w}</button>
                      ))}
                    </div>
                    <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Terme (ex.: Q&E, TEE SAN)" style={{ ...inp, marginBottom: 6 }} />
                    <textarea value={meaning} onChange={(e) => setMeaning(e.target.value)} rows={3} placeholder="Ça veut dire… (ex.: Raccord Uponor à expansion; Té sanitaire en ABS)" style={{ ...inp, marginBottom: 6, resize: "vertical" }} />
                    <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                      {[["sup", `Seulement chez ${r.name}`], ["all", "Tous les fournisseurs"]].map(([id, label]) => (
                        <button key={id} onClick={() => setScope(id)} style={{ flex: 1, ...btn(scope === id), fontSize: 12 }}>{label}</button>
                      ))}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button disabled={busy} onClick={() => save(r)} style={{ ...btn(true), opacity: busy ? 0.6 : 1 }}>{busy ? "…" : "Enregistrer"}</button>
                      <button onClick={() => setOpen(null)} style={btn(false)}>Annuler</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {queue.length > 40 && <div style={{ fontSize: 12, color: C.textMuted }}>… et {queue.length - 40} autres (utilise la recherche).</div>}
        </div>
      )}

      {view === "rules" && (
        <div>
          {!rules && <div style={{ fontSize: 13, color: C.textMuted }}>Chargement…</div>}
          {rules && !ruleList.length && <div style={{ fontSize: 13, color: C.textMuted }}>Aucune règle pour l'instant. Explique un item dans « À clarifier ».</div>}
          {ruleList.map((r) => (
            <div key={r.id} style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: C.text, overflowWrap: "anywhere" }}>{r.t}</div>
                <button onClick={() => del(r)} style={{ ...btn(false), padding: "4px 8px" }}>🗑</button>
              </div>
              <div style={{ fontSize: 13, color: C.text, overflowWrap: "anywhere" }}>{r.m}</div>
              <div style={{ fontSize: 11, color: C.textMuted }}>{r.sl === "*" ? "Tous les fournisseurs" : supNames[r.sl] || r.sl}{r.at ? ` · ${r.at}` : ""}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
