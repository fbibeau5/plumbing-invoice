import React, { useState } from "react";
import { chainOf, verOf } from "./listVersions";

// Bouton « Déduire du stock » d'une liste de matériel sauvegardée (Historique) reliée à un chantier.
// Une seule sortie par liste; « Annuler la sortie » remet les quantités. Données: /api/catalog-data?stock=1
const post = (body) =>
  fetch("/api/catalog-data?stock=1", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => ({ ok: r.ok, data: await r.json().catch(() => ({})) }));

export default function StockDeduct({ C, entry, history, moves, onChanged }) {
  const [busy, setBusy] = useState(false);
  const move = (moves || []).find((m) => m.ref === entry.id);
  const btn = { padding: "8px 10px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" };

  const deduct = async () => {
    const items = (entry.items || []).filter((i) => i.product && i.product.code).map((i) => ({ code: i.product.code, name: i.product.name, qty: i.qty }));
    if (!window.confirm(`Déduire ${items.length} produits du stock pour ce chantier?`)) return;
    setBusy(true);
    const { ok, data } = await post({ action: "deduct", ref: entry.id, eventId: entry.eventId, items }).catch(() => ({ ok: false, data: {} }));
    setBusy(false);
    if (!ok) { window.alert(data.error || "Erreur: la sortie n'a pas été enregistrée."); return; }
    if (data.missing && data.missing.length) {
      window.alert("Sortie faite, mais le stock était insuffisant ou absent pour:\n" + data.missing.slice(0, 15).map((m) => `• ${m.name}: besoin ${m.wanted}, en stock ${m.had}`).join("\n") + (data.missing.length > 15 ? `\n… et ${data.missing.length - 15} autres` : ""));
    }
    onChanged();
  };
  const undo = async () => {
    if (!window.confirm("Annuler la sortie et remettre les quantités dans le stock?")) return;
    setBusy(true);
    const { ok, data } = await post({ action: "undoDeduct", ref: entry.id }).catch(() => ({ ok: false, data: {} }));
    setBusy(false);
    if (!ok) window.alert(data.error || "Erreur: la sortie n'a pas été annulée.");
    onChanged();
  };

  if (move) {
    return (
      <div style={{ marginBottom: 10, fontSize: 12, color: "#16a34a", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        ✅ Déduite du stock le {new Date(move.at).toLocaleDateString("fr-CA", { day: "numeric", month: "short" })}
        <button onClick={undo} disabled={busy} style={{ ...btn, background: "none", border: `1px solid ${C.border}`, color: C.textMuted, padding: "4px 8px", fontWeight: 400 }}>Annuler la sortie</button>
      </div>
    );
  }
  // Une autre version de cette liste (V1, V2…) a déjà été déduite: pas de 2e sortie
  const other = chainOf(history, entry).find((v) => v.id !== entry.id && (moves || []).some((m) => m.ref === v.id));
  if (other) return <div style={{ marginBottom: 10, fontSize: 12, color: "#16a34a" }}>✅ Version V{verOf(other)} de cette liste déjà déduite du stock (pas de 2e sortie).</div>;
  if (!entry.eventId) return <div style={{ marginBottom: 10, fontSize: 11, color: C.textMuted }}>Relie cette liste à un chantier pour pouvoir la déduire du stock.</div>;
  return (
    <button onClick={deduct} disabled={busy} style={{ ...btn, width: "100%", marginBottom: 10, background: C.card, border: `1px solid ${C.accent}`, color: C.accent }}>
      {busy ? "…" : "🗃️ Déduire du stock"}
    </button>
  );
}
