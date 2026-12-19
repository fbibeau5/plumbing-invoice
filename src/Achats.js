import { EmailPdfs } from "./PdfPages";
import InvoiceItems from "./InvoiceItems";
import { EventSelect, refreshJobCosts, suggestEventsFor } from "./JobCosts";
import Taxes from "./Taxes";
import APayer from "./APayer";
import React, { useState, useEffect, useMemo, useRef } from "react";
import Traducteur from "./Traducteur";

// ── Catégories d'achats ──────────────────────────────────────────────────────
export const CATEGORIES_ACHATS = [
  "Matériaux",
  "Outils",
  "Location d'équipement",
  "Essence / véhicule",
  "Sous-traitance",
  "Autre",
];

const fmt = (n) =>
  new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD" }).format(Number(n) || 0);

const toNum = (v) => {
  if (v === null || v === undefined || v === "") return 0;
  const n = parseFloat(String(v).replace(",", ".").replace(/[^0-9.-]/g, ""));
  return isNaN(n) ? 0 : n;
};

const monthLabel = (key) => {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return "Date inconnue";
  const s = new Date(y, m - 1, 1).toLocaleDateString("fr-CA", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const newId = () => "r_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ── Photo: réduit l'image pour garder le stockage léger ──────────────────────
function compressImage(file, maxSide = 1400, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image illisible"));
    };
    img.src = url;
  });
}

// ── Lecture du reçu par Claude (via /api/parse) ──────────────────────────────
async function readReceipt(dataUrl, knownSuppliers) {
  const today = new Date().toISOString().slice(0, 10);
  const prompt = `Tu lis la photo d'un reçu ou d'une facture d'achat d'un entrepreneur plombier au Québec.
Date d'aujourd'hui: ${today}.

Retourne UNIQUEMENT un objet JSON (sans texte autour, sans backticks) avec ces champs:
{
  "readable": true/false (false si la photo n'est pas un reçu ou est illisible),
  "supplier": nom court du commerce, sans numéro de succursale ni adresse (ex: "Home Depot", "Réno-Dépôt", "Canac", "Wolseley", "Deschênes", "Petro-Canada"),
  "date": "YYYY-MM-DD" (si l'année est absente, utilise l'année courante),
  "invoiceNumber": numéro de facture/reçu ou "",
  "subtotal": sous-total avant taxes (nombre) ou null,
  "tps": TPS/GST (nombre) ou null,
  "tvq": TVQ/QST (nombre) ou null,
  "total": total payé incluant les taxes (nombre) ou null,
  "category": une de ${JSON.stringify(CATEGORIES_ACHATS)},
  "notes": très courte description de l'achat (max 80 caractères)
}
Fournisseurs déjà connus: ${JSON.stringify(knownSuppliers)}. Si c'est le même commerce, réutilise EXACTEMENT le même nom.
Les montants sont des nombres avec un point décimal. N'invente jamais un chiffre: mets null si tu ne le vois pas.`;

  const response = await fetch("/api/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-5-5",
      max_tokens: 1000,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: dataUrl.split(",")[1] } },
            { type: "text", text: prompt },
          ],
        },
      ],
    }),
  });
  const data = await response.json();
  if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));
  if (!data.content || !Array.isArray(data.content)) throw new Error("Réponse invalide");
  const raw = data.content.map((i) => i.text || "").join("");
  const clean = raw.replace(/```json|```/g, "").trim();
  return JSON.parse(clean);
}

function normalizeRead(r) {
  const subtotal = r.subtotal ?? "";
  const tps = r.tps ?? "";
  const tvq = r.tvq ?? "";
  let total = r.total ?? "";
  if (total === "" && subtotal !== "") total = +(toNum(subtotal) + toNum(tps) + toNum(tvq)).toFixed(2);
  return {
    supplier: r.supplier || "",
    date: /^\d{4}-\d{2}-\d{2}$/.test(r.date || "") ? r.date : "",
    invoiceNumber: r.invoiceNumber || "",
    subtotal: subtotal === "" ? "" : String(subtotal),
    tps: tps === "" ? "" : String(tps),
    tvq: tvq === "" ? "" : String(tvq),
    total: total === "" ? "" : String(total),
    category: CATEGORIES_ACHATS.includes(r.category) ? r.category : "Autre",
    notes: r.notes || "",
    job: "",
    eventId: "",
  };
}

const balanceWarning = (d) => {
  if (d.subtotal === "" || d.total === "") return false;
  return Math.abs(toNum(d.subtotal) + toNum(d.tps) + toNum(d.tvq) - toNum(d.total)) > 0.05;
};

// ── Styles partagés ──────────────────────────────────────────────────────────
function makeStyles(C) {
  return {
    card: { background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: 14, marginBottom: 12 },
    input: {
      width: "100%", boxSizing: "border-box", padding: "9px 10px", fontSize: 16, fontFamily: "inherit",
      background: C.inputBg, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8,
    },
    label: { fontSize: 11, color: C.textMuted, marginBottom: 3, display: "block" },
    btn: (bg, color = "white") => ({
      padding: "10px 16px", background: bg, color, border: "none", borderRadius: 8, cursor: "pointer",
      fontFamily: "inherit", fontSize: 14, fontWeight: 700, touchAction: "manipulation",
    }),
  };
}

