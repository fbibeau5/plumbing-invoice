import { useEffect, useMemo, useState } from "react";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });

// Catalogue des items facturés par les fournisseurs (lu depuis les factures PDF importées)
export default function CatalogueFournisseurs({ C }) {
  const [suppliers, setSuppliers] = useState(null);
  const [slug, setSlug] = useState("");
  const [items, setItems] = useState(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");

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
    if (!slug) return;
    setItems(null);
    setOpen("");
    fetch("/api/receipts-data?items=" + encodeURIComponent(slug))
      .then((r) => r.json())
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch(() => setItems([]));
  }, [slug]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = (items || []).filter((it) => !t || (it.d + " " + it.c).toLowerCase().includes(t));
    return list.sort((a, b) => (a.d || "").localeCompare(b.d || "", "fr")).slice(0, 300);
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
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="🔍 Chercher un item ou un code…"
        style={{ width: "100%", boxSizing: "border-box", padding: "12px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 15, marginBottom: 10 }}
      />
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
                  <span>{h[0]}{h[3] ? " · fact. " + h[3] : ""}</span>
                  <span>{h[2]} × {money(h[1])}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      {shown.length === 300 && <div style={{ fontSize: 12, color: C.textMuted, textAlign: "center" }}>300 premiers résultats — précise ta recherche.</div>}
    </div>
  );
}
