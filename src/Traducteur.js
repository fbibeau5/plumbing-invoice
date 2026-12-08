import React, { useEffect, useMemo, useState } from "react";
import { useAllSupplierItems } from "./SupplierToCatalog";
import { searchSupplierRows, normS } from "./CatalogSections";
import { EmailPdfs } from "./PdfPages";

const slugOf = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "inconnu";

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
  const [byInvoice, setByInvoice] = useState({}); // fournisseur|n° de facture → id du reçu (PDF dans Gmail)
  const [viewId, setViewId] = useState("");
  const [ren, setRen] = useState(null); // { key, text } renommage en cours d'un résultat web
  const [web, setWeb] = useState(null); // { done, total } pendant l'essai de recherche web

  useEffect(() => {
    fetch("/api/receipts-data").then((r) => r.json()).then((list) => {
      const m = {};
      (Array.isArray(list) ? list : []).forEach((r) => { if (r.gmailMessageId && r.invoiceNumber) m[slugOf(r.supplier) + "|" + String(r.invoiceNumber).trim()] = r.id; });
      setByInvoice(m);
    }).catch(() => {});
  }, []);
  useEffect(() => { fetch("/api/receipts-data?translator=1").then((r) => r.json()).then((d) => setRules(Array.isArray(d) ? d : [])).catch(() => setRules([])); }, []);

  const keyOf = (r) => r.sl + "|" + r.it.k;
  const supNames = useMemo(() => { const m = {}; (rows || []).forEach((r) => { m[r.sl] = r.name; }); return m; }, [rows]);
  const queue = useMemo(() => {
    const base = (rows || []).filter((r) => !r.it.sc && !r.it.ig);
    const list = q.trim() ? searchSupplierRows(base, q) : base;
    return [...list].sort((a, b) => (a.it.wr ? 0 : 1) - (b.it.wr ? 0 : 1) || (a.it.wr && b.it.wr ? a.it.wr.c - b.it.wr.c : (b.it.n || 0) - (a.it.n || 0)));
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
  // Essai: 20 items sans résultat web, 2 à la fois (chaque recherche prend 15 à 45 s)
  const runWeb = async () => {
    const todo = queue.filter((r) => !r.it.wr && !r.it.wx).slice(0, 20);
    if (!todo.length) { setMsg("Rien à chercher: tous les items de la liste ont déjà un résultat."); return; }
    setMsg(""); setWeb({ done: 0, total: todo.length, err: 0 });
    let next = 0, done = 0, err = 0, lastErr = "";
    const worker = async () => {
      while (next < todo.length) {
        const r = todo[next++];
        try {
          const d = await post({ action: "webId", slug: r.sl, k: r.it.k });
          if (d.ok) r.it.wr = d.wr; else { err++; lastErr = d.error || ""; }
        } catch (e) { err++; lastErr = e.message; }
        done++; setWeb({ done, total: todo.length, err }); bump((n) => n + 1);
      }
    };
    await Promise.all([worker(), worker()]);
    setWeb(null);
    setMsg(err ? `Terminé avec ${err} erreur${err > 1 ? "s" : ""}${lastErr ? " (" + lastErr + ")" : ""}.` : `✓ ${todo.length} items cherchés. Vérifie les résultats ci-dessous.`);
  };
  const decide = async (r, accept, name) => {
    const prev = r.it.wr;
    if (accept && name) { r.it.s = name; r.it.ig = true; r.it.ok = true; if (prev.g) r.it.sg = prev.g; setRen(null); }
    else if (accept) {
      if (prev.m) { r.it.sc = prev.m; r.it.s = prev.mn || prev.n; r.it.man = true; }
      else { r.it.s = prev.n; r.it.ig = true; r.it.ok = true; }
    } else r.it.wx = true;
    delete r.it.wr; bump((n) => n + 1);
    try { await post({ action: "webDecide", slug: r.sl, k: r.it.k, accept, name: name || undefined }); } catch (e) { r.it.wr = prev; bump((n) => n + 1); }
  };
  const acceptHigh = async () => {
    setBusy(true); setMsg("");
    try {
      const p = await post({ action: "webAcceptMin", min: 0.55, dry: true });
      if (!p.n) { setMsg("Aucun résultat à 55 % ou plus."); setBusy(false); return; }
      const ex = (p.sample || []).map((x) => `• ${String(x.d).slice(0, 38)} → ${String(x.n).slice(0, 40)}`).join("\n");
      if (!window.confirm(`Accepter ${p.n} résultats à 55 % de confiance ou plus (dont ${p.linked} reliés à ton catalogue)?\n\nExemples:\n${ex}`)) { setBusy(false); return; }
      const d = await post({ action: "webAcceptMin", min: 0.55 });
      (rows || []).forEach((r) => {
        const w = r.it.wr;
        if (!w || !(w.c >= 0.55)) return;
        if (w.m) { r.it.sc = w.m; r.it.s = w.mn || w.n; r.it.man = true; } else { r.it.s = w.n; r.it.ig = true; r.it.ok = true; }
        delete r.it.wr;
      });
      bump((n) => n + 1);
      setMsg(`✓ ${d.n} résultats acceptés (${d.linked} reliés au catalogue).`);
    } catch (e) { setMsg("Erreur: " + e.message); }
    setBusy(false);
  };
  const webCount = (rows || []).filter((r) => r.it.wr).length;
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
          <div style={{ ...card, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button disabled={!!web || !rows} onClick={runWeb} style={{ ...btn(true), opacity: web || !rows ? 0.6 : 1 }}>
              {web ? `🌐 Recherche… ${web.done}/${web.total}` : "🌐 Essai: chercher sur le web (20 items)"}
            </button>
            <div style={{ fontSize: 12, color: C.textMuted, flex: 1, minWidth: 160 }}>
              L'IA cherche chaque item sur le web et te propose un nom et sa source. Rien n'est changé avant ton « Accepter ».{webCount ? ` ${webCount} résultat${webCount > 1 ? "s" : ""} à vérifier.` : ""}
            </div>
            {webCount > 0 && <button disabled={busy} onClick={acceptHigh} style={{ ...btn(false), width: "100%", opacity: busy ? 0.6 : 1 }}>✓ Accepter tous ceux à 55 % et plus</button>}
          </div>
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
                {(r.it.h || []).filter((h) => h[3] && byInvoice[slugOf(r.name) + "|" + String(h[3]).trim()]).slice(0, 3).map((h, i) => (
                  <button key={i} onClick={() => setViewId(byInvoice[slugOf(r.name) + "|" + String(h[3]).trim()])} style={{ ...btn(false), padding: "5px 9px", fontSize: 12, marginTop: 6, marginRight: 6 }}>📄 Voir la facture {h[3]} ({h[0]})</button>
                ))}
                {r.it.s && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>L'IA pense: {r.it.s}{r.it.sd ? ` — ${r.it.sd}` : ""}</div>}
                {r.it.wr && (
                  <div style={{ marginTop: 8, padding: 8, borderRadius: 8, border: `1px solid ${C.accent}`, display: "flex", gap: 10 }}>
                    {r.it.wr.i && <img src={r.it.wr.i} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} style={{ width: 64, height: 64, objectFit: "contain", background: "#fff", borderRadius: 6, flexShrink: 0 }} />}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, color: r.it.wr.c >= 0.85 ? C.green || C.text : r.it.wr.c >= 0.6 ? C.text : "#d33" }}>
                        🌐 Confiance {Math.round(r.it.wr.c * 100)} %{r.it.wr.m ? " · relié au catalogue" : ""}
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: C.text, overflowWrap: "anywhere" }}>{r.it.wr.m ? r.it.wr.mn : r.it.wr.n}</div>
                      {r.it.wr.d && !r.it.wr.m && <div style={{ fontSize: 12, color: C.textMuted }}>{r.it.wr.d}</div>}
                      {r.it.wr.u && <a href={r.it.wr.u} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: C.accent, overflowWrap: "anywhere" }}>Source: {String(r.it.wr.u).replace(/^https?:\/\/(www\.)?/, "").slice(0, 50)}</a>}
                      {ren && ren.key === k ? (
                        <div style={{ marginTop: 6 }}>
                          <input value={ren.text} onChange={(e) => setRen({ key: k, text: e.target.value })} placeholder="Nom de l'item" style={{ ...inp, marginBottom: 6 }} />
                          <div style={{ display: "flex", gap: 8 }}>
                            <button disabled={!ren.text.trim()} onClick={() => decide(r, true, ren.text.trim())} style={{ ...btn(true), opacity: ren.text.trim() ? 1 : 0.6 }}>💾 Enregistrer</button>
                            <button onClick={() => setRen(null)} style={btn(false)}>Annuler</button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                          <button onClick={() => decide(r, true)} style={btn(true)}>✓ Accepter</button>
                          <button onClick={() => setRen({ key: k, text: r.it.wr.m ? r.it.wr.mn : r.it.wr.n })} style={btn(false)}>✏️ Renommer</button>
                          <button onClick={() => decide(r, false)} style={btn(false)}>✗ Rejeter</button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                {!isOpen && !r.it.wr && (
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
