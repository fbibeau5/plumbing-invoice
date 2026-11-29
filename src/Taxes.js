import { useMemo, useState } from "react";

const TPS = 0.05;
const TVQ = 0.09975;
const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const money = (n) => (Number(n) || 0).toLocaleString("fr-CA", { style: "currency", currency: "CAD" });

// Résumé mensuel TPS/TVQ: taxes perçues sur tes factures moins taxes payées sur tes achats
export default function Taxes({ C, receipts, history }) {
  const [year, setYear] = useState(String(new Date().getFullYear()));

  const years = useMemo(() => {
    const set = new Set([String(new Date().getFullYear())]);
    receipts.forEach((r) => r.date && set.add(String(r.date).slice(0, 4)));
    history.forEach((h) => h.savedAt && set.add(String(h.savedAt).slice(0, 4)));
    return [...set].sort().reverse();
  }, [receipts, history]);

  const months = useMemo(() => {
    const rows = MOIS.map((name, i) => ({ name, key: year + "-" + String(i + 1).padStart(2, "0"), tpsC: 0, tvqC: 0, tpsP: 0, tvqP: 0, nFact: 0, nAchat: 0 }));
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
    history.forEach((h) => {
      const row = byKey[String(h.savedAt || "").slice(0, 7)];
      if (!row) return;
      const sub = h.subtotal || 0;
      row.tpsC += sub * TPS;
      row.tvqC += sub * TVQ;
      row.nFact += 1;
    });
    receipts.forEach((r) => {
      const row = byKey[String(r.date || "").slice(0, 7)];
      if (!row) return;
      row.tpsP += Number(r.tps) || 0;
      row.tvqP += Number(r.tvq) || 0;
      row.nAchat += 1;
    });
    return rows;
  }, [receipts, history, year]);

  const total = months.reduce((t, m) => ({ tpsC: t.tpsC + m.tpsC, tvqC: t.tvqC + m.tvqC, tpsP: t.tpsP + m.tpsP, tvqP: t.tvqP + m.tvqP }), { tpsC: 0, tvqC: 0, tpsP: 0, tvqP: 0 });
  const cardStyle = { background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 8 };
  const line = (label, c, p) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.text, padding: "2px 0", gap: 8 }}>
      <span>{label}</span>
      <span style={{ textAlign: "right" }}>
        <span style={{ color: C.textMuted, fontSize: 12 }}>{money(c)} − {money(p)} = </span>
        <b style={{ color: c - p >= 0 ? "#b45309" : "#16a34a" }}>{money(c - p)}</b>
      </span>
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
        <select value={year} onChange={(e) => setYear(e.target.value)} style={{ padding: "10px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.inputBg, color: C.text, fontSize: 15 }}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <div style={{ fontSize: 12, color: C.textMuted }}>perçue − payée = à remettre (en orange) ou à récupérer (en vert)</div>
      </div>

      <div style={{ ...cardStyle, borderColor: C.accent }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 4 }}>Total {year}</div>
        {line("TPS", total.tpsC, total.tpsP)}
        {line("TVQ", total.tvqC, total.tvqP)}
      </div>

      {months.filter((m) => m.nFact || m.nAchat).reverse().map((m) => (
        <div key={m.key} style={cardStyle}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{m.name}</div>
          <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 4 }}>{m.nFact} facture(s) · {m.nAchat} achat(s)</div>
          {line("TPS", m.tpsC, m.tpsP)}
          {line("TVQ", m.tvqC, m.tvqP)}
        </div>
      ))}
      {!months.some((m) => m.nFact || m.nAchat) && <div style={{ color: C.textMuted, fontSize: 13, padding: 12 }}>Aucune donnée pour {year}.</div>}

      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 8, lineHeight: 1.5 }}>
        Estimation à titre indicatif, pas un avis comptable. Taxes perçues = sous-total de chaque facture sauvegardée × 5 % et 9,975 %, au mois où la facture est sauvegardée.
        Taxes payées = TPS/TVQ lues sur les reçus et factures de fournisseurs déjà approuvés (les factures « à vérifier » ne comptent pas). Vérifie avec ton comptable.
      </div>
    </div>
  );
}
