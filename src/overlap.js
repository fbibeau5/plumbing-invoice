// Détection des chevauchements (copie client de api/_schedule-changes.js — garder les deux pareils)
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
