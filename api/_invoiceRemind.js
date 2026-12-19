// Rappel « pas encore facturé »: une notification par jour (dès 8 h, Toronto) aux deux appareils
// quand des rendez-vous terminés (ou avec des heures) depuis 3 jours ou plus ne sont pas cochés « Facture envoyée (Sage) ».
// Mêmes règles que la liste « À facturer » (src/ToInvoice.js → toInvoice): non annulés, non facturés, pas « Non facturable », 90 derniers jours.
const DAYS_BACK = 90;
const MIN_AGE_DAYS = 3;
const META = 'plombinvoice_invoice_remind_v1';

const hasHours = (e) => (e.timeLog || []).length > 0 || parseFloat(e.hoursManual) > 0 || (e.hoursLog || []).some((x) => parseFloat(x.h) > 0);
const shift = (date, days) => new Date(new Date(date + 'T12:00:00Z').getTime() + days * 86400000).toISOString().slice(0, 10);

export const lateToInvoice = (events, date) => {
  const from = shift(date, -DAYS_BACK), until = shift(date, -MIN_AGE_DAYS);
  return (events || []).filter((e) => e && e.status !== 'cancelled' && !e.invoiced && !e.noInvoice
    && (e.toInvoice || (e.date >= from && (e.status === 'completed' || hasHours(e))))
    && (e.endDate || e.date) <= until);
};

export async function invoiceReminder(redis, sendAll, date, min, events) {
  if (min < 8 * 60) return false;
  const meta = (await redis.get(META)) || {};
  if (meta.day === date) return false;
  await redis.set(META, { day: date });
  const late = lateToInvoice(events, date).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!late.length) return false;
  const names = late.slice(0, 3).map((e) => `${e.clientName || e.title || 'Rendez-vous'} (${e.date})`);
  await sendAll({
    title: `🧾 ${late.length} chantier${late.length > 1 ? 's' : ''} pas encore facturé${late.length > 1 ? 's' : ''}`,
    body: names.join('\n') + (late.length > 3 ? `\n… et ${late.length - 3} autre(s)` : ''),
    tag: 'to-invoice', url: '/?tab=schedule',
  });
  return true;
}