function Fields({ C, data, onChange, events }) {
  const { input, label } = makeStyles(C);
  return (
  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
    <div style={{ gridColumn: "1 / -1" }}>
      <span style={label}>Fournisseur</span>
      <input style={input} list="achats-suppliers" value={data.supplier} onChange={(e) => onChange("supplier", e.target.value)} />
    </div>
    <div>
      <span style={label}>Date</span>
      <input style={input} type="date" value={data.date} onChange={(e) => onChange("date", e.target.value)} />
    </div>
    <div>
      <span style={label}>No facture</span>
      <input style={input} value={data.invoiceNumber} onChange={(e) => onChange("invoiceNumber", e.target.value)} />
    </div>
    <div>
      <span style={label}>Sous-total</span>
      <input style={input} inputMode="decimal" value={data.subtotal} onChange={(e) => onChange("subtotal", e.target.value)} />
    </div>
    <div>
      <span style={label}>Total</span>
      <input style={input} inputMode="decimal" value={data.total} onChange={(e) => onChange("total", e.target.value)} />
    </div>
    <div>
      <span style={label}>TPS</span>
      <input style={input} inputMode="decimal" value={data.tps} onChange={(e) => onChange("tps", e.target.value)} />
    </div>
    <div>
      <span style={label}>TVQ</span>
      <input style={input} inputMode="decimal" value={data.tvq} onChange={(e) => onChange("tvq", e.target.value)} />
    </div>
    <div style={{ gridColumn: "1 / -1" }}>
      <span style={label}>Catégorie</span>
      <select style={input} value={data.category} onChange={(e) => onChange("category", e.target.value)}>
        {CATEGORIES_ACHATS.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
    </div>
    {events && (
      <div style={{ gridColumn: "1 / -1" }}>
        <span style={label}>Chantier du calendrier (optionnel)</span>
        {!data.eventId && suggestEventsFor(events, data.date).map(({ ev, here }) => (
          <button key={ev.id} type="button" onClick={() => onChange("eventId", ev.id)}
            style={{ display: "block", width: "100%", textAlign: "left", marginBottom: 6, padding: "8px 10px", borderRadius: 8, border: `1px dashed ${C.accent || "#1565c0"}`, background: "transparent", color: C.text, fontFamily: "inherit", fontSize: 13, cursor: "pointer" }}>
            📅 Relier à « {ev.clientName || ev.title || "Rendez-vous"} »{ev.time ? ` (${ev.time})` : ""}{here ? " · pointé ce jour-là" : ""} ?
          </button>
        ))}
        <EventSelect C={C} events={events} value={data.eventId} onChange={(v) => onChange("eventId", v)} style={input} />
      </div>
    )}
    <div style={{ gridColumn: "1 / -1" }}>
      <span style={label}>Chantier / client (optionnel)</span>
      <input style={input} list="achats-jobs" value={data.job || ""} onChange={(e) => onChange("job", e.target.value)} />
    </div>
    <div style={{ gridColumn: "1 / -1" }}>
      <span style={label}>Notes</span>
      <input style={input} value={data.notes} onChange={(e) => onChange("notes", e.target.value)} />
    </div>
  </div>
);
}

function Bars({ C, entries }) {
  const max = Math.max(1, ...entries.map((e) => e[1]));
  return entries.map(([name, val]) => (
    <div key={name} style={{ marginBottom: 7 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: C.text }}>
        <span>{name}</span>
        <span style={{ fontWeight: 700 }}>{fmt(val)}</span>
      </div>
      <div style={{ height: 6, background: C.inputBg, borderRadius: 3, marginTop: 3 }}>
        <div style={{ width: `${(val / max) * 100}%`, height: "100%", background: C.accent, borderRadius: 3 }} />
      </div>
    </div>
  ));
}

// ── Composant principal ──────────────────────────────────────────────────────
export default function Achats({ C, isMobile, catalog, onUpdateCost, onCreateProduct, categories, events }) {
  const [allReceipts, setAllReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [period, setPeriod] = useState("ALL");
  const [dateFrom, setDateFrom] = useState(""); // YYYY-MM-DD, vide = pas de début
  const [dateTo, setDateTo] = useState("");
  const [catFilter, setCatFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("liste"); // liste | photos
  const [detail, setDetail] = useState(null); // reçu ouvert
  const fileRef = useRef(null);

  const [history, setHistory] = useState([]);
  useEffect(() => {
    fetch("/api/history-data").then((r) => r.json()).then((j) => Array.isArray(j) && setHistory(j)).catch(() => {});
  }, []);

  const loadReceipts = () => {
    setLoading(true);
    fetch("/api/receipts-data")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setAllReceipts(data);
        else setLoadError("Réponse inattendue du serveur");
        setLoading(false);
      })
      .catch((e) => {
        setLoadError(e.message);
        setLoading(false);
      });
  };
  useEffect(loadReceipts, []);

  // Bouton « Actualiser »: relit les courriels des fournisseurs (14 derniers jours), puis nomme les nouveaux items du catalogue
  const [mailBusy, setMailBusy] = useState(false);
  const [mailMsg, setMailMsg] = useState("");
  const refreshMail = async () => {
    if (mailBusy) return;
    setMailBusy(true); setMailMsg("Recherche dans les courriels…");
    let added = 0, err = "", pass = 0;
    try {
      for (pass = 1; pass <= 12; pass++) {
        const r = await fetch("/api/email-import?days=14");
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { err = j.error || "Erreur " + r.status; break; }
        if (j.busy) { err = "Une lecture des courriels est déjà en cours: réessaie dans une minute."; break; }
        added += j.added || 0;
        const bill = (j.errors || []).find((e) => /credit balance|billing/i.test(e));
        if (bill) { err = "Crédits Anthropic épuisés (Console Anthropic → Billing)."; break; }
        setMailMsg(`Lecture des factures… ${added} nouvelle(s)${j.leftover ? `, ${j.leftover} restante(s)` : ""}`);
        if (!(j.leftover > 0 && j.scanned > 0)) { if ((j.errors || []).length) err = "Certaines factures n'ont pas pu être lues (réessaie plus tard)."; break; }
      }
      if (!err) {
        // Noms standards des nouveaux items fournisseurs (quelques passages seulement; le cron quotidien finit le reste)
        for (let n = 0; n < 6; n++) {
          setMailMsg("Mise à jour du catalogue fournisseur…");
          const r = await fetch("/api/email-import?normalize=1&n=" + n);
          const j = await r.json().catch(() => ({}));
          if (!r.ok || j.busy || !(j.remaining > 0) || !(j.processed > 0)) break;
        }
      }
    } catch (e) { err = e.message; }
    loadReceipts();
    setMailMsg(err ? "⚠️ " + err + (added ? ` (${added} ajoutée(s) quand même)` : "") : added ? `✅ ${added} nouvelle(s) facture(s) trouvée(s) — à vérifier dans « Reçus ».` : "✅ Aucune nouvelle facture.");
    setMailBusy(false);
  };

  // Les factures reçues par courriel restent « à vérifier » tant qu'elles ne sont pas approuvées
  const receipts = useMemo(() => allReceipts.filter((r) => r.status !== "pending"), [allReceipts]);
  const [section, setSection] = useState("recus");
  const pendingEmails = useMemo(() => allReceipts.filter((r) => r.status === "pending"), [allReceipts]);
  const setReceipts = setAllReceipts;

  const knownSuppliers = useMemo(
    () => [...new Set(receipts.map((r) => r.supplier).filter(Boolean))].slice(0, 60),
    [receipts]
  );

  const isDuplicate = (d) =>
    allReceipts.some(
      (r) =>
        r.supplier.toLowerCase() === (d.supplier || "").toLowerCase() &&
        r.date === d.date &&
        Math.abs(toNum(r.total) - toNum(d.total)) < 0.01
    );

  // ── Ajout de photos ────────────────────────────────────────────────────────
  const onFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;

    const items = files.map((f) => ({ tmpId: newId(), file: f, status: "reading", photo: null, data: null, error: null }));
    setDrafts((prev) => [...prev, ...items.map(({ file, ...rest }) => rest)]);

    const patch = (tmpId, fields) =>
      setDrafts((prev) => prev.map((d) => (d.tmpId === tmpId ? { ...d, ...fields } : d)));

    const queue = [...items];
    const worker = async () => {
      while (queue.length) {
        const it = queue.shift();
        try {
          const photo = await compressImage(it.file);
          patch(it.tmpId, { photo });
          const read = await readReceipt(photo, knownSuppliers);
          if (read.readable === false) {
            patch(it.tmpId, { status: "error", error: "Ce n'est pas un reçu lisible. Reprends la photo." });
          } else {
            patch(it.tmpId, { status: "ready", data: normalizeRead(read) });
          }
        } catch (err) {
          patch(it.tmpId, { status: "error", error: err.message || "Erreur de lecture" });
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  };

  // Relit un reçu en erreur à partir de sa photo déjà compressée
  const retryDraft = async (tmpId) => {
    const d = drafts.find((x) => x.tmpId === tmpId);
    if (!d || !d.photo) return;
    setDrafts((prev) => prev.map((x) => (x.tmpId === tmpId ? { ...x, status: "reading", error: null } : x)));
    try {
      const read = await readReceipt(d.photo, knownSuppliers);
      if (read.readable === false) setDrafts((prev) => prev.map((x) => (x.tmpId === tmpId ? { ...x, status: "error", error: "Ce n'est pas un reçu lisible. Reprends la photo." } : x)));
      else setDrafts((prev) => prev.map((x) => (x.tmpId === tmpId ? { ...x, status: "ready", data: normalizeRead(read) } : x)));
    } catch (err) {
      setDrafts((prev) => prev.map((x) => (x.tmpId === tmpId ? { ...x, status: "error", error: err.message || "Erreur de lecture" } : x)));
    }
  };

  const editDraft = (tmpId, field, value) =>
    setDrafts((prev) => prev.map((d) => (d.tmpId === tmpId ? { ...d, data: { ...d.data, [field]: value } } : d)));

  const removeDraft = (tmpId) => setDrafts((prev) => prev.filter((d) => d.tmpId !== tmpId));

  const saveDraft = async (d) => {
    const id = newId();
    const receipt = {
      id,
      supplier: (d.data.supplier || "").trim() || "Fournisseur inconnu",
      date: d.data.date || new Date().toISOString().slice(0, 10),
      invoiceNumber: d.data.invoiceNumber || "",
      subtotal: toNum(d.data.subtotal),
      tps: toNum(d.data.tps),
      tvq: toNum(d.data.tvq),
      total: toNum(d.data.total),
      category: d.data.category,
      notes: d.data.notes || "",
      job: (d.data.job || "").trim(),
      eventId: d.data.eventId || "",
      createdAt: new Date().toISOString(),
    };
    const res = await fetch("/api/receipts-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", receipt, photo: d.photo }),
    });
    const out = await res.json();
    if (!res.ok || out.error) throw new Error(out.error || "Erreur de sauvegarde");
    setReceipts((prev) => [receipt, ...prev]);
    removeDraft(d.tmpId);
  };

  const saveOne = async (d) => {
    setSaving(true);
    try {
      await saveDraft(d);
    } catch (e) {
      setDrafts((prev) => prev.map((x) => (x.tmpId === d.tmpId ? { ...x, error: e.message } : x)));
    }
    setSaving(false);
  };

  const saveAll = async () => {
    setSaving(true);
    for (const d of drafts.filter((x) => x.status === "ready")) {
      try {
        await saveDraft(d); // un à la fois pour ne pas écraser l'index
      } catch (e) {
        setDrafts((prev) => prev.map((x) => (x.tmpId === d.tmpId ? { ...x, error: e.message } : x)));
      }
    }
    setSaving(false);
  };

  // ── Modifier / supprimer un reçu existant ──────────────────────────────────
  const updateReceipt = async (id, fields) => {
    await fetch("/api/receipts-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update", id, fields }),
    });
    refreshJobCosts();
    setReceipts((prev) => prev.map((r) => (r.id === id ? { ...r, ...fields } : r)));
    setDetail(null);
  };

  const approveAll = async () => {
    const n = pendingEmails.length;
    const total = pendingEmails.reduce((s, r) => s + (r.total || 0), 0);
    if (!window.confirm(`Approuver les ${n} factures reçues par courriel (total ${fmt(total)}) sans les vérifier une à une?`)) return;
    try {
      const r = await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approveAll" }) });
      if (!r.ok) throw new Error();
      setReceipts((prev) => prev.map((x) => (x.status === "pending" ? { ...x, status: "ok" } : x)));
    } catch (e) { window.alert("L'approbation a échoué. Réessaie."); }
  };

  const setPaid = async (id, paid) => {
    const fields = { paid, paidDate: paid ? new Date().toISOString().slice(0, 10) : "", paidBy: "" };
    setReceipts((prev) => prev.map((r) => (r.id === id ? { ...r, ...fields } : r)));
    try {
      await fetch("/api/receipts-data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", id, fields }) });
    } catch (e) { /* réessaie en rouvrant */ }
  };

  const deleteReceipt = async (id) => {
    await fetch("/api/receipts-data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", id }),
    });
    setReceipts((prev) => prev.filter((r) => r.id !== id));
    setDetail(null);
  };

  // ── Filtres & totaux ───────────────────────────────────────────────────────
  const months = useMemo(
    () => [...new Set(receipts.map((r) => (r.date || "").slice(0, 7)).filter(Boolean))].sort().reverse(),
    [receipts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return receipts
      .filter((r) => (!dateFrom || (r.date || "") >= dateFrom) && (!dateTo || (r.date || "") <= dateTo))
      .filter((r) => catFilter === "ALL" || r.category === catFilter)
      .filter(
        (r) =>
          !q ||
          r.supplier.toLowerCase().includes(q) ||
          (r.notes || "").toLowerCase().includes(q) ||
          (r.invoiceNumber || "").toLowerCase().includes(q)
      )
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  }, [receipts, dateFrom, dateTo, catFilter, search]);

  const totals = useMemo(() => {
    const t = { total: 0, tps: 0, tvq: 0, byCat: {}, bySupplier: {} };
    filtered.forEach((r) => {
      t.total += r.total || 0;
      t.tps += r.tps || 0;
      t.tvq += r.tvq || 0;
      t.byCat[r.category] = (t.byCat[r.category] || 0) + (r.total || 0);
      t.bySupplier[r.supplier] = (t.bySupplier[r.supplier] || 0) + (r.total || 0);
    });
    return t;
  }, [filtered]);

  const grouped = useMemo(() => {
    const g = {};
    filtered.forEach((r) => {
      const k = (r.date || "").slice(0, 7) || "inconnu";
      (g[k] = g[k] || []).push(r);
    });
    return Object.entries(g).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  // Matériaux facturés (historique) vs achetés (reçus approuvés), par chantier/client
  const jobProfit = useMemo(() => {
    const norm = (x) => String(x || "").trim().toLowerCase();
    const jobs = {};
    receipts.forEach((r) => {
      if (!r.job) return;
      const k = norm(r.job);
      const cost = r.subtotal || Math.max(0, (r.total || 0) - (r.tps || 0) - (r.tvq || 0));
      jobs[k] = jobs[k] || { name: r.job, cost: 0, invoiced: 0, matched: false };
      jobs[k].cost += cost;
    });
    history.forEach((h) => {
      const j = jobs[norm(h.clientName)];
      if (j) { j.invoiced += h.subtotal || 0; j.matched = true; }
    });
    return Object.values(jobs).sort((a, b) => b.cost - a.cost);
  }, [receipts, history]);

  const exportCsv = () => {
    const money = (n) => String(Number(n || 0).toFixed(2)).replace(".", ",");
    const esc = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const rows = [["Date", "Fournisseur", "No facture", "Catégorie", "Sous-total", "TPS", "TVQ", "Total", "Chantier", "Notes"]];
    filtered.forEach((r) =>
      rows.push([r.date, r.supplier, r.invoiceNumber, r.category, money(r.subtotal), money(r.tps), money(r.tvq), money(r.total), r.job || "", r.notes])
    );
    const csv = "﻿" + rows.map((row) => row.map(esc).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `achats_${dateFrom || "debut"}_${dateTo || "fin"}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const { card, input, btn } = makeStyles(C);

  const readyCount = drafts.filter((d) => d.status === "ready").length;
  const topSuppliers = Object.entries(totals.bySupplier).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const catEntries = Object.entries(totals.byCat).sort((a, b) => b[1] - a[1]);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", paddingBottom: isMobile ? 90 : 24 }}>
      <datalist id="achats-jobs">
        {[...new Set(history.map((h) => h.clientName).filter(Boolean))].map((n) => <option key={n} value={n} />)}
      </datalist>
      <datalist id="achats-suppliers">
        {knownSuppliers.map((s) => <option key={s} value={s} />)}
      </datalist>

      <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
        {[["recus", "🧾 Reçus"], ["taxes", "🧮 Taxes"], ["payer", "💳 À payer"], ["trad", "🔤 Termes"]].map(([id, label]) => (
          <button key={id} onClick={() => setSection(id)} style={{ flex: 1, padding: "10px 8px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", border: `1px solid ${section === id ? C.accent : C.border}`, background: section === id ? C.accent : "transparent", color: section === id ? "#fff" : C.text }}>{label}</button>
        ))}
      </div>
      {section === "trad" && <Traducteur C={C} />}
      {section === "taxes" && <Taxes C={C} receipts={receipts} history={history} />}
      {section === "payer" && <APayer C={C} receipts={receipts} onOpen={(r) => setDetail(r)} onSetPaid={setPaid} onReload={loadReceipts} />}
      <div style={{ display: section === "recus" ? "block" : "none" }}>
      {/* En-tête + bouton d'ajout */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>🧾 Achats ({receipts.length})</div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={refreshMail} disabled={mailBusy} style={{ ...btn(C.inputBg, C.text), border: `1px solid ${C.border}`, opacity: mailBusy ? 0.6 : 1 }}>
            {mailBusy ? "⏳ Recherche…" : "📧 Actualiser (courriel)"}
          </button>
          <button onClick={exportCsv} disabled={!filtered.length} style={{ ...btn(C.inputBg, C.text), border: `1px solid ${C.border}`, opacity: filtered.length ? 1 : 0.5 }}>
            ⬇️ CSV
          </button>
          <button onClick={() => fileRef.current && fileRef.current.click()} style={btn(C.accent)}>
            📷 Ajouter des reçus
          </button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple onChange={onFiles} style={{ display: "none" }} />
      </div>
      {mailMsg && <div style={{ fontSize: 13, color: mailMsg.startsWith("⚠️") ? "#c0392b" : C.textMuted, marginBottom: 12 }}>{mailMsg}</div>}

      {/* Reçus en cours de lecture / à vérifier */}
      {drafts.length > 0 && (
        <div style={{ ...card, borderColor: C.accent }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>À vérifier ({drafts.length})</div>
            {readyCount > 1 && (
              <button disabled={saving} onClick={saveAll} style={{ ...btn("#16a34a"), opacity: saving ? 0.6 : 1 }}>
                ✅ Tout sauvegarder ({readyCount})
              </button>
            )}
          </div>
          {drafts.map((d) => (
            <div key={d.tmpId} style={{ borderTop: `1px solid ${C.border}`, paddingTop: 12, marginTop: 12 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                {d.photo && <img src={d.photo} alt="" style={{ width: 64, height: 84, objectFit: "cover", borderRadius: 6, border: `1px solid ${C.border}` }} />}
                <div style={{ flex: 1, minWidth: 0 }}>
                  {d.status === "reading" && <div style={{ color: C.textMuted, fontSize: 13 }}>⏳ Claude lit le reçu…</div>}
                  {d.status === "error" && (
                    <div>
                      <div style={{ color: "#dc2626", fontSize: 13, marginBottom: 8 }}>⚠️ {d.error}</div>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {d.photo && <button onClick={() => retryDraft(d.tmpId)} style={btn(C.accent)}>🔄 Réessayer</button>}
                        <button onClick={() => removeDraft(d.tmpId)} style={btn("#dc2626")}>Retirer</button>
                      </div>
                    </div>
                  )}
                  {d.status === "ready" && (
                    <div>
                      <Fields C={C} data={d.data} events={events} onChange={(f, v) => editDraft(d.tmpId, f, v)} />
                      {isDuplicate(d.data) && (
                        <div style={{ color: "#d97706", fontSize: 12, marginTop: 8 }}>⚠️ Un reçu identique (même fournisseur, date et total) existe déjà.</div>
                      )}
                      {balanceWarning(d.data) && (
                        <div style={{ color: "#d97706", fontSize: 12, marginTop: 8 }}>⚠️ Sous-total + taxes ne donne pas le total. Vérifie les montants.</div>
                      )}
                      {d.error && <div style={{ color: "#dc2626", fontSize: 12, marginTop: 8 }}>{d.error}</div>}
                      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                        <button disabled={saving} onClick={() => saveOne(d)} style={{ ...btn("#16a34a"), flex: 1, opacity: saving ? 0.6 : 1 }}>Sauvegarder</button>
                        <button onClick={() => removeDraft(d.tmpId)} style={{ ...btn(C.inputBg, C.textMuted), border: `1px solid ${C.border}` }}>Annuler</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {pendingEmails.length > 0 && (
        <div style={{ ...card, borderColor: "#2563eb" }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 4 }}>
            📧 Factures reçues par courriel à vérifier ({pendingEmails.length})
          </div>
          <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 10 }}>
            Elles ne comptent dans les totaux qu'après approbation.
          </div>
          <button onClick={approveAll} style={{ ...btn("#16a34a"), width: "100%", marginBottom: 6 }}>✅ Tout approuver ({pendingEmails.length})</button>
          {pendingEmails.map((r) => (
            <div key={r.id} onClick={() => setDetail(r)} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 0", borderTop: `1px solid ${C.border}`, cursor: "pointer" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{r.supplier}</div>
                <div style={{ fontSize: 12, color: C.textMuted }}>{r.date} · {r.category}{r.invoiceNumber ? " · #" + r.invoiceNumber : ""}</div>
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: C.text, whiteSpace: "nowrap" }}>{fmt(r.total)}</div>
            </div>
          ))}
        </div>
      )}

      {loading && <div style={{ color: C.textMuted, fontSize: 13 }}>Chargement…</div>}
      {loadError && <div style={{ color: "#dc2626", fontSize: 13 }}>⚠️ {loadError}</div>}

      {!loading && allReceipts.length === 0 && drafts.length === 0 && (
        <div style={{ ...card, textAlign: "center", color: C.textMuted, fontSize: 14, padding: 28 }}>
          Aucun reçu pour l'instant.<br />Appuie sur « Ajouter des reçus » et prends tes photos.
        </div>
      )}

      {receipts.length > 0 && (
        <>
          {/* Filtres */}
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "1fr 1fr 2fr", gap: 8, marginBottom: 12 }}>
            <select style={input} value={period} onChange={(e) => {
              const m = e.target.value; setPeriod(m);
              if (m === "ALL") { setDateFrom(""); setDateTo(""); return; }
              const [y, mo] = m.split("-").map(Number);
              setDateFrom(`${m}-01`); setDateTo(`${m}-${String(new Date(y, mo, 0).getDate()).padStart(2, "0")}`);
            }}>
              <option value="ALL">Mois: tous</option>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
            <select style={input} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="ALL">Toutes catégories</option>
              {CATEGORIES_ACHATS.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input style={{ ...input, gridColumn: isMobile ? "1 / -1" : "auto" }} placeholder="🔍 Fournisseur, note, no facture…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          {/* Période personnalisée: date de début → date de fin, ou raccourcis */}
          {(() => {
            const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            const now = new Date();
            const fyY = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1; // année fiscale: 1er oct → 30 sept
            const presets = [
              ["Tout", "", ""],
              [`Année fiscale ${fyY}-${String(fyY + 1).slice(2)}`, `${fyY}-10-01`, `${fyY + 1}-09-30`],
              [`Année fiscale ${fyY - 1}-${String(fyY).slice(2)}`, `${fyY - 1}-10-01`, `${fyY}-09-30`],
              ["Ce mois", iso(new Date(now.getFullYear(), now.getMonth(), 1)), iso(new Date(now.getFullYear(), now.getMonth() + 1, 0))],
              ["Mois dernier", iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), iso(new Date(now.getFullYear(), now.getMonth(), 0))],
              ["Cette année", `${now.getFullYear()}-01-01`, `${now.getFullYear()}-12-31`],
            ];
            const setRange = (f, to) => { setDateFrom(f); setDateTo(to); setPeriod("ALL"); };
            return (
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 6 }}>
                  {presets.map(([label, f, to]) => {
                    const on = dateFrom === f && dateTo === to;
                    return <button key={label} onClick={() => setRange(f, to)} style={{ ...btn(on ? C.accent : C.inputBg, on ? "#fff" : C.text), border: `1px solid ${C.border}`, padding: "5px 10px", fontSize: 12, whiteSpace: "nowrap", flexShrink: 0 }}>{label}</button>;
                  })}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <label style={{ fontSize: 11, color: C.textMuted }}>Du
                    <input type="date" style={{ ...input, marginTop: 2 }} value={dateFrom} max={dateTo || undefined} onChange={(e) => { setDateFrom(e.target.value); setPeriod("ALL"); }} />
                  </label>
                  <label style={{ fontSize: 11, color: C.textMuted }}>Au
                    <input type="date" style={{ ...input, marginTop: 2 }} value={dateTo} min={dateFrom || undefined} onChange={(e) => { setDateTo(e.target.value); setPeriod("ALL"); }} />
                  </label>
                </div>
              </div>
            );
          })()}

          {/* Totaux */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, marginBottom: 12 }}>
            <div style={{ ...card, marginBottom: 0, gridColumn: "1 / -1" }}>
              <div style={{ fontSize: 11, color: C.textMuted }}>Total dépensé ({filtered.length} reçus)</div>
              <div style={{ fontSize: 26, fontWeight: 800, color: C.accent }}>{fmt(totals.total)}</div>
            </div>
            <div style={{ ...card, marginBottom: 0 }}>
              <div style={{ fontSize: 11, color: C.textMuted }}>TPS payée</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: C.text }}>{fmt(totals.tps)}</div>
            </div>
            <div style={{ ...card, marginBottom: 0 }}>
              <div style={{ fontSize: 11, color: C.textMuted }}>TVQ payée</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: C.text }}>{fmt(totals.tvq)}</div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
            <div style={card}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 10 }}>Par catégorie</div>
              <Bars C={C} entries={catEntries} />
            </div>
            <div style={card}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 10 }}>Par fournisseur</div>
              <Bars C={C} entries={topSuppliers} />
            </div>
          </div>

          {jobProfit.length > 0 && (
            <div style={{ ...card, marginTop: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 2 }}>Matériaux par chantier</div>
              <div style={{ fontSize: 11, color: C.textMuted, marginBottom: 10 }}>Facturé (avant taxes, historique) vs acheté (avant taxes). Sans la main-d'œuvre.</div>
              {jobProfit.map((j) => {
                const margin = j.invoiced - j.cost;
                return (
                  <div key={j.name} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "8px 0", borderTop: `1px solid ${C.border}`, fontSize: 12, color: C.text }}>
                    <div style={{ fontWeight: 600, minWidth: 0 }}>{j.name}</div>
                    <div style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <div>Acheté {fmt(j.cost)}</div>
                      {j.matched ? (
                        <div style={{ color: margin >= 0 ? "#16a34a" : "#dc2626", fontWeight: 700 }}>Facturé {fmt(j.invoiced)} · marge {fmt(margin)}</div>
                      ) : (
                        <div style={{ color: C.textMuted }}>Aucune facture au même nom</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
            {[["liste", "☰ Liste"], ["photos", "🖼️ Banque de photos"]].map(([id, label]) => (
              <button key={id} onClick={() => setViewMode(id)} style={{ ...btn(viewMode === id ? C.accent : C.inputBg, viewMode === id ? "#fff" : C.text), border: `1px solid ${C.border}`, flex: 1, padding: "8px 6px", fontSize: 13 }}>{label}</button>
            ))}
          </div>

          {/* Banque de photos: reçus photographiés, par mois, du plus récent au plus ancien */}
          {viewMode === "photos" && (() => {
            const groups = grouped.map(([key, list]) => [key, list.filter((r) => r.source !== "email")]).filter(([, l]) => l.length);
            if (!groups.length) return <div style={{ color: C.textMuted, fontSize: 13, padding: 12, textAlign: "center" }}>Aucune photo de reçu pour ces filtres.</div>;
            return groups.map(([key, list]) => (
              <div key={key} style={{ marginTop: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700, color: C.text, margin: "10px 2px 6px" }}>
                  <span>{key === "inconnu" ? "Date inconnue" : monthLabel(key)} · {list.length} photo{list.length > 1 ? "s" : ""}</span>
                  <span style={{ color: C.accent }}>{fmt(list.reduce((s, r) => s + (r.total || 0), 0))}</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(3, 1fr)" : "repeat(6, 1fr)", gap: 6 }}>
                  {list.map((r) => (
                    <div key={r.id} onClick={() => setDetail(r)} style={{ position: "relative", cursor: "pointer", borderRadius: 8, overflow: "hidden", border: `1px solid ${C.border}`, aspectRatio: "3 / 4", background: C.inputBg }}>
                      <img src={"/api/receipts-data?photo=" + encodeURIComponent(r.id) + "&raw=1"} alt={r.supplier || "Reçu"} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "10px 4px 3px", background: "linear-gradient(transparent, rgba(0,0,0,0.75))", color: "#fff", fontSize: 10, lineHeight: 1.25 }}>
                        <div style={{ fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.supplier}</div>
                        <div>{(r.date || "").slice(5)} · {fmt(r.total)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ));
          })()}

          {/* Liste par mois */}
          {viewMode === "liste" && grouped.map(([key, list]) => (
            <div key={key} style={{ marginTop: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700, color: C.text, margin: "10px 2px 6px" }}>
                <span>{key === "inconnu" ? "Date inconnue" : monthLabel(key)}</span>
                <span style={{ color: C.accent }}>{fmt(list.reduce((s, r) => s + (r.total || 0), 0))}</span>
              </div>
              {list.map((r) => (
                <div key={r.id} onClick={() => setDetail(r)} style={{ ...card, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, cursor: "pointer", padding: 12, marginBottom: 6 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: C.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.supplier}</div>
                    <div style={{ fontSize: 12, color: C.textMuted }}>{r.date} · {r.category}</div>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: C.text, whiteSpace: "nowrap" }}>{fmt(r.total)}</div>
                </div>
              ))}
            </div>
          ))}
        </>
      )}

      {detail && (
        <ReceiptDetail
          receipt={detail}
          C={C}
          events={events}
          catalog={catalog}
          onClose={() => setDetail(null)}
          onSave={updateReceipt}
          onDelete={deleteReceipt}
        />
      )}
      </div>
    </div>
  );
}

// ── Détail d'un reçu: photo + modification + suppression ─────────────────────
function ReceiptDetail({ receipt, C, events, catalog, onClose, onSave, onDelete }) {
  const { btn } = makeStyles(C);
  const [photo, setPhoto] = useState(null);
  const [photoState, setPhotoState] = useState("loading");
  const [bigPdf, setBigPdf] = useState(false);
  const [data, setData] = useState({
    supplier: receipt.supplier || "",
    date: receipt.date || "",
    invoiceNumber: receipt.invoiceNumber || "",
    subtotal: String(receipt.subtotal ?? ""),
    tps: String(receipt.tps ?? ""),
    tvq: String(receipt.tvq ?? ""),
    total: String(receipt.total ?? ""),
    category: receipt.category || "Autre",
    notes: receipt.notes || "",
    job: receipt.job || "",
    eventId: receipt.eventId || "",
  });

  const isPending = receipt.status === "pending";

  useEffect(() => {
    if (receipt.source === "email") { setPhotoState("none"); return; }
    let alive = true;
    fetch("/api/receipts-data?photo=" + encodeURIComponent(receipt.id))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => alive && (setPhoto(j.photo), setPhotoState("ok")))
      .catch(() => alive && setPhotoState("none"));
    return () => { alive = false; };
  }, [receipt.id, receipt.source]);

  const save = (approve) =>
    onSave(receipt.id, {
      ...(approve ? { status: "ok" } : {}),
      supplier: data.supplier.trim() || "Fournisseur inconnu",
      date: data.date,
      invoiceNumber: data.invoiceNumber,
      subtotal: toNum(data.subtotal),
      tps: toNum(data.tps),
      tvq: toNum(data.tvq),
      total: toNum(data.total),
      category: data.category,
      notes: data.notes,
      job: (data.job || "").trim(),
      eventId: data.eventId || "",
    });

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, overflowY: "auto", padding: 12, paddingTop: "calc(env(safe-area-inset-top, 0px) + 56px)", paddingBottom: 100, WebkitOverflowScrolling: "touch" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 250, background: C.card, borderTop: `1px solid ${C.border}`, padding: "10px 12px", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)", display: "flex", gap: 10 }}>
        <button onClick={onClose} style={{ flex: 1, background: "#475569", border: "none", borderRadius: 10, color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", padding: "14px 10px" }}>← Retour</button>
      </div>
      {bigPdf && (
        <div onClick={(e) => e.stopPropagation()} style={{ position: "fixed", inset: 0, zIndex: 300, background: C.card, display: "flex", flexDirection: "column" }}>
          <div style={{ flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: 8, background: "#f1f5f9" }}><EmailPdfs C={C} receiptId={receipt.id} /></div>
          <div style={{ padding: "10px 12px", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)", borderTop: `1px solid ${C.border}` }}>
            <button onClick={() => setBigPdf(false)} style={{ width: "100%", background: "#475569", border: "none", borderRadius: 10, color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", padding: "14px 10px" }}>← Retour</button>
          </div>
        </div>
      )}
      <div onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, margin: "0 auto", background: C.card, borderRadius: 12, padding: 16, border: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, padding: "6px 0" }}>
          <button onClick={onClose} style={{ background: "none", border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 14, fontWeight: 600, cursor: "pointer", padding: "8px 14px" }}>← Retour</button>
          <div style={{ fontSize: 15, fontWeight: 700, color: C.text }}>Reçu</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: C.textMuted, fontSize: 24, cursor: "pointer", padding: "0 6px" }}>✕</button>
        </div>
        {photoState === "loading" && <div style={{ color: C.textMuted, fontSize: 13, marginBottom: 12 }}>Chargement de la photo…</div>}
        {photoState === "ok" && <img src={photo} alt="Reçu" style={{ width: "100%", borderRadius: 8, border: `1px solid ${C.border}`, marginBottom: 14 }} />}
        {receipt.source === "email" && (
          <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 12 }}>
            📧 {receipt.gmailFrom}<br />{receipt.gmailSubject}<br />
            <div style={{ maxHeight: 420, overflowY: "auto", margin: "8px 0", border: `1px solid ${C.border}`, borderRadius: 8, padding: 6, background: "#f1f5f9" }}><EmailPdfs C={C} receiptId={receipt.id} /></div>
            <button onClick={() => setBigPdf(true)} style={{ background: "none", border: "none", padding: 0, color: C.accent, marginRight: 14, fontSize: 12, cursor: "pointer", textDecoration: "underline" }}>Ouvrir le PDF en grand</button>
            <a href={"https://mail.google.com/mail/#all/" + receipt.gmailMessageId} target="_blank" rel="noreferrer" style={{ color: C.accent }}>Ouvrir le courriel dans Gmail</a>
          </div>
        )}
        {receipt.source === "email" && <InvoiceItems C={C} receipt={receipt} catalog={catalog} />}
        {photoState === "none" && receipt.source !== "email" && <div style={{ color: C.textMuted, fontSize: 13, marginBottom: 12 }}>Aucune photo disponible.</div>}
        <Fields C={C} data={data} events={events} onChange={(f, v) => setData((p) => ({ ...p, [f]: v }))} />
        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button onClick={() => save(isPending)} style={{ ...btn("#16a34a"), flex: 1 }}>{isPending ? "✅ Approuver" : "Enregistrer"}</button>
          <button
            onClick={() => window.confirm(isPending ? "Rejeter cette facture?" : "Supprimer ce reçu et sa photo?") && onDelete(receipt.id)}
            style={btn("#dc2626")}
          >
            🗑️
          </button>
          <button onClick={onClose} style={{ ...btn("#475569") }}>Fermer</button>
        </div>
      </div>
    </div>
  );
}
