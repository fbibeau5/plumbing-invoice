// Rendez-vous sur plusieurs jours: ev.date = premier jour, ev.endDate (optionnel) = dernier jour (inclus)
const addDay = (ds) => {
  const [y, m, d] = ds.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return t.toISOString().slice(0, 10);
};

// Liste des jours couverts (au moins le premier jour; maximum 120 jours)
export function eventDays(ev) {
  if (!ev || !ev.date) return [];
  const end = ev.endDate && ev.endDate > ev.date ? ev.endDate : ev.date;
  const out = [ev.date];
  let cur = ev.date;
  while (cur < end && out.length < 120) { cur = addDay(cur); out.push(cur); }
  return out;
}

export const isMultiDay = (ev) => !!(ev && ev.endDate && ev.endDate > ev.date);

// « jour 2/4 » pour un jour donné (chaîne vide si l'événement n'a qu'un jour)
export function dayLabel(ev, ds) {
  if (!isMultiDay(ev)) return "";
  const days = eventDays(ev);
  const i = days.indexOf(ds);
  return i >= 0 ? `jour ${i + 1}/${days.length}` : `${days.length} jours`;
}

// Attribue à chaque chantier de plusieurs jours une « rangée » fixe (0, 1, 2…) pour que sa ligne reste alignée d'un jour à l'autre
export function multiDaySlots(events) {
  const multi = (events || []).filter(isMultiDay).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
  const used = {}; // jour -> Set de rangées occupées
  const slotOf = {};
  for (const e of multi) {
    const days = eventDays(e);
    let slot = 0;
    while (days.some((d) => used[d] && used[d].has(slot))) slot++;
    for (const d of days) (used[d] = used[d] || new Set()).add(slot);
    slotOf[e.id] = slot;
  }
  return { slotOf };
}

// Segments à dessiner dans la case d'un jour: [{slot, ev|null, prev, next}]. prev/next = la ligne continue vers la case voisine (même semaine)
export function multiDayBars(evs, ds, col, slotOf) {
  const here = (evs || []).filter(isMultiDay);
  if (!here.length) return [];
  const maxSlot = Math.max(...here.map((e) => slotOf[e.id] || 0));
  const out = [];
  for (let slot = 0; slot <= maxSlot; slot++) {
    const ev = here.find((e) => (slotOf[e.id] || 0) === slot) || null;
    if (!ev) { out.push({ slot, ev: null }); continue; }
    const days = eventDays(ev);
    const i = days.indexOf(ds);
    out.push({ slot, ev, prev: i > 0 && col > 0, next: i < days.length - 1 && col < 6 });
  }
  return out;
}
