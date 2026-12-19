// « 📄 Envoyer une soumission au client » (onglet Liste, mobile + bureau).
// Le courriel ne part que quand on touche le bouton et qu'on confirme (jamais automatique).
// Le client reçoit le résumé + un lien vers une page « J'accepte » (api/_quote.js), valide 30 jours.
import React, { useEffect, useState } from "react";
import { getWho } from "./Identity";

const isLabor = (p) => [1251, 1252, "1251", "1252"].includes(p.code) || /plombier seul|equipe de 2|équipe de 2|main.d.?(oe|œ)uvre/i.test(p.name || "");
const TPS = 0.05, TVQ = 0.09975;
const money = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " $";
const dFr = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-CA", { day: "numeric", month: "short" }) : "");

export default function QuoteButton({ C, items, margeBonus, clientName, jobAddress, jobDesc, event, entryId, compact }) {
  const [busy, setBusy] = useState(false);
  const [st, setSt] = useState(null); // état de la soumission de cette liste

  useEffect(() => {
    setSt(null);
    if (!entryId) return;
    let off = false;
    fetch("/api/send-agreement?quoteFor=" + encodeURIComponent(entryId)).then((r) => (r.ok ? r.json() : null)).then((d) => { if (!off && d) setSt(d.quote || null); }).catch(() => {});
    return () => { off = true; };
  }, [entryId]);

  const lines = (items || []).map((i) => ({ name: i.product.name, dim: i.product.dim || "", qty: i.qty, price: Math.round(i.product.sell * (1 + Math.max(0, margeBonus || 0)) * 100) / 100, lab: isLabor(i.product) }));
  const discount = margeBonus < 0 ? -margeBonus : 0; // rabais de marge → « Rabais de volume » visible par le client
  const sub = lines.reduce((s, l) => s + l.qty * l.price, 0) * (1 - discount);
  const total = sub * (1 + TPS + TVQ);

  async function send() {
    if (!lines.length || busy) return;
    const email = window.prompt("Courriel du client pour la soumission :", (event && event.clientEmail) || (st && st.clientEmail) || "");
    if (!email) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { alert("Courriel invalide"); return; }
    const hasLab = lines.some((l) => l.lab) && lines.some((l) => !l.lab);
    const split = hasLab && window.confirm("Séparer le montant main-d'œuvre et le montant matériaux pour ce client ?\n\nOK = oui, séparer · Annuler = total seulement.\n(Le client ne voit jamais le prix de chaque item.)");
    const who = clientName || (event && (event.clientName || event.title)) || "";
    if (!window.confirm(`Envoyer la soumission à ${email.trim()} ?\n\n${lines.length} item(s) · Total ${money(total)} taxes incluses\n${split ? "Main-d'œuvre et matériaux séparés.\n" : "Total seulement (pas de prix par item).\n"}${discount ? "Rabais de volume de " + Math.round(discount * 100) + " % affiché.\n" : ""}Valide 30 jours. Le client pourra l'accepter en ligne.`)) return;
    setBusy(true);
    try {
      const r = await fetch("/api/send-agreement?quote=1", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientEmail: email.trim(), clientName: who, address: jobAddress || (event && event.address) || "", jobDesc: jobDesc || "", items: lines, split, discount, entryId: entryId || "", eventId: (event && event.id) || "", by: getWho() }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) { setSt({ status: "sent", sentAt: new Date().toISOString(), clientEmail: email.trim(), total: d.total }); alert("Soumission envoyée à " + email.trim() + ". Tu recevras une notification si le client l'accepte."); }
      else alert("Erreur : " + (d.error || "envoi impossible"));
    } catch (e) { alert("Erreur réseau : " + e.message); }
    setBusy(false);
  }

  const disabled = !lines.length || busy;
  return (
    <div>
      <button onClick={send} disabled={disabled} style={{ width: "100%", padding: compact ? 10 : 13, background: "transparent", border: `1.5px solid ${disabled ? C.border : "#1b5e20"}`, borderRadius: compact ? 6 : 10, color: disabled ? C.textLight : "#1b5e20", cursor: disabled ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: compact ? 13 : 14, fontWeight: 700 }}>
        {busy ? "Envoi…" : st ? "📄 Renvoyer une soumission au client" : "📄 Envoyer une soumission au client"}
      </button>
      {st && (
        <div style={{ fontSize: 12, marginTop: 5, textAlign: "center", color: st.status === "accepted" ? "#16a34a" : C.textMuted, fontWeight: st.status === "accepted" ? 700 : 400 }}>
          {st.status === "accepted"
            ? `✅ Acceptée le ${dFr(st.acceptedAt)}${st.acceptedName ? " par " + st.acceptedName : ""} (${money(st.total)})`
            : `📨 Envoyée le ${dFr(st.sentAt)} à ${st.clientEmail || "client"} · en attente${st.expires && Date.now() > new Date(st.expires).getTime() ? " (expirée)" : ""}`}
        </div>
      )}
    </div>
  );
}
