import React, { useEffect, useState } from "react";

// Prix de référence Home Depot (api/_hdref.js): affichage dans la fiche + essai sur 20 items.
const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
// Copie locale (localStorage) des résultats: la fiche les affiche tout de suite, même après un redémarrage de l'app.
const LS_KEY = "hdRefs_v1";
let cache = null, loading = null, fresh = false; // fresh = relu du serveur depuis l'ouverture de l'app
try { const d = JSON.parse(localStorage.getItem(LS_KEY) || "null"); if (d && typeof d === "object") cache = d; } catch (e) { /* ignore */ }
const subs = new Set();
const persist = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(cache || {})); } catch (e) { /* plein: tant pis */ } };
const emit = () => { persist(); subs.forEach((f) => f(cache)); };
// Copie locale de moins de 12 h = pas de relecture serveur (économise le CPU Vercel; « Revérifier » force la relecture)
const AT_KEY = "hdRefs_at";
const recent = () => { try { return Date.now() - (+localStorage.getItem(AT_KEY) || 0) < 12 * 3600000; } catch (e) { return false; } };
export function loadHdRefs(force) {
  if (cache && !force && (fresh || recent())) return Promise.resolve(cache);
  if (!loading || force) loading = fetch("/api/receipts-data?hdref=1").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => { if (d && typeof d === "object" && !d.error) { cache = d; fresh = true; try { localStorage.setItem(AT_KEY, String(Date.now())); } catch (e) { /* ignore */ } emit(); } return cache || {}; }).catch(() => { cache = cache || {}; return cache; }).finally(() => { loading = null; });
  return loading;
}
export const loadingNow = () => !!loading && !fresh;
export function useHdRefs(enabled = true) {
  const [v, setV] = useState(cache);
  useEffect(() => { if (!enabled) return; subs.add(setV); loadHdRefs(); return () => subs.delete(setV); }, [enabled]);
  return v;
}
export async function lookupHd(product) {
  const r = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "hdRef", product: { code: product.code, name: product.name, dim: product.dim, category: product.category } }) });
  const d = await r.json().catch(() => ({}));
  if (!d.ok) throw new Error(d.error || "Erreur");
  cache = { ...(cache || {}), [String(product.code)]: d.ref }; emit();
  return d.ref;
}

// Prix vu sur homedepot.ca, entré à la main
export async function saveHdManual(product, price) {
  const r = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "hdManual", code: product.code, name: product.name, price }) });
  const d = await r.json().catch(() => ({}));
  if (!d.ok) throw new Error(d.error || "Erreur");
  cache = { ...(cache || {}), [String(product.code)]: d.ref }; emit();
  return d.ref;
}

const confColor = (c) => (c >= 0.85 ? "#16a34a" : c >= 0.6 ? "#ca8a04" : "#c2410c");

