// Image (PNG) de la liste de matériel d'un rendez-vous, pour la joindre à la facture dans Sage.
// Sur iPhone: menu de partage → « Enregistrer dans Fichiers » (le dossier choisi est proposé la fois suivante).
const money = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " $";

function wrap(ctx, text, maxW) {
  const words = String(text || "").split(/\s+/);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

// Lignes à afficher: toutes les listes reliées au rendez-vous, mêmes produits additionnés
export function listLines(ev, history) {
  const map = new Map();
  for (const h of (history || []).filter((x) => x.eventId === ev.id)) {
    const bonus = Number(h.margeBonus) || 0;
    for (const it of h.items || []) {
      const p = it.product || {};
      const qty = parseFloat(it.qty) || 0;
      if (!qty) continue;
      const unit = (Number(p.sell) || 0) * (1 + bonus);
      const key = String(p.code || p.name) + "|" + unit.toFixed(4);
      const prev = map.get(key);
      if (prev) prev.qty += qty;
      else map.set(key, { code: p.code, name: p.name || it.note || "Item", dim: p.dim || "", qty, unit });
    }
  }
  return [...map.values()];
}

// costIndex (optionnel) = useSupplierIndex: ajoute la colonne « Coûtant » = dernier prix réellement payé + nom du fournisseur
export function drawListImage(ev, history, costIndex) {
  const lines = listLines(ev, history);
  const withCost = !!costIndex;
  const W = withCost ? 1280 : 1080, PAD = 56, S = 2; // image nette (×2)
  const meas = document.createElement("canvas").getContext("2d");
  const font = (px, w = 400) => `${w} ${px}px -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  const nameW = W - PAD * 2 - 130 - (withCost ? 480 : 300);
  meas.font = font(28);
  const rows = lines.map((l) => {
    const ref = withCost && l.code != null ? (costIndex[String(l.code)] || [])[0] : null; // achat le plus récent
    return { ...l, ref, wrapped: wrap(meas, l.name + (l.dim ? " (" + l.dim + ")" : ""), nameW) };
  });
  const supH = withCost ? 30 : 0;
  const headH = 260 + (ev.address ? 40 : 0);
  const bodyH = rows.reduce((s, r) => s + 24 + r.wrapped.length * 36 + supH, 0);
  const H = headH + 60 + bodyH + 140 + (withCost ? 50 : 0);
  const c = document.createElement("canvas");
  c.width = W * S; c.height = H * S;
  const ctx = c.getContext("2d");
  ctx.scale(S, S);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#e85d26"; ctx.fillRect(0, 0, W, 12);
  ctx.fillStyle = "#111"; ctx.font = font(40, 800); ctx.fillText("Plomberie Révolution", PAD, 80);
  ctx.fillStyle = "#555"; ctx.font = font(28, 600); ctx.fillText(withCost ? "Liste de matériel — avec coûtants fournisseurs" : "Liste de matériel", PAD, 122);
  ctx.fillStyle = "#111"; ctx.font = font(30, 700);
  let y = 182;
  ctx.fillText(wrap(ctx, ev.title || ev.clientName || "", W - PAD * 2)[0], PAD, y);
  ctx.font = font(26); ctx.fillStyle = "#444";
  y += 42; ctx.fillText((ev.clientName && ev.clientName !== ev.title ? ev.clientName + " · " : "") + (ev.date || ""), PAD, y);
  if (ev.address) { y += 40; ctx.fillText(wrap(ctx, ev.address, W - PAD * 2)[0], PAD, y); }
  y = headH;
  ctx.fillStyle = "#f3f4f6"; ctx.fillRect(PAD - 12, y, W - PAD * 2 + 24, 48);
  ctx.fillStyle = "#333"; ctx.font = font(24, 700);
  ctx.fillText("Qté", PAD, y + 33); ctx.fillText("Description", PAD + 130, y + 33);
  ctx.textAlign = "right"; if (withCost) ctx.fillText("Coûtant", W - PAD - 340, y + 33); ctx.fillText("Prix", W - PAD - 170, y + 33); ctx.fillText("Total", W - PAD, y + 33); ctx.textAlign = "left";
  y += 60;
  let sub = 0;
  for (const r of rows) {
    const tot = r.qty * r.unit; sub += tot;
    ctx.fillStyle = "#111"; ctx.font = font(28);
    const top = y + 30;
    ctx.fillText(String(Math.round(r.qty * 100) / 100).replace(".", ","), PAD, top);
    r.wrapped.forEach((t, i) => ctx.fillText(t, PAD + 130, top + i * 36));
    if (withCost) {
      ctx.font = font(22); ctx.fillStyle = "#6b7280";
      const date = r.ref && r.ref.it.dt ? " le " + String(r.ref.it.dt).slice(0, 10) : "";
      ctx.fillText(r.ref ? `Payé chez ${r.ref.name}${date}` : "Aucun achat fournisseur relié", PAD + 130, top + r.wrapped.length * 36 - 4);
      ctx.font = font(28); ctx.textAlign = "right"; ctx.fillStyle = "#b45309";
      ctx.fillText(r.ref ? money(r.ref.it.p) : "—", W - PAD - 340, top);
      ctx.textAlign = "left";
    }
    ctx.textAlign = "right"; ctx.fillStyle = "#555"; ctx.fillText(money(r.unit), W - PAD - 170, top);
    ctx.fillStyle = "#111"; ctx.fillText(money(tot), W - PAD, top); ctx.textAlign = "left";
    y += 24 + r.wrapped.length * 36 + supH;
    ctx.strokeStyle = "#e5e7eb"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(PAD, y - 6); ctx.lineTo(W - PAD, y - 6); ctx.stroke();
  }
  y += 50;
  ctx.textAlign = "right"; ctx.fillStyle = "#111"; ctx.font = font(32, 800);
  ctx.fillText("Sous-total avant taxes : " + money(sub), W - PAD, y);
  ctx.textAlign = "left";
  if (withCost) { ctx.font = font(22); ctx.fillStyle = "#6b7280"; ctx.fillText("Coûtant = dernier prix réellement payé au fournisseur, à l'unité, avant taxes.", PAD, y + 50); }
  return { canvas: c, count: rows.length, subtotal: sub };
}

const safe = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 _-]+/g, "").trim().replace(/\s+/g, "_").slice(0, 40);

// Crée l'image et ouvre le partage (iPhone) ou la télécharge (ordinateur). Retourne 'shared' | 'downloaded' | 'cancel' | 'empty'.
export async function shareListImage(ev, history, costIndex) {
  const { canvas, count } = drawListImage(ev, history, costIndex);
  if (!count) return "empty";
  // Conversion synchrone (pas d'attente): iOS n'ouvre le partage que s'il suit directement le toucher
  const bin = atob(canvas.toDataURL("image/png").split(",")[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: "image/png" });
  const name = (costIndex ? "Materiel_coutants_" : "Materiel_") + (safe(ev.clientName || ev.title) || "liste") + "_" + (ev.date || "") + ".png";
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return "shared"; }
    catch (e) { if (e && e.name === "AbortError") return "cancel"; }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return "downloaded";
}
