// Facture en vrai fichier PDF (nom clair), à enregistrer dans le téléphone ou à partager.
// iPhone: menu de partage → « Enregistrer dans Fichiers », Messages, Mail… Ordinateur: téléchargement.
// Une page web ne peut pas écrire seule dans Fichiers: le menu de partage est obligatoire sur iPhone.
import React, { useEffect, useState } from "react";

const TPS = 0.05, TVQ = 0.09975;
const NAVY = [12, 34, 64];

// Les polices de base du PDF ne connaissent que l'alphabet latin: on remplace les espaces et guillemets spéciaux, on retire les emoji.
const clean = (s) => String(s == null ? "" : s).normalize("NFC")
  .replace(/[\u00A0\u202F\u2009]/g, " ").replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201C\u201D\u2033]/g, '"')
  .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\u0153/g, "oe").replace(/\u0152/g, "Oe").replace(/\u2026/g, "...")
  .replace(/[^\n\x20-\x7E\u00A1-\u00FF]/g, "").trim();
const money = (n) => clean((Math.round((Number(n) || 0) * 100) / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + " $";
const safe = (s) => String(s || "").replace(/œ/g, "oe").replace(/Œ/g, "Oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 _-]+/g, "").trim().replace(/\s+/g, "_").slice(0, 40);

// Chargé d'avance (à l'affichage du bouton): iOS n'ouvre le partage que s'il suit directement le toucher
let lib = null, logo = null, loading = null;
export function preloadPdf() {
  if (!loading) {
    loading = Promise.all([
      import("jspdf").then((m) => { lib = m.jsPDF; }),
      fetch((process.env.PUBLIC_URL || "") + "/logo-pdf.jpg").then((r) => (r.ok ? r.blob() : null)).then((b) => b && new Promise((res) => {
        const fr = new FileReader(); fr.onload = () => { logo = fr.result; res(); }; fr.onerror = res; fr.readAsDataURL(b);
      })).catch(() => {}), // sans logo: le nom de l'entreprise est écrit à la place
    ]).catch((e) => { loading = null; throw e; });
  }
  return loading;
}

// inv = { items, margeBonus, clientName, address, jobDesc, num, date: Date }
export function buildInvoicePdf(inv) {
  // eslint-disable-next-line new-cap
  const doc = new lib({ unit: "pt", format: "letter" });
  const W = 612, H = 792, M = 40, R = W - M;
  const col = { dim: 318, qty: 412, unit: 490, tot: R - 6 };
  // Mêmes calculs que « Imprimer / PDF »: bonification comprise dans les prix, rabais affiché « Rabais de volume »
  const mul = 1 + Math.max(0, inv.margeBonus || 0);
  const disc = inv.margeBonus < 0 ? -inv.margeBonus : 0;
  const base = inv.items.reduce((s, i) => s + i.qty * i.product.sell, 0) * mul;
  const sub = base * (1 - disc);

  if (logo) doc.addImage(logo, "JPEG", M, 32, 220, 80);
  else { doc.setFont("helvetica", "bold").setFontSize(20).setTextColor(...NAVY); doc.text("Plomberie Révolution", M, 66); }
  doc.setFont("helvetica", "bold").setFontSize(17).setTextColor(...NAVY);
  doc.text(clean(`Facture #${inv.num || ""}`), R, 50, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(120);
  doc.text(clean(inv.date.toLocaleDateString("fr-CA", { year: "numeric", month: "long", day: "numeric" })), R, 66, { align: "right" });
  doc.setTextColor(50);
  let y = 84;
  for (const [l, v] of [["Client", inv.clientName], ["Adresse", inv.address], ["Travaux", inv.jobDesc]]) {
    if (!clean(v)) continue;
    for (const t of doc.splitTextToSize(`${l} : ${clean(v)}`, 280)) { doc.text(t, R, y, { align: "right" }); y += 13; }
  }
  y = Math.max(y, 118) + 4;
  doc.setDrawColor(...NAVY).setLineWidth(2).line(M, y, R, y);
  y += 20;

  const head = () => {
    doc.setFillColor(...NAVY).rect(M, y, R - M, 22, "F");
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(255);
    doc.text("ARTICLE", M + 6, y + 14); doc.text("DIM.", col.dim, y + 14);
    doc.text("QTÉ", col.qty, y + 14, { align: "center" });
    doc.text("PRIX UNIT.", col.unit, y + 14, { align: "right" }); doc.text("TOTAL", col.tot, y + 14, { align: "right" });
    y += 22;
  };
  head();
  inv.items.forEach((it, n) => {
    doc.setFont("helvetica", "normal").setFontSize(10);
    const name = doc.splitTextToSize(clean(it.product.name), col.dim - M - 16);
    const dim = doc.splitTextToSize(clean(it.product.dim), 72);
    const h = Math.max(name.length, dim.length) * 12 + 9;
    if (y + h > H - 50) { doc.addPage(); y = M; head(); doc.setFont("helvetica", "normal").setFontSize(10); }
    if (n % 2) doc.setFillColor(246, 248, 250).rect(M, y, R - M, h, "F");
    doc.setTextColor(30);
    doc.text(name, M + 6, y + 14); doc.text(dim, col.dim, y + 14);
    doc.text(clean(String(it.qty).replace(".", ",")), col.qty, y + 14, { align: "center" });
    doc.text(money(it.product.sell * mul), col.unit, y + 14, { align: "right" });
    doc.text(money(it.qty * it.product.sell * mul), col.tot, y + 14, { align: "right" });
    y += h;
    doc.setDrawColor(229, 231, 235).setLineWidth(0.5).line(M, y, R, y);
  });

  const rows = [
    ...(disc ? [["Sous-total avant rabais", money(base)], [`Rabais de volume (${Math.round(disc * 100)} %)`, "-" + money(base * disc)]] : []),
    ["Sous-total", money(sub)], ["TPS (5 %)", money(sub * TPS)], ["TVQ (9,975 %)", money(sub * TVQ)],
  ];
  if (y + 20 + rows.length * 19 + 40 > H - 50) { doc.addPage(); y = M; }
  y += 20;
  const L = 350;
  doc.setFontSize(10);
  for (const [l, v] of rows) {
    const red = l.startsWith("Rabais");
    doc.setFont("helvetica", red ? "bold" : "normal").setTextColor(...(red ? [185, 28, 28] : [80, 80, 80]));
    doc.text(l, L, y + 6); doc.text(v, col.tot, y + 6, { align: "right" });
    doc.line(L, y + 12, R, y + 12);
    y += 19;
  }
  doc.setFillColor(...NAVY).roundedRect(L, y, R - L, 30, 4, 4, "F");
  doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(255);
  doc.text("TOTAL", L + 10, y + 20); doc.text(money(sub * (1 + TPS + TVQ)), col.tot - 4, y + 20, { align: "right" });

  const pages = doc.getNumberOfPages();
  for (let p = 1; pages > 1 && p <= pages; p++) {
    doc.setPage(p); doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(140);
    doc.text(`Page ${p} de ${pages}`, W / 2, H - 24, { align: "center" });
  }
  return doc.output("blob");
}

export const invoiceFileName = (inv) => ["Facture", safe(inv.num), safe(inv.clientName), inv.date.toLocaleDateString("en-CA")].filter(Boolean).join("_") + ".pdf";

// Retourne 'shared' | 'downloaded' | 'cancel' | 'retry' (iOS a refusé: toucher encore)
export async function saveInvoicePdf(inv) {
  if (!lib) await preloadPdf(); // déjà prêt d'habitude → aucune attente avant le partage
  const blob = buildInvoicePdf(inv);
  const name = invoiceFileName(inv);
  const file = new File([blob], name, { type: "application/pdf" });
  const touch = /iPad|iPhone|iPod|Android/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (touch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return "shared"; }
    catch (e) { return e && e.name === "AbortError" ? "cancel" : "retry"; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return "downloaded";
}

// getInvoice() → inv; onSave (optionnel) = garde aussi la facture dans l'Historique
export default function InvoicePdfButton({ getInvoice, onSave, disabled, label, style }) {
  const [msg, setMsg] = useState(null);
  useEffect(() => { preloadPdf().catch(() => {}); }, []);
  const go = async () => {
    let r;
    try {
      const inv = getInvoice();
      if (onSave) onSave();
      r = await saveInvoicePdf(inv);
    } catch (e) { r = "err"; }
    setMsg({ shared: "✅ PDF prêt", downloaded: "✅ PDF téléchargé", retry: "PDF prêt, touche encore", err: "Erreur, réessaie" }[r] || null);
    setTimeout(() => setMsg(null), 3000);
  };
  return <button onClick={go} disabled={disabled} title="Enregistrer la facture en PDF" style={{ border: "none", color: "white", background: "#7c3aed", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1, fontFamily: "inherit", fontWeight: 700, touchAction: "manipulation", ...style }}>{msg || label}</button>;
}
