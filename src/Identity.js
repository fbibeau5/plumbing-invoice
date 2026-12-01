import React, { useEffect, useState } from "react";

// ── « Qui utilise cet appareil? » ───────────────────────────────────────────────────────────────
// Le mot de passe est partagé: chaque appareil choisit son nom une fois (gardé dans le téléphone).
// Le nom sert à écrire « Bibe a déplacé… » et à ne pas notifier l'auteur de la modification.
const KEY = "whoAmI";
export const getWho = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
export function setWho(name) {
  const n = String(name || "").trim().slice(0, 40);
  try { if (n) localStorage.setItem(KEY, n); else localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  window.dispatchEvent(new Event("who-changed"));
}
export function useWho() {
  const [who, setW] = useState(getWho());
  useEffect(() => {
    const on = () => setW(getWho());
    window.addEventListener("who-changed", on);
    return () => window.removeEventListener("who-changed", on);
  }, []);
  return who;
}

// Dit au serveur à qui appartient l'abonnement aux notifications de cet appareil
export async function syncPushWho() {
  try {
    const who = getWho();
    if (!who || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await fetch("/api/schedule-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "pushSubscribe", sub: sub.toJSON(), device: navigator.userAgent.slice(0, 50), who }) });
  } catch (e) { /* ignore */ }
}

export function WhoPrompt({ C }) {
  const who = useWho();
  const [later, setLater] = useState(false);
  const [name, setName] = useState("");
  useEffect(() => { if (who) syncPushWho(); setLater(false); }, [who]);
  if (who || later) return null;
  const pick = (n) => { const v = String(n || "").trim(); if (v) setWho(v.charAt(0).toUpperCase() + v.slice(1)); };
  const btn = { width: "100%", padding: "13px 0", borderRadius: 10, border: "none", fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 700, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 16, padding: 22, width: "100%", maxWidth: 380, boxSizing: "border-box" }}>
        <div style={{ fontSize: 17, fontWeight: 700, color: C.text, marginBottom: 6 }}>👤 Qui utilise cet appareil?</div>
        <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 14 }}>Pour savoir qui a modifié l'horaire et prévenir l'autre personne. À choisir une seule fois.</div>
        <button onClick={() => pick("Bibe")} style={{ ...btn, background: C.accent, color: "white", marginBottom: 14 }}>Bibe</button>
        <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 6 }}>Ou, si c'est ton associé, écris son prénom :</div>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") pick(name); }} placeholder="Prénom" style={{ flex: 1, minWidth: 0, background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px", color: C.text, fontFamily: "inherit", fontSize: 14, outline: "none", boxSizing: "border-box" }} />
          <button onClick={() => pick(name)} disabled={!name.trim()} style={{ padding: "0 16px", borderRadius: 8, border: "none", background: name.trim() ? C.accent : C.inputBg, color: name.trim() ? "white" : C.textLight, fontWeight: 700, cursor: name.trim() ? "pointer" : "not-allowed", fontFamily: "inherit" }}>OK</button>
        </div>
        <button onClick={() => setLater(true)} style={{ marginTop: 14, background: "none", border: "none", color: C.textMuted, fontSize: 12, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>Plus tard</button>
      </div>
    </div>
  );
}

// Petite ligne « Cet appareil : Bibe · changer »
export function WhoBadge({ C }) {
  const who = useWho();
  return (
    <span style={{ fontSize: 12, color: C.textMuted }}>
      👤 {who ? <b style={{ color: C.text }}>{who}</b> : "nom non choisi"} · <button onClick={() => setWho("")} style={{ background: "none", border: "none", padding: 0, color: C.accent, fontSize: 12, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit" }}>{who ? "changer" : "choisir"}</button>
    </span>
  );
}