// Ligne « 🏠 Home Depot (référence) » de la fiche d'un produit
export function HdRefRow({ C, product, onUseCost }) {
  const refs = useHdRefs(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const r = refs ? refs[String(product.code)] : undefined;
  const run = async () => { setBusy(true); setErr(""); try { await lookupHd(product); } catch (e) { setErr(e.message); } setBusy(false); };
  const fullCost = (Number(product.cost) || 0) + (Number(product.ringCost) || 0);
  const noteManual = async () => {
    const m = String(product.name || "").match(/(?:paquet|pqt|bo[iî]te|pack|sac)\s*(?:de|of)?\s*(\d{1,4})|\((\d{1,4})\s*(?:pk|pcs?|mcx|morceaux)\)/i);
    const n = m ? parseInt(m[1] || m[2], 10) : 1;
    const v = window.prompt(`Prix vu sur homedepot.ca pour ${n > 1 ? `ton paquet de ${n}` : "UNE pièce"} (ex. 4,29):`, r && r.f && !r.np ? String(r.p).replace(".", ",") : "");
    if (v == null || !String(v).trim()) return;
    setErr("");
    try { await saveHdManual(product, String(v).replace(/[^\d.,]/g, "")); } catch (e) { setErr(e.message); }
  };
  const waiting = refs == null || (r === undefined && loadingNow()); // pas encore lu: ne pas proposer « Chercher » pour rien
  const diff = r && r.f && !r.np && product.cost > 0 ? (r.p - product.cost) / product.cost : null;
  return (
    <div style={{ borderTop: `1px solid ${C.border}`, padding: "10px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
        <span style={{ fontWeight: 700 }}>🏠 Home Depot <span style={{ fontWeight: 400, fontSize: 12, color: C.textMuted }}>(référence, prix en magasin)</span></span>
        {r && r.f && !r.np && <span style={{ fontWeight: 700, fontSize: 16 }}>{money(r.p)}</span>}
      </div>
      {r && r.f && r.np && (
        <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2, lineHeight: 1.45 }}>
          <div style={{ color: "#b45309", fontWeight: 700 }}>Équivalent trouvé, mais Home Depot n'affiche pas le prix aux robots (il est chargé par la page): ouvre le lien pour le voir.</div>
          {r.n}{r.b ? " · " + r.b : ""} · vérifié le {String(r.at || "").slice(0, 10)}
          {r.u && <> · <a href={r.u} target="_blank" rel="noopener noreferrer" style={{ color: C.accent, fontWeight: 700 }}>voir le prix sur homedepot.ca</a></>}
        </div>
      )}
      {r && r.f && !r.np && (
        <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2, lineHeight: 1.45 }}>
          {r.ps !== "manuel" && ((r.v && r.ps !== "page") || (r.c || 0) < 0.85) ? <div style={{ color: "#b45309", fontWeight: 700, marginBottom: 2 }}>⚠️ Prix à vérifier: l'IA n'a pas pu lire le prix du jour sur la page{r.u ? " (ouvre le lien)" : ""}.</div> : null}
          {r.ou > 1 && <div style={{ fontWeight: 600, color: C.text }}>Prix pour ton paquet de {r.ou}</div>}
          {r.n}{r.b ? " · " + r.b : ""}{r.pk > 1 ? ` · vendu en paquet de ${r.pk}${r.pp ? " à " + money(r.pp) : ""}` : r.pp ? ` · ${money(r.pp)} l'unité` : ""}
          {diff != null && <span style={{ fontWeight: 700, color: diff >= 0 ? "#c2410c" : "#16a34a" }}> · {diff >= 0 ? "+" : "−"}{Math.abs(diff * 100).toFixed(0)} % vs ton coût</span>}
          {product.sell > 0 && <span> · ton prix de vente {money(product.sell)}{fullCost !== product.cost ? " (bagues incl.)" : ""}</span>}
          <div>
            {r.ps === "manuel" ? <span style={{ color: "#16a34a", fontWeight: 700 }}>✏️ Prix noté à la main le {String(r.at || "").slice(0, 10)}</span> : <><span style={{ color: confColor(r.c), fontWeight: 700 }}>Confiance {Math.round((r.c || 0) * 100)} %</span>
            {r.x ? " · " + r.x : ""} · vérifié le {String(r.at || "").slice(0, 10)}</>}
            {r.u && <> · <a href={r.u} target="_blank" rel="noopener noreferrer" style={{ color: C.accent }}>voir sur homedepot.ca</a></>}
          </div>
          {onUseCost && Number(r.p) > 0 && Math.abs(Number(r.p) - (Number(product.cost) || 0)) >= 0.005 && (
            <button onClick={() => onUseCost(Number(r.p))} style={{ marginTop: 6, padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.accent}`, background: C.card, color: C.accent, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>💲 Utiliser {money(r.p)} (Home Depot) comme coût</button>
          )}
        </div>
      )}
      {waiting && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>Chargement du prix Home Depot…</div>}
      {!waiting && !r && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>Pas encore cherché. La recherche automatique de nuit le fera, ou touche « Chercher » (≈ 20 s).</div>}
      {r && !r.f && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>Pas trouvé chez Home Depot ({r.x || "aucun équivalent"}) · {String(r.at || "").slice(0, 10)}</div>}
      {err && <div style={{ fontSize: 12, color: "#c2410c", marginTop: 2 }}>{err}</div>}
      <button onClick={run} disabled={busy || waiting} style={{ marginTop: 6, padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.accent, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
        {busy ? "Recherche sur homedepot.ca… (≈ 20 s)" : r ? "🔄 Revérifier le prix Home Depot" : "🌐 Chercher le prix Home Depot"}
      </button>
      <button onClick={noteManual} disabled={busy} style={{ marginTop: 6, marginLeft: 6, padding: "6px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
        ✏️ Noter le prix vu
      </button>
    </div>
  );
}

// Choix des 20 items de l'essai: PEX expansion (UPONOR), ProPress, ABS — raccords courants, sans bagues ni tuyaux déjà cherchés
export function pickTrial(catalog, refs, n = 20) {
  const all = Object.values(catalog || {}).filter((p) => p && p.name && p.cost > 0 && !/bague|j-clip/i.test(p.name) && !(refs && refs[String(p.code)]));
  const by = (re) => all.filter((p) => re.test(p.category || "") || re.test(p.name || "")).sort((a, b) => Number(a.code) - Number(b.code));
  const groups = [by(/uponor/i), by(/propress/i), by(/rough abs/i)];
  const quota = [7, 7, 6], out = [];
  groups.forEach((g, i) => out.push(...g.slice(0, quota[i])));
  return out.slice(0, n);
}

// Bouton d'essai + résultats (onglet 🏠 Home Depot du catalogue fournisseurs)
export function HdTrial({ C, catalog }) {
  const refs = useHdRefs(true);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState("");
  const STALE = 30 * 24 * 3600 * 1000;
  const prods = Object.values(catalog || {}).filter((p) => p && p.code && p.name);
  const packOf = (name) => { const m = String(name || "").match(/(?:paquet|pqt|bo[iî]te|pack|sac)\s*(?:de|of)?\s*(\d{1,4})|\((\d{1,4})\s*(?:pk|pcs?|mcx|morceaux)\)|(\d{1,4})\s*(?:-|\s)?pack\b/i); const n = m ? parseInt(m[1] || m[2] || m[3], 10) : 1; return n > 1 ? n : 1; }; // copie de api/_hdref.js
  // même règle que le serveur (hdBatch): absent, vieux de 30 jours, ou ancien résultat incertain / en paquet
  const left = prods.filter((p) => { const r = refs && refs[String(p.code)]; if (r && r.ps === "manuel") return false; if (!r || Date.now() - Date.parse(r.at || 0) >= STALE) return true; if (!r.f && /trop longue/.test(r.x || "") && Date.now() - Date.parse(r.at || 0) >= 2 * 86400000) return true; return (!r.v && r.f && (packOf(p.name) > 1 || (r.c || 0) < 0.85)) || (!r.f && /prix|price/i.test(r.x || "") && String(r.at) < "2026-12-19T02:44:52Z"); }).length;
  // Pendant la recherche sur le serveur, on relit les résultats aux 15 s
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => loadHdRefs(true), 15000);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => { if (running && left === 0) { setRunning(false); setMsg("✓ Tout le catalogue a un prix Home Depot."); } }, [running, left]);
  const start = async () => {
    if (!left) return alert("Tous les produits ont déjà un prix Home Depot de moins de 30 jours.");
    if (!window.confirm(`Chercher le prix Home Depot de ${left} produit(s)?\nÇa tourne sur le serveur: tu peux fermer l'app. Durée: environ ${Math.max(1, Math.round(left / 5 * 0.5))} min.\nCoût estimé: 2 à 4 ¢ par produit en crédits Anthropic (environ ${Math.round(left * 0.02)} à ${Math.round(left * 0.04)} $).`)) return;
    setMsg(""); setRunning(true);
    try {
      const r = await fetch("/api/email-import?hdall=1&chain=1").then((x) => x.json());
      if (r.busy) setMsg("Une recherche est déjà en cours sur le serveur; les résultats s'ajoutent ci-dessous.");
      else if (r.error || (r.errors && !r.done)) { setRunning(false); setMsg("Erreur: " + (r.error || r.lastError || "inconnue")); }
      loadHdRefs(true);
    } catch (e) { setMsg("La recherche continue sur le serveur; les résultats s'ajoutent ci-dessous."); }
  };
  const tried = Object.entries(refs || {}).map(([code, r]) => ({ code, r, p: (catalog || {})[code] })).filter((x) => x.p).sort((a, b) => String(b.r.at).localeCompare(String(a.r.at)));
  return (
    <div style={{ background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 10, padding: 12, marginBottom: 12 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>🌐 Prix de référence Home Depot</div>
      <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>L'IA cherche l'équivalent de tes produits sur homedepot.ca (même type, même diamètre). Ce n'est qu'une référence: tes coûts ne changent pas. Le prix s'affiche aussi dans la fiche de chaque produit.</div>
      <button onClick={start} disabled={running} style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: "#ea580c", color: "#fff", fontWeight: 700, cursor: "pointer", opacity: running ? 0.7 : 1 }}>
        {running ? `Recherche sur le serveur… ${prods.length - left}/${prods.length}` : `🌐 Chercher tout le catalogue (${left} restant${left > 1 ? "s" : ""})`}
      </button>
      <div style={{ fontSize: 12, color: C.textMuted, marginTop: 6 }}>{prods.length - left}/{prods.length} produits ont un prix Home Depot. Revérifié automatiquement une fois par mois.</div>
      {msg && <div style={{ fontSize: 13, color: msg.startsWith("Erreur") ? "#dc2626" : "#16a34a", marginTop: 6 }}>{msg}</div>}
      {tried.length > 0 && (
        <div style={{ marginTop: 10 }}>
          {tried.slice(0, 400).map(({ code, r, p }) => {
            const diff = r.f && !r.np && p.cost > 0 ? (r.p - p.cost) / p.cost : null;
            return (
              <div key={code} style={{ borderTop: `1px solid ${C.border}`, padding: "6px 0", fontSize: 13 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontWeight: 600 }}>{p.name} <span style={{ color: C.textMuted, fontWeight: 400 }}>{p.dim}</span></span>
                  <span style={{ whiteSpace: "nowrap" }}>coût {money(p.cost)} → <strong>{r.f && !r.np ? money(r.p) : r.np ? "prix sur le site" : "—"}</strong></span>
                </div>
                <div style={{ fontSize: 12, color: C.textMuted }}>
                  {r.f ? <>{r.n}{r.b ? " · " + r.b : ""}{r.pk > 1 ? ` · paquet de ${r.pk}` : ""} · <span style={{ color: confColor(r.c), fontWeight: 700 }}>{Math.round(r.c * 100)} %</span>{diff != null && <span style={{ fontWeight: 700, color: diff >= 0 ? "#c2410c" : "#16a34a" }}> · {diff >= 0 ? "+" : "−"}{Math.abs(diff * 100).toFixed(0)} %</span>}{r.u && <> · <a href={r.u} target="_blank" rel="noopener noreferrer" style={{ color: C.accent }}>lien</a></>}</> : <>Pas trouvé · {r.x}</>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
