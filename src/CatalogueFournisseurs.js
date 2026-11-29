import { useEffect, useMemo, useState } from "react";
import { EmailPdfs } from "./PdfPages";

const slugOf = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "inconnu";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });

// Catalogue des items facturés par les fournisseurs (lu depuis les factures PDF importées)
export default function CatalogueFournisseurs({ C }) {
  const [suppliers, setSuppliers] = useState(null);
  const [slug, setSlug] = useState("");
  const [items, setItems] = useState(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const [byInvoice, setByInvoice] = useState({});
  const [viewId, setViewId] = useState("");

  useEffect(() => {
    fetch("/api/receipts-data?suppliers=1")
      .then((r) => r.json())
      .then((d) => {
        setSuppliers(d || {});
        const first = Object.keys(d || {})[0];
        if (first) setSlug(first);
      })
      .catch(() => setSuppliers({}));
  }, []);

  useEffect(() => {
    fetch("/api/receipts-data")
      .then((r) => r.json())
      .then((list) => {
        const m = {};
        (Array.isArray(list) ? list : []).forEach((r) => {
          if (r.gmailMessageId && r.invoiceNumber) m[slugOf(r.supplier) + "|" + String(r.invoiceNumber).trim()] = r.id;
        });
        setByInvoice(m);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!slug) return;
    setItems(null);
    setOpen("");
    fetch("/api/receipts-data?items=" + encodeURIComponent(slug))
      .then((r) => r.json())
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch(() => setItems([]));
  }, [slug]);

  const shown = useMemo(() => {
    const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const words = norm(q).split(/\s+/).filter(Boolean);
    const list = (items || []).filter((it) => {
      if (!words.length) return true;
      const hay = norm((it.d || "") + " " + (it.c || ""));
      return words.every((w) => hay.includes(w)); // chaque mot doit s'y trouver, accents et ordre ignorés
    });
    return [...list].sort((a, b) => (a.d || "").localeCompare(b.d || "", "fr")).slice(0, 300);
  }, [items, q]);

  const chip = (active) => ({
    padding: "8px 12px", borderRadius: 999, fontSize: 13, fontWeight: 600, cursor: "pointer",
    border: `1px solid ${active ? C.accent : C.border}`, background: active ? C.accent : "transparent", color: active ? "#fff" : C.text,
  });

  if (suppliers === null) return <div style={{ color: C.textMuted, fontSize: 13, padding: 12 }}>Chargement…</div>;
  const slugs = Object.keys(suppliers);
  if (!slugs.length) {
    return (
      <div style={{ color: C.textMuted, fontSize: 13, padding: 16, textAlign: "center" }}>
        Le catalogue est vide pour l'instant. Il se remplit avec les factures PDF importées par courriel.
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {slugs.map((s) => (
          <button key={s} onClick={() => setSlug(s)} style={chip(s === slug)}>
            {suppliers[s].name} ({suppliers[s].count})
          </button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); }} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="🔍 Chercher un item ou un code…"
          style={{ flex: 1, minWidth: 0, boxSizing: "border-box", padding: "12px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 16 }}
        />
        <button type="submit" style={{ padding: "0 14px", borderRadius: 10, border: "none", background: C.accent, color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>Chercher</button>
        {q && <button type="button" onClick={() => setQ("")} style={{ padding: "0 12px", borderRadius: 10, border: `1px solid ${C.border}`, background: "transparent", color: C.text, fontSize: 15, cursor: "pointer" }}>✕</button>}
      </form>
      {items && <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>{q.trim() ? shown.length + " résultat(s) pour « " + q.trim() + " » sur " + items.length + " items" : items.length + " items"}</div>}
      {items === null && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement…</div>}
      {items && !shown.length && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucun item.</div>}
      {shown.map((it) => (
        <div key={it.k} onClick={() => setOpen(open === it.k ? "" : it.k)} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6, cursor: "pointer" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{it.d || it.c}</div>
              <div style={{ fontSize: 12, color: C.textMuted }}>
                {it.c ? "Code " + it.c + " · " : ""}acheté {it.n}× · dernier achat {it.dt}
              </div>
            </div>
            <div style={{ fontSize: 15, fontWeight: 700, color: C.text, whiteSpace: "nowrap" }}>
              {money(it.p)}{it.u ? <span style={{ fontSize: 11, color: C.textMuted }}> /{it.u}</span> : null}
            </div>
          </div>
          {open === it.k && (
            <div style={{ marginTop: 8, borderTop: `1px solid ${C.border}`, paddingTop: 6 }}>
              {(it.h || []).map((h, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.textMuted, padding: "2px 0" }}>
                  <span>
                    {h[0]}{h[3] ? " · fact. " + h[3] : ""}
                    {byInvoice[slug + "|" + String(h[3]).trim()] && (
                      <button
                        onClick={(e) => { e.stopPropagation(); setViewId(byInvoice[slug + "|" + String(h[3]).trim()]); }}
                        style={{ marginLeft: 8, background: "none", border: `1px solid ${C.accent}`, borderRadius: 6, color: C.accent, fontSize: 12, fontWeight: 600, padding: "3px 8px", cursor: "pointer" }}
                      >
                        📄 Voir la facture
                      </button>
                    )}
                  </span>
                  <span>{h[2]} × {money(h[1])}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      {shown.length === 300 && <div style={{ fontSize: 12, color: C.textMuted, textAlign: "center" }}>300 premiers résultats — précise ta recherche.</div>}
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
    </div>
  );
}
