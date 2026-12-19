import React, { useCallback, useEffect, useRef, useState } from "react";
import { getWho } from "./Identity";

// Liste « à commander » partagée (style liste d'épicerie), en haut de l'Agenda.
// Rafraîchie toute seule aux ~30 s tant que l'écran est visible; l'autre personne reçoit un push à chaque ajout.
const SUPPLIERS = ["Emco", "Noble", "Main", "Deschênes", "Sutton", "Wolseley", "Home Depot", "Pierre-Berger"];
const POLL_MS = 120000; // 2 min (10 s puis 30 s coûtaient trop de CPU Vercel); relu aussi dès que l'app redevient visible
const API = "/api/schedule-data";

async function post(body) {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, by: getWho() }) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

export default function OrderList({ C }) {
  const [items, setItems] = useState(null); // null = chargement
  const [open, setOpen] = useState(() => { try { return localStorage.getItem("orderListOpen") !== "0"; } catch (e) { return true; } });
  const [text, setText] = useState("");
  const [qty, setQty] = useState("");
  const [sup, setSup] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null); // {id, text, qty, sup} = ligne en modification
  const notifyTimer = useRef(null); // une seule notification pour tout un lot d'ajouts
  const pending = useRef(0); // actions en cours: on ne remplace pas la liste pendant qu'on écrit

  const load = useCallback(async () => {
    if (pending.current > 0) return;
    try {
      const r = await fetch(API + "?orders=1");
      if (!r.ok) return;
      const j = await r.json();
      if (Array.isArray(j) && pending.current === 0) setItems(j);
    } catch (e) { /* hors-ligne: on garde l'affichage */ }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, POLL_MS);
    const vis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [load]);

  // Envoie la notification groupée (l'autre personne reçoit UN message pour tout le lot)
  const flushNotify = useCallback((keepalive) => {
    if (!notifyTimer.current) return;
    clearTimeout(notifyTimer.current); notifyTimer.current = null;
    try { fetch(API, { method: "POST", keepalive: !!keepalive, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "orderNotify", by: getWho() }) }).catch(() => {}); } catch (e) { /* ignore */ }
  }, []);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") flushNotify(true); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", () => flushNotify(true));
    return () => { document.removeEventListener("visibilitychange", hide); flushNotify(true); };
  }, [flushNotify]);

  const toggleOpen = () => { const v = !open; setOpen(v); try { localStorage.setItem("orderListOpen", v ? "1" : "0"); } catch (e) { /* ignore */ } };

  const run = async (optimistic, body) => {
    pending.current++;
    setErr("");
    if (optimistic) setItems((cur) => optimistic(cur || []));
    try {
      const j = await post(body);
      if (Array.isArray(j.items)) setItems(j.items);
    } catch (e) {
      setErr("Pas réussi à enregistrer — réessaie.");
      pending.current--;
      await load();
      return false;
    }
    pending.current--;
    return true;
  };

  const add = async (e) => {
    e && e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    const tmp = { id: "tmp" + Date.now(), text: t, qty: qty.trim(), sup: sup.trim(), by: getWho(), ordered: false };
    const ok = await run((cur) => [...cur, tmp], { action: "orderAdd", text: t, qty: qty.trim(), sup: sup.trim() });
    setBusy(false);
    if (ok) {
      setText(""); setQty("");
      // Chaque ajout repousse l'envoi: 15 s sans nouvel article → une seule notification pour le lot
      clearTimeout(notifyTimer.current);
      notifyTimer.current = setTimeout(() => flushNotify(false), 15000);
    } // le fournisseur reste choisi: on en ajoute souvent plusieurs de suite
  };
  const toggle = (it) => run((cur) => cur.map((x) => x.id === it.id ? (x.ordered ? { ...x, ordered: false, orderedBy: "" } : { ...x, ordered: true, orderedBy: getWho() }) : x), { action: "orderToggle", id: it.id });
  const del = (it) => { if (window.confirm("Retirer « " + it.text + " » de la liste?")) run((cur) => cur.filter((x) => x.id !== it.id), { action: "orderDelete", id: it.id }); };
  const startEdit = (it) => setEdit({ id: it.id, text: it.text || "", qty: it.qty || "", sup: it.sup || "" });
  const saveEdit = async (e) => {
    e && e.preventDefault();
    if (!edit) return;
    const t = edit.text.trim();
    if (!t) return;
    const ch = { text: t, qty: edit.qty.trim(), sup: edit.sup.trim() };
    const id = edit.id;
    setEdit(null);
    await run((cur) => cur.map((x) => x.id === id ? { ...x, ...ch } : x), { action: "orderEdit", id, ...ch });
  };
  const clear = () => { if (window.confirm("Vider tous les articles déjà commandés?")) run((cur) => cur.filter((x) => !x.ordered), { action: "orderClear" }); };

  const list = items || [];
  const todo = list.filter((x) => !x.ordered);
  const done = list.filter((x) => x.ordered);
  const field = { padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 14, fontFamily: "inherit", boxSizing: "border-box", minWidth: 0 };

  const btnS = (bg, fg) => ({ padding: "7px 12px", borderRadius: 8, border: bg === "transparent" ? `1px solid ${C.border}` : "none", background: bg, color: fg, fontSize: 13, fontWeight: 700, fontFamily: "inherit", cursor: "pointer" });
  const editRow = (it) => (
    <form key={it.id} onSubmit={saveEdit} style={{ display: "flex", flexDirection: "column", gap: 6, padding: "8px 0", borderTop: `1px solid ${C.border}` }}>
      <div style={{ display: "flex", gap: 6 }}>
        <input value={edit.qty} onChange={(e) => setEdit({ ...edit, qty: e.target.value })} placeholder="Qté" inputMode="numeric" aria-label="Quantité" style={{ ...field, width: 58, flexShrink: 0 }} />
        <input value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} placeholder="Item à commander" aria-label="Item" autoFocus style={{ ...field, flex: 1 }} />
      </div>
      <input value={edit.sup} onChange={(e) => setEdit({ ...edit, sup: e.target.value })} list="order-suppliers" placeholder="Fournisseur (optionnel)" aria-label="Fournisseur" style={field} />
      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
        <button type="button" onClick={() => setEdit(null)} style={btnS("transparent", C.textMuted)}>Annuler</button>
        <button type="submit" disabled={!edit.text.trim()} style={{ ...btnS(C.accent, "white"), opacity: edit.text.trim() ? 1 : 0.5 }}>Enregistrer</button>
      </div>
    </form>
  );

  const row = (it) => edit && edit.id === it.id ? editRow(it) : (
    <div key={it.id} style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "7px 0", borderTop: `1px solid ${C.border}`, opacity: it.ordered ? 0.55 : 1 }}>
      <input type="checkbox" checked={!!it.ordered} onChange={() => toggle(it)} aria-label={"Commandé: " + it.text} style={{ width: 22, height: 22, marginTop: 1, flexShrink: 0, cursor: "pointer" }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, color: C.text, overflowWrap: "anywhere", textDecoration: it.ordered ? "line-through" : "none" }}>
          {it.qty ? <b>{it.qty} × </b> : null}{it.text}
        </div>
        <div style={{ fontSize: 11, color: C.textMuted }}>
          {it.sup ? "🏭 " + it.sup + " · " : ""}{it.ordered ? "✔ commandé" + (it.orderedBy ? " par " + it.orderedBy : "") : (it.by ? "ajouté par " + it.by : "")}
        </div>
      </div>
      {!String(it.id).startsWith("tmp") && <button onClick={() => startEdit(it)} aria-label="Modifier" style={{ background: "transparent", border: "none", color: C.textMuted, fontSize: 15, cursor: "pointer", padding: "2px 4px", flexShrink: 0 }}>✏️</button>}
      <button onClick={() => del(it)} aria-label="Retirer" style={{ background: "transparent", border: "none", color: C.textMuted, fontSize: 16, cursor: "pointer", padding: "2px 6px", flexShrink: 0 }}>✕</button>
    </div>
  );

  return (
    <div style={{ background: C.card, border: `1px solid ${todo.length ? C.accent : C.border}`, borderRadius: 10, padding: "8px 10px", marginBottom: 12 }}>
      <div onClick={toggleOpen} role="button" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }}>
        <div style={{ fontWeight: 700, fontSize: 14, color: C.text }}>🛒 À commander{items ? ` (${todo.length})` : ""}</div>
        <div style={{ fontSize: 12, color: C.textMuted }}>{open ? "▲" : "▼"}</div>
      </div>
      {open && (
        <div style={{ marginTop: 6 }}>
          <form onSubmit={add} style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 6 }}>
            <div style={{ display: "flex", gap: 6 }}>
              <input value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Qté" inputMode="numeric" aria-label="Quantité" style={{ ...field, width: 58, flexShrink: 0 }} />
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Item à commander" aria-label="Item" style={{ ...field, flex: 1 }} />
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input value={sup} onChange={(e) => setSup(e.target.value)} list="order-suppliers" placeholder="Fournisseur (optionnel)" aria-label="Fournisseur" style={{ ...field, flex: 1 }} />
              <datalist id="order-suppliers">{SUPPLIERS.map((s) => <option key={s} value={s} />)}</datalist>
              <button type="submit" disabled={!text.trim() || busy} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: C.accent, color: "white", fontSize: 14, fontWeight: 700, fontFamily: "inherit", cursor: "pointer", opacity: !text.trim() || busy ? 0.5 : 1 }}>Ajouter</button>
            </div>
          </form>
          {err && <div style={{ fontSize: 12, color: "#dc2626", marginBottom: 4 }}>{err}</div>}
          {items === null && <div style={{ fontSize: 12, color: C.textMuted }}>Chargement…</div>}
          {items && !list.length && <div style={{ fontSize: 12, color: C.textMuted }}>Rien à commander pour l'instant.</div>}
          {todo.map(row)}
          {done.map(row)}
          {done.length > 0 && (
            <button onClick={clear} style={{ marginTop: 6, width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${C.border}`, background: "transparent", color: C.textMuted, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
              🧹 Vider les {done.length} article{done.length > 1 ? "s" : ""} commandé{done.length > 1 ? "s" : ""}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
