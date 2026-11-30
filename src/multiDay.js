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
