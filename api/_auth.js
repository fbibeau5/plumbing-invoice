// Authentification de l'app: mot de passe vérifié côté serveur + cookie de session signé (30 jours).
// Variables Vercel: APP_PASSWORD (mot de passe de l'app) et CRON_SECRET (sert aussi à signer les sessions).
// Changer APP_PASSWORD ou CRON_SECRET déconnecte tous les appareils.
import crypto from 'crypto';

const COOKIE = 'plomb_session';
const MAX_AGE = 30 * 24 * 60 * 60; // secondes

const secretKey = () => {
  const pw = process.env.APP_PASSWORD;
  const cs = process.env.AUTH_SECRET || process.env.CRON_SECRET;
  if (!pw || !cs) return null;
  return crypto.createHash('sha256').update('plomb-session|' + cs + '|' + pw).digest();
};
const mac = (key, payload) => crypto.createHmac('sha256', key).update(payload).digest('base64url');
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();

export const makeToken = () => {
  const key = secretKey();
  if (!key) return null;
  const payload = 'v1.' + (Date.now() + MAX_AGE * 1000);
  return payload + '.' + mac(key, payload);
};

export const readCookie = (req, name) => {
  const m = String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
};

export const isAuthed = (req) => {
  const key = secretKey();
  if (!key) return false; // pas configuré = fermé
  const parts = readCookie(req, COOKIE).split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const payload = parts[0] + '.' + parts[1];
  if (!safeEq(parts[2], mac(key, payload))) return false;
  return Number(parts[1]) > Date.now();
};

// À appeler au début d'un handler protégé: if (!requireAuth(req, res)) return;
export const requireAuth = (req, res) => {
  if (isAuthed(req)) return true;
  res.status(401).json({ error: 'Non connecté' });
  return false;
};

const setCookie = (res, value, maxAge) =>
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`);

// POST ?auth=login {password} | POST ?auth=logout | GET ?auth=me
export async function handleAuth(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const mode = String(req.query.auth);
  if (mode === 'me') return isAuthed(req) ? res.status(200).json({ ok: true }) : res.status(401).json({ error: 'Non connecté' });
  if (mode === 'logout') { setCookie(res, '', 0); return res.status(200).json({ ok: true }); }
  if (mode === 'login' && req.method === 'POST') {
    if (!secretKey()) return res.status(500).json({ error: 'APP_PASSWORD / CRON_SECRET manquants dans Vercel' });
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
    const ok = safeEq(digest((body && body.password) || ''), digest(process.env.APP_PASSWORD));
    if (!ok) {
      await new Promise((r) => setTimeout(r, 1000)); // ralentit les essais à répétition
      return res.status(401).json({ error: 'Mot de passe incorrect' });
    }
    setCookie(res, makeToken(), MAX_AGE);
    return res.status(200).json({ ok: true });
  }
  return res.status(400).json({ error: 'Requête invalide' });
}
