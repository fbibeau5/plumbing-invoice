// Suivi des modifications de l'horaire: chevauchements, différences, texte des notifications.
// (Fichier préfixé « _ »: ne compte pas dans la limite de 12 fonctions Vercel.)
// Une copie des règles de chevauchement existe côté client: src/overlap.js — garder les deux pareils.

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const STATUS_FR = { scheduled: 'Planifié', completed: 'Complété', cancelled: 'Annulé', pending: 'En attente' };

export const fmtDay = (ds) => { if (!ds) return ''; const [, m, d] = ds.split('-').map(Number); return `${d} ${MONTHS[m - 1] || ''}`; };
export const fmtTime = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`; };

const norm = (e) => {
  const allDay = !!e.allDay || !e.time;
  return {
    date: e.date || '',
    endDate: e.endDate && e.endDate > e.date ? e.endDate : '',
    time: allDay ? '' : e.time,
    allDay,
    address: String(e.address || '').trim(),
    status: e.status || 'scheduled',
  };
};

const active = (e) => e.status !== 'cancelled' && e.status !== 'completed';

// Deux rendez-vous se chevauchent s'ils partagent un jour ET que leurs plages d'heures se recoupent.
// Les rendez-vous « toute la journée » (sans heure) ne sont pas comparés.
export function findOverlaps(ev, list) {
  const n = norm(ev);
  if (!n.date || n.allDay || !active(ev)) return [];
  const [h, m] = n.time.split(':').map(Number);
  const s1 = h * 60 + m, e1 = s1 + (parseFloat(ev.duration) || 1) * 60;
  const end1 = n.endDate || n.date;
  return (list || []).filter((o) => {
    if (!o || o.id === ev.id || !active(o)) return false;
    const p = norm(o);
    if (!p.date || p.allDay) return false;
    const end2 = p.endDate || p.date;
    if (!(n.date <= end2 && p.date <= end1)) return false;
    const [h2, m2] = p.time.split(':').map(Number);
    const s2 = h2 * 60 + m2, e2 = s2 + (parseFloat(o.duration) || 1) * 60;
    return s1 < e2 && s2 < e1;
  });
}

const when = (n) => `${fmtDay(n.date)}${n.endDate ? ' → ' + fmtDay(n.endDate) : ''}${n.time ? ' à ' + fmtTime(n.time) : ''}`;

// Liste des changements qui valent une notification (date/heure, adresse, statut)
export function diffEvent(oldEv, newEv) {
  const a = norm(oldEv), b = norm(newEv);
  const changes = [];
  if (a.date !== b.date || a.endDate !== b.endDate || a.time !== b.time || a.allDay !== b.allDay) {
    changes.push({ k: 'when', label: 'Date / heure', from: when(a) + (a.allDay && !a.time ? ' (journée)' : ''), to: when(b) + (b.allDay && !b.time ? ' (journée)' : '') });
  }
  if (a.address !== b.address) changes.push({ k: 'address', label: 'Adresse', from: a.address || '—', to: b.address || '—' });
  if (a.status !== b.status) changes.push({ k: 'status', label: 'Statut', from: STATUS_FR[a.status] || a.status, to: STATUS_FR[b.status] || b.status, raw: b.status });
  return changes;
}

const overlapLine = (overlaps) => overlaps.length ? '⚠️ Ça chevauche : ' + overlaps.slice(0, 3).map((o) => `${o.title}${o.time ? ' à ' + fmtTime(o.time) : ''}`).join(', ') : '';

// Texte de la notification (titre + corps) pour un type de changement
export function buildMessage({ type, by, ev, changes, overlaps }) {
  const who = by || 'Quelqu\'un';
  const warn = overlapLine(overlaps || []);
  const n = norm(ev);
  let title, body;
  if (type === 'add') {
    title = `${who} a ajouté : ${ev.title}`;
    body = `${when(n)}${n.address ? ' — ' + n.address : ''}`;
  } else if (type === 'delete') {
    title = `${who} a supprimé : ${ev.title}`;
    body = when(n);
  } else {
    const only = changes.length === 1 ? changes[0] : null;
    if (only && only.k === 'when') title = `${who} a déplacé : ${ev.title}`;
    else if (only && only.k === 'address') title = `${who} a changé l'adresse : ${ev.title}`;
    else if (only && only.k === 'status' && only.raw === 'cancelled') title = `${who} a annulé : ${ev.title}`;
    else if (only && only.k === 'status') title = `${who} a changé le statut : ${ev.title}`;
    else title = `${who} a modifié : ${ev.title}`;
    body = changes.map((c) => `${c.label} : ${c.from} → ${c.to}`).join(' · ');
  }
  if (warn) body += '\n' + warn;
  return { title, body };
}
