import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildMonths, monthKeys, buildAlerts, margeMateriel, taxesEstimees, sortiesRecurrentes, resume, addMonths, monthName, shortMonth, money, money2 } from "./financeCalc";

// Page Finances: tableau de bord du mois, alertes, trésorerie et taxes. Données: /api/catalog-data?fin=1
const BLUE = "#257de0"; // main-d'œuvre
const ORANGE = "#f47230"; // matériel
const api = (body) =>
  fetch("/api/catalog-data?fin=1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => {
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Erreur " + r.status);
    return d;
  });
const fileToB64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => no(new Error("Lecture du fichier impossible")); r.readAsDataURL(f); });
const today = () => new Date().toLocaleDateString("en-CA");
const delta = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);

export default function Finances({ C, isMobile }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState("");
  const [log, setLog] = useState([]);
  const [notConnected, setNotConnected] = useState(false);
  const fileRef = useRef(null);
  const histRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const d = await fetch("/api/catalog-data?fin=1").then((r) => (r.ok ? r.json() : Promise.reject(new Error("Erreur " + r.status))));
      setData(d); setErr("");
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const M = useMemo(() => (data ? buildMonths(data) : {}), [data]);
  const keys = useMemo(() => monthKeys(M).filter((k) => k >= "2025-10"), [M]);
  const curKey = today().slice(0, 7);
  useEffect(() => { if (!key && keys.length) setKey(keys.includes(curKey) ? curKey : keys[keys.length - 1]); }, [keys, key, curKey]);

  const m = M[key];
  const prev = M[addMonths(key || curKey, -1)];
  const lastYear = M[addMonths(key || curKey, -12)];
  const alerts = useMemo(() => (data && key ? buildAlerts({ M, key, meta: data.meta || {} }) : []), [data, M, key]);
  const mm = key && data ? margeMateriel(M, key) : null;
  const tax = useMemo(() => (data ? taxesEstimees(data) : null), [data]);
  const sorties = useMemo(() => (data && key ? sortiesRecurrentes(data.bank, addMonths(key, 1)) : null), [data, key]);

  const card = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 14px", marginBottom: 10 };
  const h2 = { fontSize: 15, fontWeight: 700, color: C.text, margin: "16px 0 8px" };
  const btn = (primary) => ({ padding: "12px 14px", borderRadius: 10, border: primary ? "none" : `1px solid ${C.border}`, background: primary ? C.accent : C.inputBg, color: primary ? "white" : C.text, fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer", touchAction: "manipulation" });
  const addLog = (t) => setLog((l) => [...l, t].slice(-12));

  // ── Relevés PDF (chèques ou Visa): un à la fois ──
  const onFiles = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (!files.length) return;
    setBusy("rel"); setLog([]);
    for (const f of files) {
      if (f.size > 3.2 * 1024 * 1024) { addLog(`❌ ${f.name}: fichier trop gros (max 3 Mo)`); continue; }
      addLog(`⏳ Lecture de ${f.name}…`);
      try {
        const r = await api({ action: "statement", name: f.name, pdf: await fileToB64(f) });
        addLog(`✅ ${f.name}: relevé ${r.type === "visa" ? "Visa" : "chèques"} de ${monthName(r.month)} — ${r.added} nouvelles lignes (${r.read} lues)`);
      } catch (x) { addLog(`❌ ${f.name}: ${x.message}`); }
    }
    await load(); setBusy("");
  };

  // ── Fichier d'historique (.json) déjà préparé: chargé sans doublons ──
  const onHistory = async (e) => {
    const f = (e.target.files || [])[0];
    e.target.value = "";
    if (!f) return;
    setBusy("hist"); setLog([]);
    try {
      const j = JSON.parse(await f.text());
      const r = await api({ action: "seed", sales: j.sales, bank: j.bank, visa: j.visa, meta: j.meta });
      addLog(`✅ Historique chargé: ${r.sales || 0} factures, ${r.bank || 0} lignes chèques, ${r.visa || 0} lignes Visa.`);
    } catch (x) { addLog("❌ " + x.message); }
    await load(); setBusy("");
  };

  // ── Ventes Sage (courriels): boucle jusqu'à ce que tout soit lu ──
  const syncSales = async () => {
    setBusy("ventes"); setLog([]); setNotConnected(false);
    let added = 0, updated = 0;
    try {
      const first = !(data && data.sales && data.sales.length); // 1re fois: relit tout depuis octobre 2025
      for (let i = 0; i < (first ? 80 : 15); i++) {
        const r = await api({ action: "salesSync", days: first ? 400 : 45 });
        if (r.notConnected) { setNotConnected(true); addLog("❌ La boîte des ventes n'est pas encore connectée."); break; }
        added += r.added || 0; updated += r.updated || 0;
        if (r.errors && r.errors.length) addLog("⚠️ " + r.errors[0]);
        if (!r.remaining) { addLog(`✅ Ventes à jour: ${added} nouvelles factures, ${updated} mises à jour.`); break; }
        addLog(`⏳ ${r.remaining} courriels restants…`);
        if (r.errors && r.errors.length >= 3) break;
      }
    } catch (x) { addLog("❌ " + x.message); }
    await load(); setBusy("");
  };

  if (err) return <div style={{ ...card, color: "#dc2626" }}>Impossible de charger les finances: {err}</div>;
  if (!data) return <div style={{ ...card, color: C.textMuted }}>Chargement…</div>;
  const empty = !keys.length;
  const meta = data.meta || {};

  // ── Graphique 12 mois (ventes avant taxes: main-d'œuvre + matériel) ──
  const endKey = keys.includes(curKey) ? curKey : keys[keys.length - 1] || curKey;
  const chartKeys = Array.from({ length: 12 }, (_, i) => addMonths(endKey, i - 11));
  const maxV = Math.max(1, ...chartKeys.map((k) => (M[k] ? M[k].ventes : 0)));
  const W = 360, H = 150, bw = 22, gap = (W - bw * 12) / 11;
  const chart = (
    <svg viewBox={`0 0 ${W} ${H + 22}`} style={{ width: "100%", display: "block" }} role="img" aria-label="Ventes des 12 derniers mois">
      <line x1="0" x2={W} y1={H} y2={H} stroke={C.border} />
      {chartKeys.map((k, i) => {
        const v = M[k] || { mo: 0, mat: 0, ventes: 0 };
        const x = i * (bw + gap);
        const hMo = (Math.max(0, v.mo) / maxV) * (H - 8), hMat = (Math.max(0, v.mat) / maxV) * (H - 8);
        const sel = k === key;
        return (
          <g key={k} onClick={() => keys.includes(k) && setKey(k)} style={{ cursor: "pointer" }}>
            <rect x={x - 3} y={0} width={bw + 6} height={H + 22} fill="transparent" />
            <rect x={x} y={H - hMo} width={bw} height={hMo} fill={BLUE} opacity={sel ? 1 : 0.6} />
            <rect x={x} y={H - hMo - hMat - (hMo && hMat ? 2 : 0)} width={bw} height={hMat} fill={ORANGE} opacity={sel ? 1 : 0.6} rx={hMat > 4 ? 3 : 0} />
            {v.ventes > 0 && sel && <text x={x + bw / 2} y={Math.max(10, H - hMo - hMat - 6)} textAnchor="middle" fontSize="10" fontWeight="700" fill={C.text}>{Math.round(v.ventes / 1000)}k</text>}
            <text x={x + bw / 2} y={H + 14} textAnchor="middle" fontSize="9" fill={sel ? C.text : C.textMuted} fontWeight={sel ? 700 : 400}>{shortMonth(k)}</text>
          </g>
        );
      })}
    </svg>
  );

  const tile = (label, value, sub, color) => (
    <div style={{ ...card, marginBottom: 0, flex: "1 1 140px", minWidth: 0 }}>
      <div style={{ fontSize: 12, color: C.textMuted }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: color || C.text, margin: "2px 0" }}>{value}</div>
      <div style={{ fontSize: 12, color: C.textMuted }}>{sub}</div>
    </div>
  );
  const vsTxt = (cur, p, label) => { const d = delta(cur, p); return d === null ? "" : `${d >= 0 ? "▲" : "▼"} ${Math.abs(d)} % ${label}`; };

  return (
    <div style={{ paddingBottom: 24 }}>
      {/* Actions */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <input ref={fileRef} type="file" accept="application/pdf" multiple onChange={onFiles} style={{ display: "none" }} />
        <button disabled={!!busy} onClick={() => fileRef.current && fileRef.current.click()} style={{ ...btn(true), flex: "1 1 160px", opacity: busy ? 0.6 : 1 }}>{busy === "rel" ? "Lecture…" : "📄 Ajouter les relevés"}</button>
        <button disabled={!!busy} onClick={syncSales} style={{ ...btn(false), flex: "1 1 160px", opacity: busy ? 0.6 : 1 }}>{busy === "ventes" ? "Lecture…" : "🔄 Actualiser les ventes"}</button>
      </div>
      <input ref={histRef} type="file" accept=".json,application/json" onChange={onHistory} style={{ display: "none" }} />
      {log.length > 0 && (
        <div style={{ ...card, fontSize: 13, color: C.text, lineHeight: 1.5 }}>
          {log.map((l, i) => <div key={i}>{l}</div>)}
          {notConnected && <a href="/api/google-auth?account=ventes" style={{ color: C.accent, fontWeight: 700 }}>Connecter la boîte service.plomberierevolution@gmail.com →</a>}
        </div>
      )}

      {empty && <div style={{ ...card, color: C.textMuted }}>Aucune donnée pour l'instant. Ajoutez vos relevés et actualisez les ventes pour commencer.<div style={{ marginTop: 8 }}><button disabled={!!busy} onClick={() => histRef.current && histRef.current.click()} style={btn(false)}>📥 Charger un fichier d'historique</button></div></div>}

      {!empty && (
        <>
          {/* Sélecteur de mois */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "6px 0" }}>
            <button onClick={() => keys.includes(addMonths(key, -1)) && setKey(addMonths(key, -1))} style={{ ...btn(false), padding: "8px 14px" }} aria-label="Mois précédent">‹</button>
            <div style={{ fontSize: 17, fontWeight: 800, color: C.text, textTransform: "capitalize" }}>{monthName(key)}</div>
            <button onClick={() => keys.includes(addMonths(key, 1)) && setKey(addMonths(key, 1))} style={{ ...btn(false), padding: "8px 14px" }} aria-label="Mois suivant">›</button>
          </div>
          <div style={{ fontSize: 14, color: C.text, margin: "0 2px 10px" }}>{resume(M, key)}</div>

          {/* Alertes */}
          {alerts.length === 0 ? (
            <div style={{ ...card, borderColor: "#16a34a", color: C.text, fontSize: 14 }}>✅ Rien à signaler.</div>
          ) : alerts.map((a, i) => (
            <div key={i} style={{ ...card, borderLeft: `5px solid ${a.level === "rouge" ? "#dc2626" : "#f59e0b"}` }}>
              <div style={{ fontWeight: 700, color: C.text, fontSize: 14 }}>{a.level === "rouge" ? "🔴" : "🟠"} {a.title}</div>
              <div style={{ fontSize: 13, color: C.textMuted, marginTop: 2 }}>{a.text}</div>
            </div>
          ))}

          {/* Chiffres du mois */}
          <div style={h2}>Le mois en bref</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {tile("Ventes (avant taxes)", money(m ? m.ventes : 0), [vsTxt(m ? m.ventes : 0, prev ? prev.ventes : 0, "vs mois préc."), lastYear && lastYear.ventes && m ? vsTxt(m.ventes, lastYear.ventes, "vs l'an passé") : ""].filter(Boolean).join(" · ") || `${m ? m.nFact : 0} factures`)}
            {tile("Résultat estimé", (m && m.resultat < 0 ? "−" : "") + money(Math.abs(m ? m.resultat : 0)), "ventes − dépenses du mois", m && m.resultat < 0 ? "#dc2626" : "#16a34a")}
            {tile("Main-d'œuvre", money(m ? m.mo : 0), m && m.hrs ? `${Math.round(m.hrs)} h · ${money(m.mo / m.hrs)}/h` : "—")}
            {tile("Matériel vendu", money(m ? m.mat : 0), mm ? `Marge 6 mois: ${Math.round(mm.marge * 100)} %` : "—")}
            {tile("Encaissé", money(m ? m.encaisse : 0), m && m.hasBank ? "dépôts de clients" : "relevé manquant")}
          </div>
          <div style={{ ...card, marginTop: 10 }}>
            <div style={{ display: "flex", gap: 14, fontSize: 12, color: C.textMuted, marginBottom: 4 }}>
              <span><span style={{ display: "inline-block", width: 10, height: 10, background: BLUE, borderRadius: 2, marginRight: 4 }} />Main-d'œuvre</span>
              <span><span style={{ display: "inline-block", width: 10, height: 10, background: ORANGE, borderRadius: 2, marginRight: 4 }} />Matériel</span>
              <span style={{ marginLeft: "auto" }}>touchez un mois</span>
            </div>
            {chart}
          </div>

          {/* Où va l'argent */}
          {m && m.depenses > 0 && (
            <>
              <div style={h2}>Où va l'argent ce mois-ci</div>
              <div style={card}>
                {[["Matériel acheté", m.achatsMat], ["Paie / retraits", m.paie], ["Retenues à la source", m.retenues], ["CCQ", m.ccq], ["Véhicules et essence", m.vehicule], ["Assurances", m.assurance], ["Loyer", m.loyer], ["Autres", m.autres]].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([l, v]) => (
                  <div key={l} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: C.text, padding: "3px 0" }}><span>{l}</span><b>{money(v)}</b></div>
                ))}
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: C.text, padding: "6px 0 0", borderTop: `1px solid ${C.border}`, marginTop: 4 }}><span>Total des dépenses</span><b>{money(m.depenses)}</b></div>
                {(!m.hasBank || !m.hasVisa) && <div style={{ fontSize: 12, color: "#b45309", marginTop: 6 }}>⚠️ Relevé {!m.hasBank && !m.hasVisa ? "chèques et Visa" : !m.hasBank ? "chèques" : "Visa"} manquant: les dépenses sont sous-estimées.</div>}
              </div>
            </>
          )}

          {/* Trésorerie et taxes */}
          <div style={h2}>Trésorerie et taxes à venir</div>
          <div style={card}>
            {meta.balance && meta.balance.cheque && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: C.text, padding: "3px 0" }}><span>Solde chèques ({meta.balance.cheque.date})</span><b>{money2(meta.balance.cheque.amt)}</b></div>}
            {meta.balance && meta.balance.marge && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: C.text, padding: "3px 0" }}><span>Marge de crédit utilisée ({meta.balance.marge.date})</span><b>{money2(meta.balance.marge.amt)} / {money(meta.balance.marge.limit || 70000)}</b></div>}
            {tax && tax.derniere && (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: C.text, padding: "3px 0" }}><span>TPS/TVQ à remettre (estimé)</span><b style={{ color: "#b45309" }}>{money(tax.net)}</b></div>
                <div style={{ fontSize: 12, color: C.textMuted }}>Depuis le {tax.depuis}: perçu {money(tax.collecte)} − crédits sur achats ≈ {money(tax.credit)}. Prochaine remise vers le {tax.echeance}. Dernière: {money(tax.derniere.amt)} le {tax.derniere.date}.</div>
              </>
            )}
          </div>
          {sorties && sorties.rows.length > 0 && (
            <div style={card}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 4 }}>Sorties habituelles par mois (moyenne 3 mois)</div>
              {sorties.rows.map((r) => <div key={r.cat} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.text, padding: "2px 0" }}><span>{r.label}</span><span>{money(r.avg)}</span></div>)}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.text, padding: "4px 0 0", borderTop: `1px solid ${C.border}`, marginTop: 4 }}><b>Total</b><b>{money(sorties.total)}</b></div>
              {meta.balance && meta.balance.cheque && sorties.total > 0 && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 4 }}>Le solde actuel couvre environ {(meta.balance.cheque.amt / (sorties.total / 4.33)).toFixed(1)} semaines de ces sorties, sans nouvelle entrée.</div>}
            </div>
          )}

          <div style={{ fontSize: 11, color: C.textMuted, marginTop: 8, lineHeight: 1.5 }}>
            <button disabled={!!busy} onClick={() => histRef.current && histRef.current.click()} style={{ background: "none", border: "none", color: C.accent, padding: 0, fontFamily: "inherit", fontSize: 11, cursor: "pointer", textDecoration: "underline" }}>📥 Charger un fichier d'historique</button><br />
            Estimations: dépenses = relevés chèques + Visa; achats ramenés avant taxes; paiements Visa, avances de marge, prêt et remises de taxes ne sont pas des dépenses. La paie inclut les virements hebdomadaires (à confirmer avec les comptables). Relevés chargés — chèques: {(meta.cheque || []).length} mois, Visa: {(meta.visa || []).length} mois.
          </div>
        </>
      )}
    </div>
  );
}
