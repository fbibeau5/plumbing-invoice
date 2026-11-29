import { useMemo, useState } from "react";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const todayIso = () => new Date().toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);

// Factures de fournisseurs reçues par courriel, à payer. Échéance lue sur la facture, sinon estimée à 30 jours.
export default function APayer({ C, receipts, onSetPaid, onOpen }) {
  const [showPaid, setShowPaid] = useState(false);
  const today = todayIso();

  const rows = useMemo(
    () =>
      receipts
        .filter((r) => r.source === "email" && r.status !== "pending" && (Number(r.total) || 0) > 0)
        .map((r) => {
          const due = r.dueDate || (r.date ? addDays(r.date, 30) : "");
          return { r, due, estimated: !r.dueDate, days: due ? daysBetween(today, due) : null };
        }),
    [receipts, today]
  );
  const unpaid = rows.filter((x) => !x.r.paid).sort((a, b) => String(a.due).localeCompare(String(b.due)));
  const paid = rows.filter((x) => x.r.paid).sort((a, b) => String(b.r.paidDate || "").localeCompare(String(a.r.paidDate || ""))).slice(0, 15);

  const groups = [
    { title: "🔴 En retard", color: "#dc2626", list: unpaid.filter((x) => x.days !== null && x.days < 0) },
    { title: "🟠 À payer d'ici 7 jours", color: "#d97706", list: unpaid.filter((x) => x.days !== null && x.days >= 0 && x.days <= 7) },
    { title: "🗓️ Plus tard", color: C.textMuted, list: unpaid.filter((x) => x.days === null || x.days > 7) },
  ];
  const sum = (l) => l.reduce((t, x) => t + (Number(x.r.total) || 0), 0);

  const row = (x) => (
    <div key={x.r.id} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }} onClick={() => onOpen && onOpen(x.r)}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{x.r.supplier}{x.r.invoiceNumber ? " · #" + x.r.invoiceNumber : ""}</div>
          <div style={{ fontSize: 12, color: C.textMuted }}>
            Facture du {x.r.date}
            {x.due ? " · échéance " + x.due + (x.estimated ? " (estimée +30 j)" : x.r.terms ? " (" + x.r.terms + ")" : "") : ""}
            {x.days !== null && !x.r.paid ? " · " + (x.days < 0 ? Math.abs(x.days) + " j de retard" : x.days === 0 ? "aujourd'hui" : "dans " + x.days + " j") : ""}
          </div>
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, color: C.text, whiteSpace: "nowrap" }}>{money(x.r.total)}</div>
      </div>
      <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
        {x.r.paid ? (
          <button onClick={() => onSetPaid(x.r.id, false)} style={{ padding: "8px 12px", borderRadius: 8, border: `1px solid ${C.border}`, background: "transparent", color: C.text, fontSize: 12, cursor: "pointer" }}>↩️ Annuler (payée le {x.r.paidDate})</button>
        ) : (
          <button onClick={() => onSetPaid(x.r.id, true)} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "#16a34a", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>✅ Marquer payée</button>
        )}
      </div>
    </div>
  );

  if (!rows.length) return <div style={{ color: C.textMuted, fontSize: 13, padding: 16, textAlign: "center" }}>Aucune facture de fournisseur reçue par courriel pour l'instant. Après les avoir approuvées dans Reçus, elles apparaissent ici.</div>;

  return (
    <div>
      <div style={{ background: C.card, border: `1px solid ${C.accent}`, borderRadius: 10, padding: "10px 12px", marginBottom: 12 }}>
        <div style={{ fontSize: 13, color: C.textMuted }}>Total à payer</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: C.text }}>{money(sum(unpaid))}</div>
        <div style={{ fontSize: 12, color: C.textMuted }}>{unpaid.length} facture(s) · dont {money(sum(groups[0].list))} en retard</div>
      </div>
      {groups.map((g) => g.list.length > 0 && (
        <div key={g.title} style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: g.color, margin: "6px 0" }}>{g.title} — {money(sum(g.list))}</div>
          {g.list.map(row)}
        </div>
      ))}
      {!unpaid.length && <div style={{ color: "#16a34a", fontSize: 14, fontWeight: 700, padding: 8 }}>✅ Tout est payé.</div>}
      <button onClick={() => setShowPaid(!showPaid)} style={{ marginTop: 6, background: "none", border: "none", color: C.accent, fontSize: 13, cursor: "pointer", textDecoration: "underline" }}>
        {showPaid ? "Cacher" : "Voir"} les dernières factures payées ({paid.length})
      </button>
      {showPaid && paid.map(row)}
      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 10, lineHeight: 1.5 }}>
        L'échéance vient de la facture quand elle est lue; sinon elle est estimée à 30 jours après la date de facture. Marquer « payée » ne paie rien: c'est seulement ton suivi.
      </div>
    </div>
  );
}
