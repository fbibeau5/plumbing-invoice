import React, { useCallback, useEffect, useRef, useState } from "react";
import { getWho } from "./Identity";

// Assistant de bureau (déc. 2026)
// - MailCard: « 📬 Courriels à répondre » en haut de l'Agenda (conversations dont le dernier message vient d'un client, pas encore répondu)
// - AssistantChat: bouton 💬 flottant → poser une question en texte ou à la voix (micro), réponse lue à voix haute au besoin
// Serveur: api/_assistant.js via /api/catalog-data?assist=1. Rien n'est envoyé tout seul: les réponses sont des BROUILLONS Gmail.
const API = "/api/catalog-data?assist=1";
const STALE_MS = 3 * 3600 * 1000; // relecture automatique de la boîte si la dernière date de plus de 3 h

async function post(body) {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, by: getWho() }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Erreur " + r.status);
  return j;
}
const ago = (t) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.round(h / 24);
  return `il y a ${d} jour${d > 1 ? "s" : ""}`;
};
const gmailLink = (me, tid) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(me || "")}#all/${tid}`;
const draftsLink = (me) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(me || "")}#drafts`;
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {
    const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch (e2) { /* ignore */ }
    document.body.removeChild(ta); return ok;
  }
}

export function MailCard({ C }) {
  const startOpen = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("mail") === "1";
  const [data, setData] = useState(null); // {at, me, items, ignored}
  const [open, setOpen] = useState(() => { if (startOpen) return true; try { return localStorage.getItem("mailCardOpen") !== "0"; } catch (e) { return true; } });
  const [scanning, setScanning] = useState(false);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState({}); // tid → {hint, busy, res, err, show}
  const ref = useRef(null);
  const scanned = useRef(false);

  const scan = useCallback(async () => {
    setScanning(true); setErr("");
    try { setData(await post({ action: "scan" })); } catch (e) { setErr(e.message); }
    setScanning(false);
  }, []);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const r = await fetch(API);
        if (!r.ok) return;
        const j = await r.json();
        if (off) return;
        setData(j);
        if (!scanned.current && Date.now() - (j.at || 0) > STALE_MS) { scanned.current = true; scan(); }
      } catch (e) { /* hors-ligne */ }
    })();
    return () => { off = true; };
  }, [scan]);
  useEffect(() => { if (startOpen && ref.current) setTimeout(() => ref.current && ref.current.scrollIntoView({ behavior: "smooth", block: "start" }), 400); }, [startOpen]);

  const toggleOpen = () => { const v = !open; setOpen(v); try { localStorage.setItem("mailCardOpen", v ? "1" : "0"); } catch (e) { /* ignore */ } };
  const setD = (tid, ch) => setDraft((d) => ({ ...d, [tid]: { ...(d[tid] || {}), ...ch } }));
  const done = async (it) => {
    setData((d) => ({ ...d, items: (d.items || []).filter((x) => x.tid !== it.tid) }));
    try { await post({ action: "done", tid: it.tid }); } catch (e) { setErr("Pas réussi à enregistrer — réessaie."); }
  };
  const writeDraft = async (it) => {
    const st = draft[it.tid] || {};
    setD(it.tid, { busy: true, err: "", res: null });
    try { setD(it.tid, { busy: false, res: await post({ action: "draft", tid: it.tid, hint: st.hint || "" }) }); }
    catch (e) { setD(it.tid, { busy: false, err: e.message }); }
  };

  const PUBLIC = /@(gmail|hotmail|outlook|live|yahoo|icloud|me|videotron|sympatico|bell|msn|aol|proton(mail)?)\./i;
  const spam = async (it) => {
    const domain = !PUBLIC.test(it.fromEmail || "");
    const who = domain ? "@" + String(it.fromEmail).split("@")[1] : it.fromEmail;
    if (!window.confirm(`Pourriel: ne plus montrer les courriels de ${who} dans le suivi?\n(Rien n'est effacé dans Gmail.)`)) return;
    setData((d) => ({ ...d, items: (d.items || []).filter((x) => x.tid !== it.tid) }));
    try { const j = await post({ action: "block", tid: it.tid, domain }); if (j.ok) setData((d) => ({ ...d, items: j.items, block: j.block, spam: (d.spam || 0) + 1 })); }
    catch (e) { setErr("Pas réussi à enregistrer — réessaie."); }
  };
  const unblock = async (b) => {
    try { const j = await post({ action: "block", unblock: b }); if (j.ok) setData((d) => ({ ...d, block: j.block })); } catch (e) { setErr("Pas réussi — réessaie."); }
  };
  const [showBlock, setShowBlock] = useState(false);
  const items = (data && data.items) || [];
  const me = (data && data.me) || "";
  const btn = (bg, fg) => ({ padding: "7px 11px", borderRadius: 8, border: bg === "transparent" ? `1px solid ${C.border}` : "none", background: bg, color: fg, fontSize: 13, fontWeight: 700, fontFamily: "inherit", cursor: "pointer", textDecoration: "none", display: "inline-block" });
  const urgent = items.some((x) => x.urg >= 3);

  const row = (it) => {
    const st = draft[it.tid] || {};
    return (
      <div key={it.tid} style={{ padding: "9px 0", borderTop: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: C.text, overflowWrap: "anywhere" }}>{it.urg >= 3 ? "🔴 " : it.urg === 2 ? "🟠 " : ""}{it.from}</div>
          <div style={{ fontSize: 11, color: Date.now() - it.at > 86400000 ? "#dc2626" : C.textMuted, whiteSpace: "nowrap", fontWeight: Date.now() - it.at > 86400000 ? 700 : 400 }}>{ago(it.at)}</div>
        </div>
        <div style={{ fontSize: 13, color: C.text, overflowWrap: "anywhere" }}>{it.subject || "(sans objet)"}</div>
        <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>{it.sum}</div>
        {it.act ? <div style={{ fontSize: 12, color: C.accent, fontWeight: 600, marginTop: 2 }}>👉 {it.act}</div> : null}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 7 }}>
          <button onClick={() => setD(it.tid, { show: !st.show })} style={btn(C.accent, "white")}>✍️ Préparer une réponse</button>
          <a href={gmailLink(me, it.tid)} target="_blank" rel="noreferrer" style={btn("transparent", C.text)}>Ouvrir</a>
          <button onClick={() => done(it)} style={btn("transparent", C.textMuted)}>✓ Réglé</button>
          <button onClick={() => spam(it)} style={btn("transparent", C.textMuted)}>🚫 Pourriel</button>
        </div>
        {st.show && (
          <div style={{ marginTop: 8, padding: 8, borderRadius: 8, background: C.inputBg, border: `1px solid ${C.border}` }}>
            {!st.res && <>
              <textarea value={st.hint || ""} onChange={(e) => setD(it.tid, { hint: e.target.value })} rows={2} placeholder="Consigne (optionnel): ex. « propose mardi matin », « le prix est 350 $ »"
                style={{ width: "100%", boxSizing: "border-box", padding: 8, borderRadius: 8, border: `1px solid ${C.border}`, background: C.card, color: C.text, fontFamily: "inherit", fontSize: 14 }} />
              <button disabled={st.busy} onClick={() => writeDraft(it)} style={{ ...btn(C.accent, "white"), marginTop: 6, opacity: st.busy ? 0.6 : 1 }}>{st.busy ? "L'assistant écrit…" : "Écrire le brouillon"}</button>
            </>}
            {st.err && <div style={{ color: "#dc2626", fontSize: 12, marginTop: 6 }}>{st.err}</div>}
            {st.res && <>
              {st.res.ok
                ? <div style={{ fontSize: 13, color: "#16a34a", fontWeight: 700 }}>✅ Brouillon prêt dans Gmail. Relis-le et envoie-le de là.</div>
                : <div style={{ fontSize: 12, color: C.text }}>Le texte est prêt, mais je ne peux pas encore le mettre dans Gmail: il faut <b>reconnecter Gmail une seule fois</b> (nouvelle permission « brouillons »). En attendant, copie le texte.</div>}
              <div style={{ fontSize: 11, color: C.textMuted, marginTop: 6 }}>À: {st.res.to}</div>
              <div style={{ whiteSpace: "pre-wrap", fontSize: 13, color: C.text, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, padding: 8, marginTop: 4, maxHeight: 260, overflowY: "auto" }}>{st.res.body}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                {st.res.ok
                  ? <a href={draftsLink(me)} target="_blank" rel="noreferrer" style={btn(C.accent, "white")}>Ouvrir les brouillons Gmail</a>
                  : <a href="/api/google-auth" target="_blank" rel="noreferrer" style={btn(C.accent, "white")}>🔗 Reconnecter Gmail</a>}
                <button onClick={async () => setD(it.tid, { copied: await copyText(st.res.body) })} style={btn("transparent", C.text)}>{st.copied ? "✓ Copié" : "📋 Copier le texte"}</button>
                <button onClick={() => setD(it.tid, { res: null })} style={btn("transparent", C.textMuted)}>↻ Refaire</button>
              </div>
            </>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div ref={ref} style={{ background: C.card, border: `1px solid ${urgent ? "#dc2626" : items.length ? C.accent : C.border}`, borderRadius: 10, padding: "8px 10px", marginBottom: 12 }}>
      <div onClick={toggleOpen} role="button" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: C.text }}>📬 Courriels à répondre{data ? ` (${items.length})` : ""}</div>
        <div style={{ fontSize: 12, color: C.textMuted }}>{scanning ? "vérification…" : open ? "▲" : "▼"}</div>
      </div>
      {open && <>
        {items.map(row)}
        {data && !items.length && !scanning && <div style={{ fontSize: 13, color: C.textMuted, padding: "6px 0" }}>Tout est répondu 👍</div>}
        {err && <div style={{ color: "#dc2626", fontSize: 12, padding: "4px 0" }}>{err}</div>}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, borderTop: `1px solid ${C.border}`, paddingTop: 6, marginTop: 2 }}>
          <div style={{ fontSize: 11, color: C.textMuted }}>
            {data && data.at ? `Vérifié ${ago(data.at)}` : "Pas encore vérifié"}{data && data.ignored ? ` · ${data.ignored} sans réponse requise (pubs, avis…)` : ""}{data && data.spam ? ` · 🚫 ${data.spam} pourriel${data.spam > 1 ? "s" : ""} caché${data.spam > 1 ? "s" : ""}` : ""}
            {data && (data.block || []).length > 0 && <span> · <span role="button" onClick={() => setShowBlock(!showBlock)} style={{ textDecoration: "underline", cursor: "pointer" }}>bloqués ({data.block.length})</span></span>}
            {showBlock && (data.block || []).map((b) => <div key={b} style={{ marginTop: 3 }}>🚫 {b} <span role="button" onClick={() => unblock(b)} style={{ textDecoration: "underline", cursor: "pointer", marginLeft: 6 }}>↩ Débloquer</span></div>)}
          </div>
          <button disabled={scanning} onClick={scan} style={{ ...btn("transparent", C.text), padding: "5px 9px", fontSize: 12 }}>{scanning ? "…" : "🔄 Vérifier"}</button>
        </div>
      </>}
    </div>
  );
}

