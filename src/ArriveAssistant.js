import React, { useEffect, useRef, useState, useCallback } from "react";
import { getWho, WhoBadge } from "./Identity";

// ── Aide à l'arrivée: (1) ouverture depuis une notification (?arrive=id), (2) bannière de proximité ─────
const GEO_KEY = "geoCacheV1";
const loadGeo = () => { try { return JSON.parse(localStorage.getItem(GEO_KEY) || "{}"); } catch (e) { return {}; } };
const dist = (a, b) => {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
// Géocodage OpenStreetMap (gratuit), résultat gardé dans le téléphone
async function geocode(address) {
  const cache = loadGeo();
  if (cache[address] !== undefined) return cache[address];
  try {
    const r = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ca&q=" + encodeURIComponent(address));
    const j = await r.json();
    const pt = j && j[0] ? { lat: parseFloat(j[0].lat), lon: parseFloat(j[0].lon) } : null;
    cache[address] = pt;
    localStorage.setItem(GEO_KEY, JSON.stringify(cache));
    return pt;
  } catch (e) { return null; }
}
const getPos = () => new Promise((resolve) => {
  if (!navigator.geolocation) return resolve(null);
  navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), () => resolve(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
});
const isRunning = (ev) => (ev.timeLog || []).length > 0 && !ev.timeLog[ev.timeLog.length - 1].e;
const hasLog = (ev) => (ev.timeLog || []).length > 0;
const loggedOn = (ev, day) => (ev.timeLog || []).some((x) => new Date(x.s).toLocaleDateString("en-CA") === day); // pointé ce jour-là (chantiers de plusieurs jours)
const coversDay = (ev, day) => ev.date <= day && (ev.endDate || ev.date) >= day;

export default function ArriveAssistant({ C, events, today, onArrive, onLeave, onOpenEvent }) {
  const [card, setCard] = useState(null); // { ev, why: 'notif' | 'near' }
  const lastCheck = useRef(0);
  const evRef = useRef(events);
  evRef.current = events;

  const dismissed = () => { try { return JSON.parse(sessionStorage.getItem("arriveDismissed") || "[]"); } catch (e) { return []; } };
  const dismiss = (id) => { try { sessionStorage.setItem("arriveDismissed", JSON.stringify([...dismissed(), id])); } catch (e) { /* ignore */ } setCard(null); };

  // (1) ouvert depuis une notification: /?arrive=<id>
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const arrive = qs.get("arrive"), open = qs.get("open"), leave = qs.get("leave"); // open = changement d'horaire (sans carte); leave = rappel de départ
    const id = arrive || open || leave;
    if (!id) return;
    const ev = (events || []).find((e) => e.id === id);
    if (!ev) return; // la liste n'est pas encore chargée: l'effet se relance quand elle arrive
    window.history.replaceState({}, "", window.location.pathname);
    if (onOpenEvent) onOpenEvent(ev);
    if (arrive && !isRunning(ev)) setCard({ ev, why: "notif" });
    if (leave && isRunning(ev)) setCard({ ev, why: "leave" });
  }, [events]); // eslint-disable-line react-hooks/exhaustive-deps

  // (2) proximité: quand l'app est ouverte, on compare ta position aux adresses des rendez-vous du jour
  const checkNear = useCallback(async () => {
    if (Date.now() - lastCheck.current < 5 * 60 * 1000) return;
    const cands = (evRef.current || []).filter((e) => coversDay(e, today) && e.address && e.status !== "cancelled" && !loggedOn(e, today) && !dismissed().includes(e.id));
    if (!cands.length || !navigator.geolocation) return;
    if (navigator.permissions && navigator.permissions.query) {
      try { const st = await navigator.permissions.query({ name: "geolocation" }); if (st.state === "denied") return; } catch (e) { /* ignore */ }
    }
    lastCheck.current = Date.now();
    const pos = await getPos();
    if (!pos) return;
    let best = null;
    for (const ev of cands.slice(0, 8)) {
      const pt = ev.lat && ev.lon ? { lat: ev.lat, lon: ev.lon } : await geocode(ev.address);
      if (!pt) continue;
      const d = dist(pos, pt);
      if (d <= Math.max(250, Math.min(pos.acc || 0, 600)) && (!best || d < best.d)) best = { ev, d };
      await new Promise((r) => setTimeout(r, 1100)); // politesse envers le service de géocodage
    }
    if (best) setCard((c) => c || { ev: best.ev, why: "near" });
  }, [today]);

  useEffect(() => {
    checkNear();
    const onVis = () => { if (document.visibilityState === "visible") checkNear(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [checkNear, events && events.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!card) return null;
  const { ev, why } = card;
  return (
    <div style={{ position: "fixed", left: 8, right: 8, bottom: "calc(8px + env(safe-area-inset-bottom))", zIndex: 600, background: C.card, border: `2px solid ${C.accent}`, borderRadius: 12, padding: 12, boxShadow: "0 8px 28px rgba(0,0,0,0.35)", maxWidth: 520, margin: "0 auto", boxSizing: "border-box" }}>
      <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 2 }}>{why === "notif" ? "🔔 Rendez-vous" : why === "leave" ? "👋 Tu as quitté le chantier?" : "📍 Tu sembles être sur place"}</div>
      <div style={{ fontSize: 15, fontWeight: 700, color: C.text, overflowWrap: "anywhere" }}>{ev.time ? ev.time + " · " : ""}{ev.title}</div>
      {ev.address && <div style={{ fontSize: 12, color: C.textMuted, overflowWrap: "anywhere" }}>{ev.address}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button onClick={() => { if (why === "leave") { if (onLeave) onLeave(ev); } else onArrive(ev); setCard(null); }} style={{ flex: 2, padding: "11px 0", background: why === "leave" ? "#c0392b" : "#16a34a", border: "none", borderRadius: 8, color: "white", fontWeight: 700, fontSize: 15, cursor: "pointer", fontFamily: "inherit" }}>{why === "leave" ? "⏹ Parti" : "▶ Arrivé"}</button>
        <button onClick={() => { if (onOpenEvent) onOpenEvent(ev); setCard(null); }} style={{ flex: 1, padding: "11px 0", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Voir</button>
        <button onClick={() => dismiss(ev.id)} style={{ flex: 1, padding: "11px 0", background: "transparent", border: `1px solid ${C.border}`, borderRadius: 8, color: C.textMuted, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>Plus tard</button>
      </div>
    </div>
  );
}

// ── Rappels (notifications push) ────────────────────────────────────────────────────────────────
const b64ToU8 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...b].map((c) => c.charCodeAt(0))); };

export function registerSW() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
}

export function PushToggle({ C }) {
  const [state, setState] = useState("loading"); // loading | unsupported | off | on | denied
  const [msg, setMsg] = useState("");
  const supported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

  useEffect(() => {
    if (!supported) { setState("unsupported"); return; }
    registerSW();
    navigator.serviceWorker.ready.then((reg) => reg.pushManager.getSubscription()).then((sub) => {
      if (Notification.permission === "denied") setState("denied");
      else setState(sub ? "on" : "off");
    }).catch(() => setState("off"));
  }, [supported]);

  const enable = async () => {
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.ready;
      const { publicKey } = await fetch("/api/schedule-data?vapid=1").then((r) => r.json());
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(publicKey) });
      const r = await fetch("/api/schedule-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pushSubscribe", sub: sub.toJSON(), device: navigator.userAgent.slice(0, 50), who: getWho() }) });
      if (!r.ok) throw new Error("serveur");
      setState("on"); setMsg("Rappels activés sur cet appareil.");
    } catch (e) { setMsg("Impossible d'activer les rappels (" + (e.message || "erreur") + ")."); }
  };
  const test = async () => {
    setMsg("Envoi…");
    try { const r = await fetch("/api/schedule-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pushTest" }) }).then((x) => x.json()); setMsg(r.sent ? `Test envoyé à ${r.sent} appareil(s).` : "Aucun appareil abonné."); }
    catch (e) { setMsg("Échec de l'envoi du test."); }
  };

  const box = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "0 0 10px", fontSize: 12, color: C.textMuted };
  const btn = (bg, col) => ({ padding: "6px 10px", background: bg, color: col, border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 12, cursor: "pointer", fontFamily: "inherit" });
  if (state === "loading" || state === "unsupported") return state === "unsupported" ? <div style={box}>🔕 Les rappels ne sont pas disponibles sur ce navigateur (ouvre l'app depuis l'écran d'accueil de l'iPhone).</div> : null;
  return (
    <div style={box}>
      {state === "off" && <button onClick={enable} style={btn(C.accent, "white")}>🔔 Activer les rappels et alertes de l'horaire</button>}
      {state === "on" && <><span style={{ color: "#16a34a", fontWeight: 700 }}>🔔 Rappels activés</span><button onClick={test} style={btn(C.inputBg, C.text)}>Envoyer un test</button></>}
      {state === "denied" && <span>🔕 Notifications bloquées: autorise-les dans Réglages › Notifications › Révolution.</span>}
      <WhoBadge C={C} />
      {msg && <span>{msg}</span>}
    </div>
  );
}
