import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MaterialCheck from "./MaterialCheck";
import { detailMO, detailMat, buildMonths, monthKeys, buildAlerts, margeMateriel, taxesEstimees, sortiesRecurrentes, resume, addMonths, monthName, shortMonth, money, money2, sumPeriod, monthYear, hPerWeek, HEURES_PAYEES } from "./financeCalc";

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
  const [detail, setDetail] = useState(""); // "" | "mo" | "mat"
  const [mode, setMode] = useState(() => localStorage.getItem("finMode") || "mois"); // "mois" | "periode"
  const [from, setFrom] = useState(() => localStorage.getItem("finFrom") || "");
  const [to, setTo] = useState(() => localStorage.getItem("finTo") || "");
  useEffect(() => { localStorage.setItem("finMode", mode); if (from) localStorage.setItem("finFrom", from); if (to) localStorage.setItem("finTo", to); }, [mode, from, to]);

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
  // Période: par défaut, l'année fiscale en cours (1er oct. → aujourd'hui), bornée aux mois connus
  useEffect(() => {
    if (!keys.length) return;
    const first = keys[0], last = keys[keys.length - 1];
    const clamp = (k) => (k < first ? first : k > last ? last : k);
    if (!from || !keys.includes(from)) { const y = +curKey.slice(0, 4) - (+curKey.slice(5, 7) >= 10 ? 0 : 1); setFrom(clamp(`${y}-10`)); }
    if (!to || !keys.includes(to)) setTo(clamp(curKey));
  }, [keys, from, to, curKey]);
  const P = useMemo(() => (mode === "periode" && from && to ? sumPeriod(M, from, to) : null), [mode, M, from, to]);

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

  const tile = (label, value, sub, color, onClick) => (
    <div onClick={onClick} role={onClick ? "button" : undefined} style={{ ...card, marginBottom: 0, flex: "1 1 140px", minWidth: 0, cursor: onClick ? "pointer" : "default", touchAction: "manipulation" }}>
      <div style={{ fontSize: 12, color: C.textMuted }}>{label}{onClick ? " ›" : ""}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: color || C.text, margin: "2px 0" }}>{value}</div>
      <div style={{ fontSize: 12, color: C.textMuted }}>{sub}</div>
    </div>
  );
  const hwTile = (hrs, ks) => {
    const hw = hPerWeek(hrs, ks);
    const pct = hw ? Math.round((hw / HEURES_PAYEES) * 100) : null;
    return tile("Heures facturées par plombier", hw ? `${hw.toFixed(1).replace(".", ",")} h / sem.` : "—", hw ? `${pct} % des ${HEURES_PAYEES} h payées` : "aucune heure facturée", hw ? (pct < 70 ? "#dc2626" : pct < 85 ? "#d97706" : "#16a34a") : undefined);
  };
  const vsTxt = (cur, p, label) => { const d = delta(cur, p); return d === null ? "" : `${d >= 0 ? "▲" : "▼"} ${Math.abs(d)} % ${label}`; };

  // ── Détail main-d'œuvre / matériel ──
  const row = (a, b, bold, color) => <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, color: color || C.text, padding: "3px 0", fontWeight: bold ? 700 : 400 }}><span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{a}</span><span style={{ whiteSpace: "nowrap" }}>{b}</span></div>;
  const barRow = (a, v, max, color, right) => (
    <div key={a} style={{ padding: "3px 0" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, color: C.text }}><span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a}</span><b style={{ whiteSpace: "nowrap" }}>{right}</b></div>
      <div style={{ height: 6, background: C.border, borderRadius: 3, marginTop: 2 }}><div style={{ height: 6, width: `${Math.max(2, Math.min(100, (v / (max || 1)) * 100))}%`, background: color, borderRadius: 3 }} /></div>
    </div>
  );
  const backBtn = <button onClick={() => setDetail("")} style={{ ...btn(false), padding: "8px 14px", marginBottom: 8 }}>‹ Retour au tableau de bord</button>;
  let detailView = null;
  if (detail === "mo" && data) {
    const d = detailMO({ sales: data.sales, M, key });
    const maxMo = Math.max(1, ...d.months.map((x) => x.mo));
    detailView = (
      <>
        {backBtn}
        <div style={h2}>Main-d'œuvre — {monthName(key)}</div>
        <div style={card}>
          {row("Main-d'œuvre vendue", <b>{money(m ? m.mo : 0)}</b>)}
          {row("Heures facturées (durée sur place)", m && m.hq ? `${Math.round(m.hq)} h` : "—")}
          {row("Heures-plombier (2 plombiers = 2 h)", m && m.hrs ? `${Math.round(m.hrs)} h` : "—")}
          {row("$ par heure facturée", m && m.hq ? `${money(m.mo / m.hq)}/h` : "—")}
          {row("$ par heure-plombier", m && m.hrs ? <b>{money(m.mo / m.hrs)}/h</b> : "—")}
          {m && m.hq > 0 && row("Heures en équipe de 2 / seul", `${Math.round(d.team)} h / ${Math.round(d.solo)} h`)}
          {row("Factures avec main-d'œuvre", d.inv.length)}
          {d.noH.n > 0 && row("Sans heures (forfaits)", `${d.noH.n} · ${money(d.noH.mo)}`)}
          <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Ce sont des heures <b>facturées</b>, pas les heures réellement travaillées (déplacements et temps non facturé non comptés).</div>
          {d.hasBank && <div style={{ borderTop: `1px solid ${C.border}`, marginTop: 6, paddingTop: 6 }}>
            {row("Coût de la paie (paie + retenues + CCQ)", money(d.cout))}
            {row("Main-d'œuvre vendue − paie", (d.marge < 0 ? "−" : "") + money(Math.abs(d.marge)), true, d.marge < 0 ? "#dc2626" : "#16a34a")}
            <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>La paie inclut les virements hebdomadaires (à confirmer avec les comptables). Ne tient pas compte du matériel ni des autres dépenses.</div>
          </div>}
        </div>
        {d.clients.length > 0 && <>
          <div style={h2}>Clients du mois</div>
          <div style={card}>{d.clients.map((c) => barRow(c.name, c.v, d.clients[0].v, BLUE, money(c.v)))}</div>
        </>}
        <div style={h2}>Factures du mois</div>
        <div style={card}>
          {d.inv.length === 0 && <div style={{ fontSize: 13, color: C.textMuted }}>Aucune facture avec main-d'œuvre ce mois-ci.</div>}
          {d.inv.map((x) => <div key={x.f} style={{ padding: "4px 0", borderBottom: `1px solid ${C.border}` }}>
            {row(`${x.cl || "—"}`, <b>{money(x.mo)}</b>)}
            <div style={{ fontSize: 11, color: C.textMuted }}>{x.f} · {x.d}{x.h > 0 ? ` · ${Math.round(x.hq * 10) / 10} h facturées · ${money(x.rate)}/h par plombier` : " · forfait"}</div>
          </div>)}
        </div>
        <div style={h2}>12 derniers mois</div>
        <div style={card}>
          {d.months.map((x) => barRow(`${shortMonth(x.key)} ${x.key.slice(2, 4)}`, x.mo, maxMo, BLUE, `${money(x.mo)}${x.h ? ` · ${Math.round(x.hq)} h · ${money(x.rate)}/h-plombier` : ""}`))}
        </div>
      </>
    );
  } else if (detail === "mat" && data) {
    const d = detailMat({ sales: data.sales, bank: data.bank, visa: data.visa, M, key });
    const maxV = Math.max(1, ...d.months.map((x) => Math.max(x.vendu, x.achete)));
    const maxA = d.achats.length ? d.achats[0].v : 1;
    detailView = (
      <>
        {backBtn}
        <div style={h2}>Matériel — {monthName(key)}</div>
        <div style={card}>
          {row("Matériel vendu", <b>{money(m ? m.mat : 0)}</b>)}
          {row("Matériel acheté (avant taxes)", money(m ? m.achatsMat : 0))}
          {d.mm && row("Marge sur 6 mois", `${Math.round(d.mm.marge * 100)} % (acheté ${money(d.mm.achats)} / vendu ${money(d.mm.vendu)})`, true, d.mm.ratio > 0.85 ? "#dc2626" : "#16a34a")}
          <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Un mois seul est trompeur: les fournisseurs sont payés en bloc, souvent le mois suivant. Fiez-vous à la marge sur 6 mois.</div>
        </div>
        <div style={h2}>Achats du mois par fournisseur</div>
        <div style={card}>
          {d.achats.length === 0 && <div style={{ fontSize: 13, color: C.textMuted }}>Aucun achat de matériel trouvé (relevé manquant?).</div>}
          {d.achats.map((a) => barRow(a.name, a.v, maxA, ORANGE, money(a.v)))}
        </div>
        <div style={h2}>Factures du mois</div>
        <div style={card}>
          {d.inv.length === 0 && <div style={{ fontSize: 13, color: C.textMuted }}>Aucune facture avec matériel ce mois-ci.</div>}
          {d.inv.map((x) => <div key={x.f} style={{ padding: "4px 0", borderBottom: `1px solid ${C.border}` }}>
            {row(`${x.cl || "—"}`, <b>{money(x.ma)}</b>)}
            <div style={{ fontSize: 11, color: C.textMuted }}>{x.f} · {x.d}{x.part !== null ? ` · ${Math.round(x.part * 100)} % de la facture (${money(x.s)})` : ""}</div>
          </div>)}
        </div>
        <div style={h2}>12 derniers mois</div>
        <div style={card}>
          <div style={{ display: "flex", gap: 14, fontSize: 12, color: C.textMuted, marginBottom: 4 }}>
            <span><span style={{ display: "inline-block", width: 10, height: 10, background: ORANGE, borderRadius: 2, marginRight: 4 }} />Vendu</span>
            <span><span style={{ display: "inline-block", width: 10, height: 10, background: C.textMuted, borderRadius: 2, marginRight: 4 }} />Acheté</span>
          </div>
          {d.months.map((x) => (
            <div key={x.key} style={{ padding: "3px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.text }}><span>{shortMonth(x.key)} {x.key.slice(2, 4)}</span><span>{money(x.vendu)} / {money(x.achete)}{x.marge6 !== null ? ` · marge 6 m. ${Math.round(x.marge6 * 100)} %` : ""}</span></div>
              <div style={{ height: 5, width: `${Math.max(1, (x.vendu / maxV) * 100)}%`, background: ORANGE, borderRadius: 3, marginTop: 2 }} />
              <div style={{ height: 5, width: `${Math.max(1, (x.achete / maxV) * 100)}%`, background: C.textMuted, borderRadius: 3, marginTop: 2 }} />
            </div>
          ))}
        </div>
      </>
    );
  }

  // ── Vue « Une période » (plusieurs mois additionnés) ──
  function periodView() {
    if (!P) return null;
    const n = P.months.length;
    const sel = { padding: "8px 10px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontFamily: "inherit", fontSize: 14, flex: "1 1 120px", minWidth: 0 };
    const first = keys[0], last = keys[keys.length - 1];
    const clamp = (k) => (k < first ? first : k > last ? last : k);
    const fy = (y) => [clamp(`${y}-10`), clamp(`${y + 1}-09`)];
    const yNow = +curKey.slice(0, 4) - (+curKey.slice(5, 7) >= 10 ? 0 : 1);
    const presets = [
      ["Année fiscale en cours", [clamp(`${yNow}-10`), clamp(curKey)]],
      [`Année fiscale ${yNow - 1}-${String(yNow).slice(2)}`, fy(yNow - 1)],
      ["12 derniers mois", [clamp(addMonths(curKey, -11)), clamp(curKey)]],
      [`Année ${curKey.slice(0, 4)}`, [clamp(`${curKey.slice(0, 4)}-01`), clamp(`${curKey.slice(0, 4)}-12`)]],
    ].filter(([, [a, b]], i, arr) => a < b && arr.findIndex(([, [c, d]]) => c === a && d === b) === i);
    const mx = Math.max(1, ...P.months.map((x) => Math.max(x.ventes, x.depenses)));
    const signed = (v) => (v < 0 ? "−" : "") + money(Math.abs(v));
    const missing = [...new Set([...P.noBank, ...P.noVisa])].sort();
    const mmP = P.mat > 0 ? 1 - P.achatsMat / P.mat : null;
    return (
      <>
        <div style={{ ...card, marginBottom: 8 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, color: C.textMuted }}>De</span>
            <select value={from} onChange={(e) => setFrom(e.target.value)} style={sel}>{keys.map((k) => <option key={k} value={k}>{monthName(k)}</option>)}</select>
            <span style={{ fontSize: 13, color: C.textMuted }}>à</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} style={sel}>{keys.map((k) => <option key={k} value={k}>{monthName(k)}</option>)}</select>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
            {presets.map(([l, [a, b]]) => <button key={l} onClick={() => { setFrom(a); setTo(b); }} style={{ ...btn(from === a && to === b), padding: "6px 10px", fontSize: 12 }}>{l}</button>)}
          </div>
          <div style={{ fontSize: 11, color: C.textMuted, marginTop: 6 }}>Données disponibles depuis {monthName(first)}.</div>
        </div>
        <div style={{ fontSize: 14, color: C.text, margin: "0 2px 10px" }}>
          <b style={{ textTransform: "capitalize" }}>{monthYear(P.months[0].key)} → {monthYear(P.months[n - 1].key)}</b> ({n} mois): ventes de {money(P.ventes)}{(P.hasBank || P.hasVisa) ? `; résultat estimé ${P.resultat >= 0 ? "+" : "−"}${money(Math.abs(P.resultat))}` : ""}.
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {tile("Ventes (avant taxes)", money(P.ventes), `${P.nFact} factures · moyenne ${money(P.ventes / n)}/mois`)}
          {tile("Résultat estimé", signed(P.resultat), `ventes − dépenses · ${signed(P.resultat / n)}/mois`, P.resultat < 0 ? "#dc2626" : "#16a34a")}
          {tile("Main-d'œuvre", money(P.mo), P.hrs ? `${Math.round(P.hq)} h facturées · ${money(P.mo / P.hrs)}/h par plombier` : "—")}
          {hwTile(P.hrs, P.months.map((x) => x.key))}
          {tile("Matériel vendu", money(P.mat), mmP !== null ? `acheté ${money(P.achatsMat)} · marge ${Math.round(mmP * 100)} %` : "—")}
          {tile("Encaissé", money(P.encaisse), "dépôts de clients")}
          {tile("Dépenses", money(P.depenses), `moyenne ${money(P.depenses / n)}/mois`)}
        </div>
        {missing.length > 0 && <div style={{ ...card, marginTop: 10, fontSize: 12, color: "#b45309" }}>⚠️ Relevé manquant pour {missing.map(monthYear).join(", ")} ({P.noBank.length ? `chèques: ${P.noBank.length} mois` : ""}{P.noBank.length && P.noVisa.length ? ", " : ""}{P.noVisa.length ? `Visa: ${P.noVisa.length} mois` : ""}): les dépenses de la période sont sous-estimées et le résultat paraît meilleur qu'en réalité.</div>}
        {P.depenses > 0 && (
          <>
            <div style={h2}>Où va l'argent sur la période</div>
            <div style={card}>
              {[["Matériel acheté", P.achatsMat], ["Paie / retraits", P.paie], ["Retenues à la source", P.retenues], ["CCQ", P.ccq], ["Véhicules et essence", P.vehicule], ["Assurances", P.assurance], ["Loyer", P.loyer], ["Autres", P.autres]].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([l, v]) => (
                <div key={l} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: C.text, padding: "3px 0" }}><span>{l}</span><span><b>{money(v)}</b> <span style={{ fontSize: 12, color: C.textMuted }}>({Math.round((v / P.depenses) * 100)} %)</span></span></div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: C.text, padding: "6px 0 0", borderTop: `1px solid ${C.border}`, marginTop: 4 }}><span>Total des dépenses</span><b>{money(P.depenses)}</b></div>
              <div style={{ fontSize: 12, color: C.textMuted, marginTop: 6 }}>Hors dépenses (pour info): remises TPS/TVQ {money(P.taxesRemises)} · prêt {money(P.pret)}.</div>
            </div>
          </>
        )}
        <div style={h2}>Mois par mois</div>
        <div style={card}>
          <div style={{ display: "flex", gap: 14, fontSize: 12, color: C.textMuted, marginBottom: 4 }}>
            <span><span style={{ display: "inline-block", width: 10, height: 10, background: BLUE, borderRadius: 2, marginRight: 4 }} />Ventes</span>
            <span><span style={{ display: "inline-block", width: 10, height: 10, background: C.textMuted, borderRadius: 2, marginRight: 4 }} />Dépenses</span>
            <span style={{ marginLeft: "auto" }}>touchez un mois</span>
          </div>
          {P.months.map((x) => (
            <div key={x.key} onClick={() => { if (keys.includes(x.key)) { setKey(x.key); setMode("mois"); } }} style={{ padding: "4px 0", cursor: "pointer", borderBottom: `1px solid ${C.border}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: C.text }}>
                <span style={{ textTransform: "capitalize", whiteSpace: "nowrap" }}>{monthYear(x.key)}</span>
                <span style={{ textAlign: "right" }}>{money(x.ventes)} / {money(x.depenses)} · <b style={{ color: x.resultat < 0 ? "#dc2626" : "#16a34a" }}>{signed(x.resultat)}</b>{!x.hasBank || !x.hasVisa ? " ⚠️" : ""}</span>
              </div>
              {hPerWeek(x.hrs, [x.key]) && <div style={{ fontSize: 11, color: C.textMuted }}>{hPerWeek(x.hrs, [x.key]).toFixed(1).replace(".", ",")} h facturées / plombier / sem.</div>}
              <div style={{ height: 5, width: `${Math.max(1, (x.ventes / mx) * 100)}%`, background: BLUE, borderRadius: 3, marginTop: 2 }} />
              <div style={{ height: 5, width: `${Math.max(1, (x.depenses / mx) * 100)}%`, background: C.textMuted, borderRadius: 3, marginTop: 2 }} />
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.text, padding: "6px 0 0", fontWeight: 700 }}><span>Total</span><span>{money(P.ventes)} / {money(P.depenses)} · <span style={{ color: P.resultat < 0 ? "#dc2626" : "#16a34a" }}>{signed(P.resultat)}</span></span></div>
          <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>Heures par plombier = heures-plombier facturées ÷ 2 plombiers ÷ semaines du mois. Ventes / dépenses · résultat. ⚠️ = relevé chèques ou Visa manquant ce mois-là.</div>
        </div>
      </>
    );
  }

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
          {/* Un mois / une période */}
          <div style={{ display: "flex", gap: 6, margin: "4px 0 6px" }}>
            {[["mois", "📅 Un mois"], ["periode", "🗓️ Une période"]].map(([v, l]) => (
              <button key={v} onClick={() => { setMode(v); setDetail(""); }} style={{ ...btn(mode === v), flex: 1, padding: "8px 10px" }}>{l}</button>
            ))}
          </div>
          {mode === "periode" ? periodView() : (<>
          {/* Sélecteur de mois */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "6px 0" }}>
            <button onClick={() => keys.includes(addMonths(key, -1)) && setKey(addMonths(key, -1))} style={{ ...btn(false), padding: "8px 14px" }} aria-label="Mois précédent">‹</button>
            <div style={{ fontSize: 17, fontWeight: 800, color: C.text, textTransform: "capitalize" }}>{monthName(key)}</div>
            <button onClick={() => keys.includes(addMonths(key, 1)) && setKey(addMonths(key, 1))} style={{ ...btn(false), padding: "8px 14px" }} aria-label="Mois suivant">›</button>
          </div>
          <div style={{ fontSize: 14, color: C.text, margin: "0 2px 10px" }}>{resume(M, key)}</div>

          {detail ? detailView : (<>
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
            {tile("Main-d'œuvre", money(m ? m.mo : 0), m && m.hrs ? `${Math.round(m.hq)} h facturées · ${money(m.mo / m.hrs)}/h par plombier` : "—", undefined, () => setDetail("mo"))}
            {hwTile(m ? m.hrs : 0, [key])}
            {tile("Matériel vendu", money(m ? m.mat : 0), mm ? `Marge 6 mois: ${Math.round(mm.marge * 100)} %` : "—", undefined, () => setDetail("mat"))}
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
          <MaterialCheck C={C} month={key || curKey} />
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
          </>)}
          </>)}
        </>
      )}
    </div>
  );
}
