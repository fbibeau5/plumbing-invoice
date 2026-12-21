import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Barre du bas (iPhone): 4 onglets principaux + « Plus ». Basse, sans emojis, et masquée quand le clavier est ouvert
// (c'est le clavier qui la faisait flotter au milieu de l'écran).

const I = {
  parse: <><path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" /><rect x="5" y="6" width="14" height="15" rx="2" /><path d="M9 12h6M9 16h4" /></>,
  invoice: <><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8" /></>,
  schedule: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  catalog: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  history: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  achats: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="M9 8h6M9 12h6" /></>,
  stock: <><rect x="3" y="4" width="18" height="5" rx="1.5" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" /></>,
  finances: <><circle cx="12" cy="12" r="9" /><path d="M14.5 9.2c-.4-.8-1.4-1.2-2.5-1.2-1.5 0-2.6.7-2.6 1.9 0 2.6 5.2 1.3 5.2 4 0 1.2-1.1 2-2.6 2-1.2 0-2.2-.5-2.6-1.4M12 6.5V8M12 16v1.5" /></>,
  margins: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  rapport: <><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></>,
  more: <><circle cx="5.5" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="18.5" cy="12" r="1.4" fill="currentColor" /></>,
};
export const NavIcon = ({ id, size = 24 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[id] || I.more}</svg>
);

const lum = (hex) => {
  const h = String(hex || "#000").replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(f.slice(0, 6), 16) || 0;
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

const TEXT_INPUT = (el) => {
  if (!el || !el.tagName) return false;
  const t = el.tagName;
  if (t === "TEXTAREA" || t === "SELECT") return true;
  if (t === "INPUT") return !["checkbox", "radio", "button", "submit", "range", "file", "color"].includes((el.type || "").toLowerCase());
  return !!el.isContentEditable;
};

export default function BottomNav({ C, tab, tabs, mainIds, badges = {}, onSelect, themeName = "" }) {
  const [more, setMore] = useState(false);
  const [kb, setKb] = useState(false); // clavier ouvert → la barre se cache
  useEffect(() => {
    const on = (e) => { if (TEXT_INPUT(e.target)) setKb(true); };
    const off = () => setTimeout(() => { if (!TEXT_INPUT(document.activeElement)) setKb(false); }, 60);
    document.addEventListener("focusin", on);
    document.addEventListener("focusout", off);
    return () => { document.removeEventListener("focusin", on); document.removeEventListener("focusout", off); };
  }, []);
  useEffect(() => { setMore(false); }, [tab]);

  const dark = lum(C.header) < 0.6;
  const fg = dark ? "255,255,255" : "20,30,45";
  const main = mainIds.map((id) => tabs.find((t) => t.id === id)).filter(Boolean);
  const rest = tabs.filter((t) => !mainIds.includes(t.id));
  const inMore = rest.some((t) => t.id === tab);

  const Item = ({ id, label, active, onClick, badge }) => (
    <button onClick={onClick} aria-label={label} aria-current={active ? "page" : undefined} style={{ flex: 1, minWidth: 0, background: "none", border: "none", padding: "6px 2px 4px", cursor: "pointer", fontFamily: "inherit", display: "flex", flexDirection: "column", alignItems: "center", gap: 2, color: `rgba(${fg},${active ? 1 : 0.55})`, WebkitTapHighlightColor: "transparent", touchAction: "manipulation" }}>
      <span style={{ position: "relative", width: 52, height: 28, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", background: active ? `rgba(${fg},.16)` : "transparent", transition: "background .18s" }}>
        <NavIcon id={id} size={22} />
        {badge > 0 && <span style={{ position: "absolute", top: -3, right: 4, minWidth: 16, height: 16, padding: "0 4px", boxSizing: "border-box", borderRadius: 8, background: "#e85d26", color: "#fff", fontSize: 10, fontWeight: 700, lineHeight: "16px", textAlign: "center" }}>{badge > 99 ? "99+" : badge}</span>}
      </span>
      <span style={{ fontSize: 11, fontWeight: active ? 700 : 500, letterSpacing: 0.1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{label}</span>
    </button>
  );

  // Rendue directement dans <body> (portail): sur iPhone, une barre fixe avec flou (backdrop-filter) placée
  // dans un parent « isolation: isolate » restait parfois figée au milieu de l'écran pendant le défilement.
  const ui = (
    <>
      {more && (
        <div onClick={() => setMore(false)} style={{ position: "fixed", inset: 0, zIndex: 54, background: "rgba(0,0,0,.45)" }}>
          <div onClick={(e) => e.stopPropagation()} role="menu" style={{ position: "absolute", left: 10, right: 10, bottom: "calc(64px + env(safe-area-inset-bottom) + 8px)", background: C.card, border: `1px solid ${C.border}`, borderRadius: 18, padding: 12, boxShadow: "0 12px 40px rgba(0,0,0,.35)", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {rest.map((t) => {
              const act = t.id === tab;
              return (
                <button key={t.id} role="menuitem" onClick={() => { setMore(false); onSelect(t.id); }} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: "14px 6px 10px", borderRadius: 14, border: `1px solid ${act ? C.accent : C.border}`, background: act ? C.accent : C.inputBg, color: act ? "#fff" : C.text, cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: act ? 700 : 600, WebkitTapHighlightColor: "transparent" }}>
                  <NavIcon id={t.id} size={26} />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <nav className={"no-print app-nav nav-theme-" + themeName} aria-label="Navigation" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 55, background: C.headerBg || C.header, borderTop: `1px solid rgba(${fg},.12)`, boxShadow: "0 -4px 18px rgba(0,0,0,.12)", display: "flex", paddingBottom: "env(safe-area-inset-bottom)", transform: kb ? "translateY(110%)" : "none", transition: "transform .2s ease" }}>
        {main.map((t) => <Item key={t.id} id={t.id} label={t.label} active={t.id === tab} badge={badges[t.id]} onClick={() => { setMore(false); onSelect(t.id); }} />)}
        <Item id="more" label="Plus" active={more || inMore} onClick={() => setMore((v) => !v)} />
      </nav>
    </>
  );
  return typeof document !== "undefined" ? createPortal(ui, document.body) : ui;
}
