import { requireAuth } from './_auth.js';
import { sendReminderEmail } from './_reminder.js';
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (!requireAuth(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { event, type = 'reminder', lang = 'fr' } = req.body || {};
    const r = await sendReminderEmail(event, type, lang);
    if (r.error) return res.status(r.status).json({ error: r.error });
    return res.status(200).json({ success: true, id: r.id });
  } catch (err) {
    console.error('send-reminder error:', err);
    return res.status(500).json({ error: err.message });
  }
}