// ---------- Questions à l'assistant ----------
const CHAT_KEY = "assistChat_v1";
const SUGGEST = ["Qu'est-ce que j'ai demain?", "Combien d'heures par plombier cette semaine?", "Combien on a facturé ce mois-ci?", "Quels courriels attendent une réponse?", "Combien on a payé le dernier T UPONOR 1/2?"];
const SR = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

function speak(text) {
  try {
    const s = window.speechSynthesis; if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(String(text).replace(/[*#_`]/g, "").replace(/\p{Extended_Pictographic}/gu, ""));
    u.lang = "fr-CA";
    const v = s.getVoices().find((x) => /fr[-_]CA/i.test(x.lang)) || s.getVoices().find((x) => /^fr/i.test(x.lang));
    if (v) u.voice = v;
    s.speak(u);
  } catch (e) { /* ignore */ }
}

export function AssistantChat({ C, isMobile }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState(() => { try { return JSON.parse(localStorage.getItem(CHAT_KEY)) || []; } catch (e) { return []; } });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState("");
  const [typing, setTyping] = useState(false); // un champ texte de l'app a le focus (clavier ouvert): on cache le bouton
  const recRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => { try { localStorage.setItem(CHAT_KEY, JSON.stringify(msgs.slice(-30))); } catch (e) { /* ignore */ } }, [msgs]);
  useEffect(() => { if (open && endRef.current) endRef.current.scrollIntoView({ block: "end" }); }, [msgs, open, busy]);
  useEffect(() => {
    const isField = (el) => el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|range|file)$/i.test(el.type)));
    const fi = (e) => setTyping(isField(e.target));
    const fo = () => setTimeout(() => setTyping(isField(document.activeElement)), 50);
    document.addEventListener("focusin", fi); document.addEventListener("focusout", fo);
    return () => { document.removeEventListener("focusin", fi); document.removeEventListener("focusout", fo); };
  }, []);

  const send = async (q, byVoice) => {
    const question = String(q || "").trim();
    if (!question || busy) return;
    setText(""); setHint("");
    const history = msgs.filter((m) => !m.err).slice(-10);
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setBusy(true);
    try {
      const j = await post({ action: "ask", question, history });
      setMsgs((m) => [...m, { role: "assistant", text: j.answer }]);
      if (byVoice) speak(j.answer);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", text: "Erreur: " + e.message, err: true }]);
    }
    setBusy(false);
  };

  const mic = () => {
    if (listening) { try { recRef.current && recRef.current.stop(); } catch (e) { /* ignore */ } return; }
    if (!SR) { setHint("La dictée directe n'est pas offerte ici: touche le champ, puis le 🎤 du clavier."); return; }
    try {
      const rec = new SR();
      rec.lang = "fr-CA"; rec.interimResults = true; rec.continuous = false;
      let finalText = "";
      rec.onresult = (e) => {
        let t = ""; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
        setText(t);
        if (e.results[e.results.length - 1].isFinal) finalText = t;
      };
      rec.onerror = (e) => { setListening(false); setHint(e.error === "not-allowed" ? "Micro refusé: autorise-le dans les réglages, ou utilise le 🎤 du clavier." : "Je n'ai rien entendu, réessaie."); };
      rec.onend = () => { setListening(false); if (finalText.trim()) send(finalText, true); };
      recRef.current = rec;
      setHint(""); setListening(true);
      rec.start();
    } catch (e) { setListening(false); setHint("Dictée indisponible: utilise le 🎤 du clavier."); }
  };

  const bottom = isMobile ? "calc(66px + env(safe-area-inset-bottom))" : "22px";
  if (!open) {
    if (typing) return null;
    return (
      <button onClick={() => setOpen(true)} aria-label="Assistant" title="Demander à l'assistant"
        style={{ position: "fixed", right: 14, bottom, zIndex: 56, width: 52, height: 52, borderRadius: 26, border: "none", background: C.accent, color: "white", fontSize: 24, boxShadow: "0 4px 14px rgba(0,0,0,.25)", cursor: "pointer" }}>💬</button>
    );
  }
  const bubble = (m, i) => (
    <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", margin: "6px 0" }}>
      <div style={{ maxWidth: "85%", padding: "8px 11px", borderRadius: 12, whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 14, lineHeight: 1.35,
        background: m.role === "user" ? C.accent : C.inputBg, color: m.role === "user" ? "white" : m.err ? "#dc2626" : C.text, border: m.role === "user" ? "none" : `1px solid ${C.border}` }}>
        {m.text}
        {m.role === "assistant" && !m.err && <button onClick={() => speak(m.text)} aria-label="Lire à voix haute" style={{ display: "block", marginTop: 4, background: "transparent", border: "none", padding: 0, fontSize: 13, cursor: "pointer", color: C.textMuted }}>🔊 Lire</button>}
      </div>
    </div>
  );
  return (
    <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 250, background: "rgba(0,0,0,.35)", display: "flex", alignItems: isMobile ? "flex-end" : "center", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.card, color: C.text, width: isMobile ? "100%" : 520, height: isMobile ? "88dvh" : "75vh", borderRadius: isMobile ? "16px 16px 0 0" : 14, display: "flex", flexDirection: "column", boxShadow: "0 -4px 24px rgba(0,0,0,.25)", paddingBottom: isMobile ? "env(safe-area-inset-bottom)" : 0 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>💬 Assistant de bureau</div>
          <div style={{ display: "flex", gap: 6 }}>
            {msgs.length > 0 && <button onClick={() => { setMsgs([]); try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) { /* ignore */ } }} style={{ background: "transparent", border: `1px solid ${C.border}`, color: C.textMuted, borderRadius: 8, padding: "4px 8px", fontSize: 12, cursor: "pointer" }}>Effacer</button>}
            <button onClick={() => setOpen(false)} aria-label="Fermer" style={{ background: "transparent", border: "none", color: C.textMuted, fontSize: 20, cursor: "pointer" }}>✕</button>
          </div>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "8px 12px" }}>
          {!msgs.length && <div style={{ fontSize: 13, color: C.textMuted, padding: "8px 2px" }}>
            Pose-moi une question sur n'importe quoi dans l'app : horaire, heures par plombier, finances, factures, listes de matériel, achats, catalogue, prix fournisseurs, stock ou courriels. Je ne modifie rien et je n'envoie rien.
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {SUGGEST.map((s) => <button key={s} onClick={() => send(s)} style={{ padding: "6px 10px", borderRadius: 16, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>{s}</button>)}
            </div>
          </div>}
          {msgs.map(bubble)}
          {busy && <div style={{ fontSize: 13, color: C.textMuted, margin: "6px 2px" }}>L'assistant cherche…</div>}
          <div ref={endRef} />
        </div>
        {hint && <div style={{ fontSize: 12, color: C.textMuted, padding: "0 12px 4px" }}>{hint}</div>}
        <form onSubmit={(e) => { e.preventDefault(); send(text); }} style={{ display: "flex", gap: 6, padding: "8px 10px", borderTop: `1px solid ${C.border}` }}>
          <button type="button" onClick={mic} aria-label="Parler" style={{ width: 44, flexShrink: 0, borderRadius: 10, border: "none", background: listening ? "#dc2626" : C.inputBg, color: listening ? "white" : C.text, fontSize: 20, cursor: "pointer" }}>{listening ? "■" : "🎤"}</button>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={listening ? "Je t'écoute…" : "Écris ta question…"} enterKeyHint="send"
            style={{ flex: 1, minWidth: 0, padding: "10px 12px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 16, fontFamily: "inherit" }} />
          <button type="submit" disabled={busy || !text.trim()} style={{ padding: "0 14px", borderRadius: 10, border: "none", background: C.accent, color: "white", fontWeight: 700, fontSize: 14, opacity: busy || !text.trim() ? 0.5 : 1, cursor: "pointer", fontFamily: "inherit" }}>Envoyer</button>
        </form>
      </div>
    </div>
  );
}
