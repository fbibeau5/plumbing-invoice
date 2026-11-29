import React from "react";

// Suivi simple des paiements (acomptes) d'une facture sauvegardée dans l'historique.

const money = (n) => new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" }).format(Number(n) || 0);

export const paidOf = (entry) => (entry.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
export const balanceOf = (entry) => Math.max(0, +((entry.total || 0) - paidOf(entry)).toFixed(2));
export const outstanding = (entries) => entries.reduce((s, e) => s + balanceOf(e), 0);
export const fmtMoney = money;

export default function PaymentRow({ entry, C, onChange }) {
  const paid = paidOf(entry);
  const balance = balanceOf(entry);
  const status = paid <= 0 ? "Impayé" : balance <= 0.005 ? "Payé" : "Acompte reçu";
  const color = status === "Payé" ? "#16a34a" : status === "Impayé" ? "#c0392b" : "#d97706";
  const payments = entry.payments || [];

  const addPayment = () => {
    const raw = window.prompt(`Montant reçu (solde: ${money(balance)}):`, balance > 0 ? balance.toFixed(2) : "");
    if (raw === null) return;
    const amount = parseFloat(String(raw).replace(",", ".").replace(/[^0-9.]/g, ""));
    if (!amount || amount <= 0) return;
    onChange([...payments, { date: new Date().toISOString().slice(0, 10), amount: +amount.toFixed(2) }]);
  };

  const removeLast = () => {
    if (!payments.length) return;
    const last = payments[payments.length - 1];
    if (window.confirm(`Annuler le dernier paiement (${money(last.amount)} le ${last.date})?`)) onChange(payments.slice(0, -1));
  };

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 10, padding: "8px 10px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8 }}>
      <div style={{ fontSize: 12, color: C.text }}>
        <span style={{ fontWeight: 700, color }}>💰 {status}</span>
        {paid > 0 && <span style={{ color: C.textMuted }}> · reçu {money(paid)}</span>}
        {balance > 0.005 && <span style={{ color: C.textMuted }}> · solde {money(balance)}</span>}
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        {balance > 0.005 && (
          <button onClick={addPayment} style={{ padding: "6px 10px", background: C.accent, border: "none", borderRadius: 6, color: "white", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>+ Paiement</button>
        )}
        {payments.length > 0 && (
          <button onClick={removeLast} title="Annuler le dernier paiement" style={{ padding: "6px 8px", background: "transparent", border: `1px solid ${C.border}`, borderRadius: 6, color: C.textMuted, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>↩</button>
        )}
      </div>
    </div>
  );
}
