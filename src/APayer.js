import { useEffect, useMemo, useState } from "react";

const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const todayIso = () => new Date().toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);

// Factures de fournisseurs reçues par courriel, à payer. Échéance lue sur la facture, sinon estimée à 30 jours.
const post = (body) => fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

// Vérification avec les états de compte des fournisseurs (courriels): une facture qui n'y figure plus = payée.
function StatementCheck({ C, onReload }) {
  const [last, setLast] = useState(null);
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState(null); // résultats de la vérification manuelle
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/receipts-data?statements=1").then((r) => r.json()).then((d) => d && setLast(d)).catch(() => {}); }, []);

  const run = async () => {
    setBusy(true); setMsg(""); setSteps(null);
    const parsed = [], msgs = []; let skip = [], n = 0;
    try {
      for (let i = 0; i < 20; i++) {
        setMsg(n ? `Lecture des relevés… (${n} lu${n > 1 ? "s" : ""})` : "Lecture des courriels…");
        const d = await post({ action: "statementsCheck", skip });
        if (d.error) throw new Error(d.error);
        if (d.done) break;
        skip = d.skipMsgs || skip; msgs.push(d.msgId); n++;
        if (d.st) parsed.push(d.st);
      }
      if (!n) { setMsg("Aucun état de compte trouvé dans les 45 derniers jours."); setBusy(false); return; }
      const c = await post({ action: "statementsCompare", parsed });
      if (!c.ok) throw new Error(c.error || "Erreur");
      setSteps({ suppliers: c.suppliers || [], proposals: c.proposals || [], msgs });
      setMsg("");
    } catch (e) { setMsg("Erreur: " + e.message); }
    setBusy(false);
  };
  const proposals = steps ? steps.proposals : [];
  const apply = async () => {
    setBusy(true);
    try {
      const d = await post({ action: "statementsApply", items: proposals.map((p) => ({ id: p.id, d: p.stmtDate })), msgs: steps.msgs });
      if (!d.ok) throw new Error(d.error || "Erreur");
      setMsg("✓ " + d.paid + " facture(s) marquée(s) payée(s).");
      setSteps(null); onReload && onReload();
    } catch (e) { setMsg("Erreur: " + e.message); }
    setBusy(false);
  };
  const btn = (primary) => ({ padding: "9px 12px", borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: "pointer", border: `1px solid ${primary ? C.accent : C.border}`, background: primary ? C.accent : "transparent", color: primary ? "#fff" : C.text });

  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 4 }}>📑 États de compte</div>
      <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>
        Une facture qui ne figure plus sur l'état de compte du fournisseur est considérée payée; si elle y est encore, elle reste due. Vérification automatique le dernier jour de chaque mois.
        {last && last.at ? ` Dernière vérification automatique: ${String(last.at).slice(0, 10)} (${last.paid} payée${last.paid > 1 ? "s" : ""}).` : ""}
      </div>
      <button onClick={run} disabled={busy} style={{ ...btn(false), opacity: busy ? 0.6 : 1 }}>{busy && !steps ? "Lecture en cours…" : "🔍 Vérifier maintenant"}</button>
      {msg && <div style={{ fontSize: 13, marginTop: 8, color: msg.startsWith("✓") ? "#16a34a" : C.text }}>{msg}</div>}
      {steps && (
        <div style={{ marginTop: 10 }}>
          {!steps.suppliers.length && <div style={{ fontSize: 12, color: C.textMuted }}>Aucun relevé de fournisseur reconnu.</div>}
          {steps.suppliers.map((x) => (
            <div key={x.slug} style={{ fontSize: 12, color: C.textMuted, marginBottom: 6, overflowWrap: "anywhere" }}>
              <b style={{ color: C.text }}>{x.supplier}</b>{x.stmtDate ? " · relevé du " + x.stmtDate : ""}{x.accounts && x.accounts.length > 1 ? " · " + x.accounts.length + " comptes" : ""}
              {x.skip ? " — " + x.skip : ` — ${x.proposals.length} payée(s), ${x.stillOpen} encore due(s)`}
              {x.proposals.map((p) => (
                <div key={p.id} style={{ marginLeft: 10, color: C.text }}>✅ {p.invoiceNumber ? "#" + p.invoiceNumber + " · " : ""}{p.date} · {money(p.total)}</div>
              ))}
            </div>
          ))}
          {!busy && proposals.length > 0 && <button onClick={apply} style={{ ...btn(true), marginTop: 4 }}>Marquer {proposals.length} facture(s) payée(s)</button>}
          {!busy && !proposals.length && <div style={{ fontSize: 12, color: C.textMuted }}>Rien à changer.</div>}
        </div>
      )}
    </div>
  );
}

export default function APayer({ C, receipts, onSetPaid, onOpen, onReload }) {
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
          <button onClick={() => onSetPaid(x.r.id, false)} style={{ padding: "8px 12px", borderRadius: 8, border: `1px solid ${C.border}`, background: "transparent", color: C.text, fontSize: 12, cursor: "pointer" }}>↩️ Annuler (payée le {x.r.paidDate}{x.r.paidBy === "statement" ? ", d'après l'état de compte" : ""})</button>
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
      <StatementCheck C={C} onReload={onReload} />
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
