import React, { useEffect, useState } from "react";
import { getWho } from "./Identity";

// Écran de connexion: nom + mot de passe, puis code à 6 chiffres (app Mots de passe de l'iPhone / Google Authenticator).
// Première fois: l'ancien mot de passe commun permet de créer son compte (nouveau mot de passe + activation du code).
const api = (mode, body) =>
  fetch("/api/catalog-data?auth=" + mode, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined)
    .then(async (r) => ({ ok: r.ok, status: r.status, d: await r.json().catch(() => ({})) }));

const box = { minHeight: "100vh", background: "#0f1628", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui,-apple-system,sans-serif", padding: 16, boxSizing: "border-box" };
const card = { background: "#1e2a4a", border: "1px solid #2d3d6a", borderRadius: 16, padding: "32px 24px", width: "100%", maxWidth: 380, textAlign: "center", boxShadow: "0 20px 60px rgba(0,0,0,0.5)", color: "white" };
const inp = (err) => ({ width: "100%", padding: "14px 16px", background: "#151e38", border: `2px solid ${err ? "#e74c3c" : "#2d3d6a"}`, borderRadius: 10, color: "white", fontSize: 16, fontFamily: "inherit", outline: "none", boxSizing: "border-box", marginBottom: 10 });
const btn = { width: "100%", padding: 14, background: "#1a6bb5", border: "none", borderRadius: 10, color: "white", fontSize: 16, fontWeight: 700, fontFamily: "inherit", cursor: "pointer", marginTop: 4 };
const small = { fontSize: 13, color: "rgba(255,255,255,0.65)", lineHeight: 1.45, marginBottom: 14 };
const link = { background: "none", border: "none", color: "rgba(255,255,255,0.55)", fontSize: 13, marginTop: 14, cursor: "pointer", textDecoration: "underline" };

const done = (name) => {
  try {
    localStorage.setItem("plomb_auth", JSON.stringify({ ts: Date.now() }));
    if (name) localStorage.setItem("whoAmI", name); // le nom du compte devient le nom de l'appareil (notifications)
  } catch (e) { /* ignore */ }
  window.location.reload(); // recharge pour que toutes les données se chargent avec la session
};

export default function Login() {
  const [stage, setStage] = useState("check"); // check | login | code | setPw | setCode
  const [name, setName] = useState(() => getWho());
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [pw2, setPw2] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ticket, setTicket] = useState("");
  const [setup, setSetup] = useState(null); // { pid, secret, uri }
  const [qr, setQr] = useState("");

  useEffect(() => { // session valide mais code expiré (7 jours) → on demande seulement le code
    api("me").then(({ ok, d }) => {
      if (ok) return done(d.name);
      if (d.need2fa) { setName(d.name || ""); setStage("code"); } else setStage("login");
    }).catch(() => setStage("login"));
  }, []);
  useEffect(() => {
    if (!setup) return;
    import("qrcode").then((Q) => Q.toDataURL(setup.uri, { margin: 1, width: 220 })).then(setQr).catch(() => {});
  }, [setup]);

  const run = async (fn) => { if (busy) return; setBusy(true); setErr(""); try { await fn(); } catch (e) { setErr("Pas de connexion internet?"); } setBusy(false); };

  const doLogin = () => run(async () => {
    if (!name.trim() || !pw) return setErr("Entre ton nom et ton mot de passe");
    const { ok, d } = await api("login", { name: name.trim(), password: pw });
    if (!ok) { setPw(""); return setErr(d.error || "Nom ou mot de passe incorrect"); }
    setPw("");
    if (d.setup) { setTicket(d.ticket); setName(d.name); setStage("setPw"); }
    else { setName(d.name); setCode(""); setStage("code"); }
  });
  const doCode = () => run(async () => {
    const { ok, d } = await api("totp", { code });
    if (ok) return done(d.name);
    setCode("");
    if (/Session expirée|retiré/.test(d.error || "")) setStage("login");
    setErr(d.error || "Code incorrect");
  });
  const doSetPw = () => run(async () => {
    if (pw.length < 8) return setErr("Au moins 8 caractères");
    if (pw !== pw2) return setErr("Les deux mots de passe ne sont pas pareils");
    const { ok, d } = await api("setup", { ticket, password: pw });
    if (!ok) return setErr(d.error || "Erreur");
    setPw(""); setPw2(""); setSetup(d); setCode(""); setStage("setCode");
  });
  const doSetCode = () => run(async () => {
    const { ok, d } = await api("setupDone", { pid: setup.pid, code });
    if (ok) return done(d.name);
    setCode(""); setErr(d.error || "Code incorrect");
  });

  const head = (sub) => (
    <>
      <img src={process.env.PUBLIC_URL + "/logo.svg"} alt="Révolution Plomberie" style={{ width: 120, margin: "0 auto 16px", display: "block", filter: "brightness(0) invert(1)" }} />
      <div style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", letterSpacing: 2, marginBottom: 22 }}>{sub}</div>
    </>
  );
  const error = err && <div style={{ color: "#ff7b6b", fontSize: 13, marginBottom: 10 }}>{err}</div>;
  const codeInput = (onEnter) => (
    <input className="big-input" value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && onEnter()}
      inputMode="numeric" autoComplete="one-time-code" placeholder="123456" autoFocus
      style={{ ...inp(!!err), fontSize: 26, letterSpacing: 8, textAlign: "center" }} />
  );

  if (stage === "check") return <div style={{ minHeight: "100vh", background: "#0f1628" }} />;

  if (stage === "code") return (
    <div style={box}><div style={card}>
      {head("CODE DE SÉCURITÉ")}
      <div style={small}>{name ? <><strong>{name}</strong>, entre</> : "Entre"} le code à 6 chiffres de ton app de codes (Mots de passe de l'iPhone → Codes, ou Google Authenticator). Il est demandé une fois par 7 jours.</div>
      {codeInput(doCode)}
      {error}
      <button onClick={doCode} disabled={busy || code.length !== 6} style={{ ...btn, opacity: code.length === 6 ? 1 : 0.6 }}>{busy ? "Vérification…" : "Valider →"}</button>
      <button onClick={() => { setStage("login"); setErr(""); api("logout", {}).catch(() => {}); }} style={link}>Changer de personne</button>
    </div></div>
  );

  if (stage === "setPw") return (
    <div style={box}><div style={card}>
      {head("CRÉER TON COMPTE · 1/2")}
      <div style={small}>Bonjour <strong>{name}</strong>! Choisis <strong>ton propre</strong> mot de passe (8 caractères ou plus). L'ancien mot de passe commun ne marchera plus pour toi.</div>
      <input type="password" value={pw} onChange={(e) => { setPw(e.target.value); setErr(""); }} placeholder="Nouveau mot de passe" autoComplete="new-password" autoFocus style={inp(!!err)} />
      <input type="password" value={pw2} onChange={(e) => { setPw2(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && doSetPw()} placeholder="Encore une fois" autoComplete="new-password" style={inp(!!err)} />
      {error}
      <button onClick={doSetPw} disabled={busy} style={btn}>{busy ? "…" : "Continuer →"}</button>
    </div></div>
  );

  if (stage === "setCode" && setup) return (
    <div style={box}><div style={{ ...card, textAlign: "left" }}>
      {head("CRÉER TON COMPTE · 2/2")}
      <div style={small}><strong>Active ton code de sécurité.</strong> Sur l'iPhone, touche le bouton ci-dessous: l'app <em>Mots de passe</em> s'ouvre et ajoute le code (choisis « Plomberie Révolution »). Sur un ordinateur, scanne le code QR avec ton téléphone.</div>
      <a href={setup.uri} style={{ ...btn, display: "block", textAlign: "center", textDecoration: "none", boxSizing: "border-box", background: "#16a34a", marginBottom: 12 }}>📲 Ajouter le code à mon iPhone</a>
      {qr && <img src={qr} alt="Code QR" style={{ display: "block", width: 180, height: 180, margin: "0 auto 10px", borderRadius: 8, background: "white" }} />}
      <div style={{ ...small, fontSize: 12, wordBreak: "break-all" }}>Clé à entrer à la main si besoin: <span style={{ fontFamily: "monospace", color: "white" }}>{setup.secret}</span></div>
      <div style={small}>Reviens ici et entre le code à 6 chiffres affiché:</div>
      {codeInput(doSetCode)}
      {error}
      <button onClick={doSetCode} disabled={busy || code.length !== 6} style={{ ...btn, opacity: code.length === 6 ? 1 : 0.6 }}>{busy ? "Vérification…" : "Terminer →"}</button>
    </div></div>
  );

  return (
    <div style={box}><div style={card}>
      {head("ACCÈS SÉCURISÉ")}
      {/* Un vrai <form>: Chrome reconnaît la connexion réussie et propose de mettre à jour le nom/mot de passe enregistré */}
      <form onSubmit={(e) => { e.preventDefault(); doLogin(); }} autoComplete="on">
      {/* Le navigateur (ex. Chrome sur un laptop) peut remplir un ancien nom enregistré: ✕ vide le nom et le mot de passe */}
      <div style={{ position: "relative" }}>
        <input id="plomb-login-name" name="username" value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} placeholder="Ton nom (ex. Bibe)" autoComplete="username" autoCapitalize="words" style={{ ...inp(false), paddingRight: 44 }} />
        {name && <button type="button" aria-label="Effacer le nom" onClick={() => { setName(""); setPw(""); setErr(""); setTimeout(() => { const el = document.getElementById("plomb-login-name"); if (el) el.focus(); }, 0); }} style={{ position: "absolute", right: 6, top: 6, width: 34, height: 34, border: "none", borderRadius: 8, background: "transparent", color: "#64748b", fontSize: 18, cursor: "pointer" }}>✕</button>}
      </div>
      <div style={{ position: "relative" }}>
        <input type={showPw ? "text" : "password"} value={pw} onChange={(e) => { setPw(e.target.value); setErr(""); }} name="password" placeholder="Mot de passe" autoComplete="current-password" autoFocus={!!name} style={{ ...inp(!!err), paddingRight: 44 }} />
        {pw && <button type="button" aria-label={showPw ? "Cacher le mot de passe" : "Afficher le mot de passe"} onClick={() => setShowPw((v) => !v)} style={{ position: "absolute", right: 6, top: 6, width: 34, height: 34, border: "none", borderRadius: 8, background: "transparent", fontSize: 17, cursor: "pointer" }}>{showPw ? "🙈" : "👁"}</button>}
      </div>
      {error}
      <button type="submit" disabled={busy} style={btn}>{busy ? "Connexion…" : "Connexion →"}</button>
      </form>
      <div style={{ ...small, fontSize: 12, marginTop: 14, marginBottom: 0 }}>Première fois avec ton propre compte? Entre ton nom et l'ancien mot de passe commun.<br />Un autre nom est déjà écrit (ex. rempli par le navigateur)? Touche ✕ et écris le tien.</div>
    </div></div>
  );
}

// Menu du bouton 🔒: se déconnecter + comptes (réinitialiser celui de l'autre personne s'il perd son téléphone)
export function AccountMenu({ C, onClose, onLogout }) {
  const [users, setUsers] = useState(null);
  const load = () => api("users").then(({ ok, d }) => setUsers(ok && Array.isArray(d) ? d : []));
  useEffect(() => { load(); }, []);
  const reset = async (u) => {
    if (!window.confirm(`Réinitialiser le compte de ${u.name}?\n\n${u.name} devra recréer son compte: nom + ancien mot de passe commun, nouveau mot de passe et nouveau code.\nÀ faire s'il a oublié son mot de passe ou perdu son téléphone.`)) return;
    const { ok, d } = await api("reset", { id: u.id });
    if (!ok) alert(d.error || "Erreur"); else load();
  };
  const [chg, setChg] = useState(false);
  const [np1, setNp1] = useState(""), [np2, setNp2] = useState(""), [npCode, setNpCode] = useState("");
  const [npMsg, setNpMsg] = useState(""), [npBusy, setNpBusy] = useState(false);
  const changePw = async () => {
    if (np1.length < 8) return setNpMsg("Au moins 8 caractères");
    if (np1 !== np2) return setNpMsg("Les deux mots de passe ne sont pas pareils");
    if (npCode.length !== 6) return setNpMsg("Entre le code à 6 chiffres");
    setNpBusy(true);
    const { ok, d } = await api("changePw", { password: np1, code: npCode });
    setNpBusy(false);
    if (!ok) return setNpMsg(d.error || "Erreur");
    setNp1(""); setNp2(""); setNpCode(""); setNpMsg("✅ Mot de passe changé. Utilise-le sur tes autres appareils (et mets-le à jour dans ton gestionnaire de mots de passe).");
  };
  const fld = { width: "100%", boxSizing: "border-box", padding: 9, marginTop: 6, borderRadius: 8, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 15 };
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 400, display: "flex", alignItems: "flex-start", justifyContent: "flex-end", padding: "60px 12px 0" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.card, color: C.text, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, width: 290, boxShadow: "0 10px 30px rgba(0,0,0,.3)" }}>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>🔐 Comptes</div>
        {users === null && <div style={{ fontSize: 13, color: C.textMuted }}>Chargement…</div>}
        {users && users.map((u) => (
          <div key={u.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 0", borderTop: `1px solid ${C.border}`, fontSize: 14 }}>
            <span>{u.name}{u.me ? " (toi)" : ""}</span>
            {!u.me && <button onClick={() => reset(u)} style={{ fontSize: 12, padding: "4px 8px", borderRadius: 6, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, cursor: "pointer" }}>Réinitialiser</button>}
          </div>
        ))}
        {users && users.length < 3 && <div style={{ fontSize: 12, color: C.textMuted, marginTop: 6 }}>Place libre: l'autre personne crée son compte avec son nom et l'ancien mot de passe commun.</div>}
        <button onClick={() => { setChg((v) => !v); setNpMsg(""); }} style={{ width: "100%", marginTop: 12, padding: 9, borderRadius: 8, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontWeight: 600, cursor: "pointer" }}>🔑 Changer mon mot de passe</button>
        {chg && (
          <div style={{ marginTop: 4 }}>
            <input type="password" value={np1} onChange={(e) => { setNp1(e.target.value); setNpMsg(""); }} placeholder="Nouveau mot de passe" autoComplete="new-password" style={fld} />
            <input type="password" value={np2} onChange={(e) => { setNp2(e.target.value); setNpMsg(""); }} placeholder="Encore une fois" autoComplete="new-password" style={fld} />
            <input value={npCode} onChange={(e) => { setNpCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setNpMsg(""); }} placeholder="Code à 6 chiffres" inputMode="numeric" autoComplete="one-time-code" style={fld} />
            {npMsg && <div style={{ fontSize: 12, marginTop: 6, color: npMsg.startsWith("✅") ? "#16a34a" : "#dc2626" }}>{npMsg}</div>}
            <button onClick={changePw} disabled={npBusy} style={{ width: "100%", marginTop: 8, padding: 9, borderRadius: 8, border: "none", background: "#2563eb", color: "white", fontWeight: 700, cursor: "pointer" }}>{npBusy ? "…" : "Enregistrer le nouveau mot de passe"}</button>
          </div>
        )}
        <button onClick={onLogout} style={{ width: "100%", marginTop: 12, padding: 10, borderRadius: 8, border: "none", background: "#c0392b", color: "white", fontWeight: 700, cursor: "pointer" }}>Se déconnecter</button>
      </div>
    </div>
  );
}
