// Calculs de la page Finances (purs, sans accès réseau). Entrées: ventes, banque, visa déjà catégorisées par le serveur.
export const TH = {
  achatsMatMax: 0.85, // alerte si les achats de matériel dépassent 85 % du matériel vendu (6 mois glissants)
  soldeMin: 10000, // alerte si le solde du compte chèques passe sous ce montant
  margeUtilMax: 35000, // alerte si la marge de crédit utilisée dépasse ce montant
  rythmeMin: 0.7, // alerte si le mois en cours va à moins de 70 % de la moyenne des 6 mois précédents
};
const TAX = 1.14975;
const TAXRATE = 0.14975 / 1.14975;
const HT = new Set(['fournisseur', 'comptoir', 'materiel', 'essence', 'vehicule', 'abonnements']); // catégories avec taxes (on les ramène avant taxes)
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const monthName = (key) => MOIS[parseInt(key.slice(5, 7), 10) - 1] + ' ' + key.slice(0, 4);
const COURT = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'aoû', 'sep', 'oct', 'nov', 'déc']; // juin ≠ juillet
export const shortMonth = (key) => COURT[parseInt(key.slice(5, 7), 10) - 1];
export const addMonths = (key, n) => { const d = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const money = (n) => (Number(n) || 0).toLocaleString('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
export const money2 = (n) => (Number(n) || 0).toLocaleString('fr-CA', { style: 'currency', currency: 'CAD' });

const blank = (key) => ({
  key, ventes: 0, mo: 0, mat: 0, hrs: 0, hq: 0, nFact: 0, tpsC: 0,
  encaisse: 0, achatsMat: 0, // achatsMat = fournisseurs + comptoir + cartes (matériel), avant taxes
  paie: 0, retenues: 0, ccq: 0, assurance: 0, loyer: 0, vehicule: 0, autres: 0,
  depenses: 0, resultat: 0,
  taxesRemises: 0, pret: 0, visaPaye: 0, margeAvances: 0,
  hasBank: false, hasVisa: false,
});

export function buildMonths({ sales = [], bank = [], visa = [] }) {
  const M = {};
  const get = (key) => (M[key] = M[key] || blank(key));
  for (const s of sales) {
    const m = get(s.d.slice(0, 7));
    m.ventes += s.s; m.mo += s.mo; m.mat += s.ma; m.hrs += s.h; m.hq += s.hq || 0; m.nFact += 1; m.tpsC += s.tp + s.tq;
  }
  for (const t of bank) {
    const m = get(t.d.slice(0, 7));
    m.hasBank = true;
    const out = -t.a;
    switch (t.c) {
      case 'client': m.encaisse += t.a; break;
      case 'fournisseur': case 'comptoir': m.achatsMat += out / TAX; break;
      case 'paie': m.paie += out; break;
      case 'retenues': m.retenues += out; break;
      case 'ccq': m.ccq += out; break;
      case 'assurance': m.assurance += out; break;
      case 'loyer': m.loyer += out; break;
      case 'vehicule': m.vehicule += out / TAX; break;
      case 'autre': m.autres += out; break;
      case 'taxes': m.taxesRemises += out; break;
      case 'pret': m.pret += out; break;
      case 'visa': m.visaPaye += out; break;
      case 'marge': m.margeAvances += t.a; break;
      default: break; // remb_taxes
    }
  }
  for (const t of visa) {
    const m = get(t.d.slice(0, 7));
    m.hasVisa = true;
    const v = HT.has(t.c) ? t.a / TAX : t.a;
    if (t.c === 'materiel') m.achatsMat += v;
    else if (t.c === 'essence' || t.c === 'vehicule') m.vehicule += v;
    else if (t.c === 'abonnements' || t.c === 'repas' || t.c === 'frais' || t.c === 'autre') m.autres += v;
  }
  for (const m of Object.values(M)) {
    m.depenses = m.achatsMat + m.paie + m.retenues + m.ccq + m.assurance + m.loyer + m.vehicule + m.autres;
    m.resultat = m.ventes - m.depenses;
  }
  return M;
}

// Mois affichables (du premier au dernier mois ayant des ventes ou des opérations)
export function monthKeys(M) { return Object.keys(M).sort(); }

// Marge sur le matériel, 6 mois glissants jusqu'à `key` (avant taxes): 1 − achats / vendu
// (6 mois: les fournisseurs sont payés en bloc, un seul mois ne veut rien dire)
export function margeMateriel(M, key) {
  let vendu = 0, achats = 0;
  for (let i = 0; i < 6; i++) { const m = M[addMonths(key, -i)]; if (m) { vendu += m.mat; achats += m.achatsMat; } }
  return vendu > 0 ? { vendu, achats, ratio: achats / vendu, marge: 1 - achats / vendu } : null;
}

export function lastRemit(bank) {
  const r = bank.filter((t) => t.c === 'taxes').sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  return r ? { date: r.d, amt: -r.a } : null;
}

// Fin du trimestre qui précède une date (les remises TPS/TVQ sont trimestrielles: fin sept., déc., mars, juin)
const quarterEndBefore = (date) => {
  const y = +date.slice(0, 4), mo = +date.slice(5, 7);
  const qm = Math.floor((mo - 1) / 3) * 3; // dernier mois du trimestre précédent = qm (1-12), 0 => décembre de l'an passé
  const d = new Date(Date.UTC(y, qm, 0));
  return d.toISOString().slice(0, 10);
};

// TPS/TVQ à remettre estimées: perçu sur les ventes − crédits sur les achats, depuis la fin du dernier trimestre remis
export function taxesEstimees({ sales, bank, visa }) {
  const lr = lastRemit(bank);
  const from = lr ? quarterEndBefore(lr.date) : '0000-00-00';
  let collecte = 0, credit = 0;
  for (const s of sales) if (s.d > from) collecte += s.tp + s.tq;
  for (const t of bank) if (t.d > from && (t.c === 'fournisseur' || t.c === 'comptoir' || t.c === 'vehicule')) credit += -t.a * TAXRATE;
  for (const t of visa) if (t.d > from && HT.has(t.c)) credit += t.a * TAXRATE;
  let echeance = null;
  if (lr) { const e = new Date(Date.UTC(+from.slice(0, 4), +from.slice(5, 7) + 4, 0)); echeance = e.toISOString().slice(0, 10); } // échéance: fin du mois qui suit la fin du trimestre à remettre
  return { depuis: lr ? from : null, derniere: lr, collecte, credit, net: collecte - credit, echeance };
}

// Sorties moyennes par mois (3 derniers mois complets du compte chèques) pour la trésorerie
export function sortiesRecurrentes(bank, endKey) {
  const keys = [1, 2, 3].map((i) => addMonths(endKey, -i));
  const cats = { paie: 'Paie / retraits', retenues: 'Retenues à la source', ccq: 'CCQ', assurance: 'Assurances', pret: 'Prêt RBC', loyer: 'Loyer', visa: 'Visa (cartes + marge)', fournisseur: 'Fournisseurs' };
  const sum = {};
  for (const t of bank) if (keys.includes(t.d.slice(0, 7)) && cats[t.c] && t.a < 0) sum[t.c] = (sum[t.c] || 0) - t.a;
  const rows = Object.keys(cats).map((c) => ({ cat: c, label: cats[c], avg: (sum[c] || 0) / 3 })).filter((r) => r.avg > 0).sort((a, b) => b.avg - a.avg);
  return { rows, total: rows.reduce((s, r) => s + r.avg, 0) };
}

const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const todayKey = () => new Date().toLocaleDateString('en-CA');

// Alertes simples. Niveau: 'rouge' (agir) ou 'orange' (à surveiller)
export function buildAlerts({ M, key, meta = {}, today = todayKey() }) {
  const out = [];
  const mm = margeMateriel(M, key);
  if (mm && mm.ratio > TH.achatsMatMax) out.push({ level: mm.ratio > 0.9 ? 'rouge' : 'orange', title: 'Marge sur le matériel trop basse', text: `Sur 6 mois, le matériel acheté (${money(mm.achats)}) représente ${Math.round(mm.ratio * 100)} % du matériel vendu (${money(mm.vendu)}). Cible: moins de ${Math.round(TH.achatsMatMax * 100)} %.` });
  const cur = today.slice(0, 7);
  if (key === cur) {
    const day = +today.slice(8, 10), dim = new Date(+today.slice(0, 4), +today.slice(5, 7), 0).getDate();
    const prev = [1, 2, 3, 4, 5, 6].map((i) => M[addMonths(cur, -i)]).filter((m) => m && m.ventes > 0);
    if (day >= 8 && prev.length >= 3) {
      const avg = prev.reduce((s, m) => s + m.ventes, 0) / prev.length;
      const proj = ((M[cur] || {}).ventes || 0) / (day / dim);
      if (proj < avg * TH.rythmeMin) out.push({ level: 'orange', title: 'Ventes du mois en retard', text: `Au rythme actuel, le mois finirait vers ${money(proj)} contre ${money(avg)} en moyenne. Pense à facturer les travaux terminés.` });
    }
  }
  const bal = meta.balance && meta.balance.cheque;
  if (bal && bal.amt < TH.soldeMin) out.push({ level: bal.amt < TH.soldeMin / 2 ? 'rouge' : 'orange', title: 'Solde du compte chèques bas', text: `${money(bal.amt)} au ${bal.date}.` });
  const mg = meta.balance && meta.balance.marge;
  if (mg && mg.amt > TH.margeUtilMax) out.push({ level: 'orange', title: 'Marge de crédit très utilisée', text: `${money(mg.amt)} utilisés sur ${money(mg.limit || 70000)} au ${mg.date}.` });
  // Relevés en retard: après le 5, le relevé du mois précédent doit être chargé
  if (+today.slice(8, 10) >= 5) {
    const prev = addMonths(cur, -1);
    const miss = [];
    if (!(meta.cheque || []).includes(prev)) miss.push('chèques');
    if (!(meta.visa || []).includes(prev)) miss.push('Visa');
    if (miss.length) out.push({ level: 'orange', title: `Relevés de ${monthName(prev)} à ajouter`, text: `Il manque: ${miss.join(' et ')}. Les chiffres du mois ne sont pas complets sans eux.` });
  }
  return out;
}

// Phrase de résumé pour le mois choisi
export function resume(M, key) {
  const m = M[key];
  if (!m || !m.ventes) return 'Aucune vente enregistrée ce mois-ci.';
  const p = M[addMonths(key, -1)];
  const vs = p && p.ventes > 0 ? pct(m.ventes, p.ventes) : null;
  let t = `Ventes de ${money(m.ventes)}`;
  if (vs !== null) t += ` (${vs >= 0 ? '+' : ''}${vs} % vs le mois précédent)`;
  if (m.hasBank || m.hasVisa) t += `; résultat estimé ${m.resultat >= 0 ? '+' : '−'}${money(Math.abs(m.resultat))}`;
  return t + '.';
}

// ── Détail main-d'œuvre / matériel (clic sur les tuiles) ────────────────────────────────────────────
const BRANDS = [[/rona/, 'Rona'], [/canac/, 'Canac'], [/bmr/, 'BMR'], [/home depot/, 'Home Depot'], [/canadian tire/, 'Canadian Tire'], [/emco|noble/, 'Emco / Noble'], [/main mat/, 'Main Matériaux'], [/desch/, 'Deschênes'], [/wolseley/, 'Wolseley'], [/pierre berger/, 'Outils Pierre-Berger'], [/agua/, 'Agua'], [/quincaillerie|ferr a/, 'Quincailleries'], [/plomberie/, 'Plomberie (comptoirs)'], [/materiaux/, 'Matériaux (autres)']];
export function payee(desc) {
  const d = String(desc || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  for (const [re, name] of BRANDS) if (re.test(d)) return name;
  const part = d.split(' / ').pop().split('/')[0].replace(/[\d#()+]+/g, '').trim().split(/\s+/).slice(0, 2).join(' ');
  return part ? part.charAt(0).toUpperCase() + part.slice(1) : 'Autres';
}

const inMonth = (list, key) => list.filter((x) => x.d.slice(0, 7) === key);
const groupSum = (rows, keyFn, valFn) => { const o = {}; rows.forEach((r) => { const k = keyFn(r); o[k] = (o[k] || 0) + valFn(r); }); return Object.entries(o).map(([name, v]) => ({ name, v })).sort((a, b) => b.v - a.v); };
const last12 = (key) => Array.from({ length: 12 }, (_, i) => addMonths(key, i - 11));

export function detailMO({ sales, M, key }) {
  const inv = inMonth(sales, key).map((s) => ({ f: s.f, d: s.d, cl: s.cl, mo: s.mo, h: s.h, hq: s.hq || 0, s: s.s, rate: s.h > 0 ? s.mo / s.h : null })).filter((s) => s.mo > 0 || s.h > 0).sort((a, b) => b.mo - a.mo);
  const noH = inv.filter((s) => !(s.h > 0));
  const clients = groupSum(inv, (s) => s.cl || '—', (s) => s.mo).slice(0, 8);
  const months = last12(key).map((k) => { const m = M[k]; const cout = m ? m.paie + m.retenues + m.ccq : 0; return { key: k, mo: m ? m.mo : 0, hq: m ? m.hq : 0, h: m ? m.hrs : 0, rateHq: m && m.hq > 0 ? m.mo / m.hq : null, rate: m && m.hrs > 0 ? m.mo / m.hrs : null, cout, marge: m ? m.mo - cout : 0, hasBank: !!(m && m.hasBank) }; });
  const m = M[key] || {};
  const cout = (m.paie || 0) + (m.retenues || 0) + (m.ccq || 0);
  // Heures en équipe de 2 (t) et seul (s): hq = t + s, hp = 2t + s
  const team = Math.max(0, (m.hrs || 0) - (m.hq || 0)), solo = Math.max(0, 2 * (m.hq || 0) - (m.hrs || 0));
  return { inv, team, solo, noH: { n: noH.length, mo: noH.reduce((t, s) => t + s.mo, 0) }, clients, months, cout, marge: (m.mo || 0) - cout, hasBank: !!m.hasBank };
}

export function detailMat({ sales, bank, visa, M, key }) {
  const inv = inMonth(sales, key).map((s) => ({ f: s.f, d: s.d, cl: s.cl, ma: s.ma, s: s.s, part: s.s > 0 ? s.ma / s.s : null })).filter((s) => s.ma !== 0).sort((a, b) => b.ma - a.ma);
  const buys = [
    ...inMonth(bank, key).filter((t) => t.c === 'fournisseur' || t.c === 'comptoir').map((t) => ({ name: payee(t.t), v: -t.a / TAX })),
    ...inMonth(visa, key).filter((t) => t.c === 'materiel').map((t) => ({ name: payee(t.t), v: t.a / TAX })),
  ];
  const achats = groupSum(buys, (b) => b.name, (b) => b.v).slice(0, 10);
  const months = last12(key).map((k) => { const m = M[k]; const mmk = margeMateriel(M, k); return { key: k, vendu: m ? m.mat : 0, achete: m ? m.achatsMat : 0, marge6: mmk ? mmk.marge : null }; });
  return { inv, achats, months, mm: margeMateriel(M, key) };
}

// ── Période de plusieurs mois (de `from` à `to`, inclus) ────────────────────────────────────────────
const SUMF = ['ventes', 'mo', 'mat', 'hrs', 'hq', 'nFact', 'tpsC', 'encaisse', 'achatsMat', 'paie', 'retenues', 'ccq', 'assurance', 'loyer', 'vehicule', 'autres', 'depenses', 'resultat', 'taxesRemises', 'pret', 'visaPaye', 'margeAvances'];
export function periodKeys(from, to) {
  if (!from || !to) return [];
  const [a, b] = from <= to ? [from, to] : [to, from];
  const out = [];
  for (let k = a; k <= b && out.length < 120; k = addMonths(k, 1)) out.push(k);
  return out;
}
export function sumPeriod(M, from, to) {
  const ks = periodKeys(from, to);
  const t = blank(ks[0] || from);
  t.months = ks.map((k) => M[k] || blank(k));
  t.noBank = []; t.noVisa = [];
  for (const m of t.months) {
    for (const f of SUMF) t[f] += m[f] || 0;
    if (m.hasBank) t.hasBank = true; else t.noBank.push(m.key);
    if (m.hasVisa) t.hasVisa = true; else t.noVisa.push(m.key);
  }
  return t;
}
// Libellé court d'un mois avec l'année: « sept. 2025 »
const ABR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const monthYear = (key) => ABR[parseInt(key.slice(5, 7), 10) - 1] + ' ' + key.slice(0, 4);

// ── Heures facturées par plombier par semaine ──
// m.hrs = heures-plombier facturées (2 plombiers sur place = 2 h). Mois en cours: semaines écoulées seulement.
export const PLOMBIERS = 2; // plombiers payés 40 h/semaine (Bibe + associé)
export const HEURES_PAYEES = 40;
const daysIn = (key) => new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 0)).getUTCDate();
export function weeksOf(keys, today = todayKey()) {
  const cur = today.slice(0, 7);
  return keys.reduce((s, k) => s + (k > cur ? 0 : k === cur ? Math.max(1, +today.slice(8, 10)) : daysIn(k)), 0) / 7;
}
export function hPerWeek(hrs, keys, today) {
  const w = weeksOf(keys, today);
  return w > 0 && hrs > 0 ? hrs / PLOMBIERS / w : null;
}
