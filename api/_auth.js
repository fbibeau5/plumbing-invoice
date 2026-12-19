// Authentification de l'app: un compte par personne (nom + mot de passe) + code à 6 chiffres
// d'une app d'authentification (TOTP), redemandé aux 7 jours.
// - Comptes: Redis `plomb_users_v1` = { [id]: { name, salt, hash, secret, lastStep, at } } (2 comptes max).
// - Création: avec l'ancien mot de passe commun (APP_PASSWORD) pour un nom qui n'a pas encore de compte,
//   tant qu'il y a moins de 2 comptes. Ensuite l'ancien mot de passe ne sert plus à se connecter.
// - Session: cookie `plomb_session` signé (30 jours) = v2.<id>.<expiration>.<heure du dernier code>.<signature>;
//   l'accès exige un code vérifié depuis moins de 7 jours.
// Variables Vercel: APP_PASSWORD et CRON_SECRET (ou AUTH_SECRET) servent à signer; les changer déconnecte tout le monde.
import crypto from 'crypto';

const COOKIE = 'plomb_session';
const MAX_AGE = 30 * 24 * 60 * 60; // secondes
const TWO_FA_MS = 7 * 24 * 3600 * 1000;
const USERS_KEY = 'plomb_users_v1';
const MAX_USERS = 3; // Bibe, son associé + une place de secours (ex. « Bibe Mac » pour le laptop)
const ISSUER = 'Plomberie Révolution';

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
export const userId = (name) => String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

// ── Session ────────────────────────────────────────────────────────────────
const makeToken = (uid, t2) => {
  const key = secretKey();
  if (!key) return null;
  const payload = `v2.${uid}.${Date.now() + MAX_AGE * 1000}.${t2 || 0}`;
  return payload + '.' + mac(key, payload);
};

export const readCookie = (req, name) => {
  const m = String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
};

// { uid, t2 } si la signature est bonne et la session pas expirée (code pas forcément à jour)
const readSession = (req) => {
  const key = secretKey();
  if (!key) return null;
  const parts = readCookie(req, COOKIE).split('.');
  if (parts.length !== 5 || parts[0] !== 'v2') return null;
  const payload = parts.slice(0, 4).join('.');
  if (!safeEq(parts[4], mac(key, payload))) return null;
  if (!(Number(parts[2]) > Date.now())) return null;
  return { uid: parts[1], t2: Number(parts[3]) || 0 };
};

export const isAuthed = (req) => {
  const s = readSession(req);
  return !!s && s.t2 > 0 && Date.now() - s.t2 < TWO_FA_MS;
};

// À appeler au début d'un handler protégé: if (!requireAuth(req, res)) return;
export const requireAuth = (req, res) => {
  if (isAuthed(req)) return true;
  res.status(401).json({ error: 'Non connecté' });
  return false;
};

const setCookie = (res, value, maxAge) =>
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`);

// ── Petits billets signés (étapes de création de compte) ───────────────────
const makeTicket = (obj, ttlMs) => {
  const payload = Buffer.from(JSON.stringify({ ...obj, exp: Date.now() + ttlMs })).toString('base64url');
  return payload + '.' + mac(secretKey(), 'ticket|' + payload);
};
const readTicket = (t) => {
  const [payload, sig] = String(t || '').split('.');
  if (!payload || !sig || !safeEq(sig, mac(secretKey(), 'ticket|' + payload))) return null;
  try { const o = JSON.parse(Buffer.from(payload, 'base64url').toString()); return o.exp > Date.now() ? o : null; } catch (e) { return null; }
};

// ── Mots de passe ──────────────────────────────────────────────────────────
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
// Ce qu'un copier-coller peut ajouter: espaces / retours de ligne au bout, espace insécable, caractères invisibles
const clean = (pw) => String(pw).replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').replace(/\u00A0/g, ' ').trim();
// Le mot de passe tel quel, nettoyé, et sous ses deux formes d'accents (é composé ou e + accent selon l'appareil)
const pwVariants = (pw) => [...new Set([String(pw), clean(pw), clean(pw).normalize('NFC'), clean(pw).normalize('NFD')])].filter(Boolean);
const pwMatches = (u, pw) => !!u && !!u.hash && pwVariants(pw).some((v) => safeEq(hashPw(v, u.salt), u.hash));

// ── TOTP (RFC 6238, 30 s, 6 chiffres, SHA-1: compatible app Mots de passe d'iPhone et Google Authenticator) ──
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32enc = (buf) => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
const b32dec = (s) => { let bits = ''; for (const c of String(s).replace(/=+$/, '').toUpperCase()) { const v = B32.indexOf(c); if (v >= 0) bits += v.toString(2).padStart(5, '0'); } const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
const hotp = (secret, counter) => {
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', b32dec(secret)).update(buf).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
};
// Retourne le pas de temps accepté (±1 pas de 30 s) ou -1
export const totpStep = (secret, code, lastStep = -1) => {
  const c = String(code || '').replace(/\D/g, '');
  if (c.length !== 6) return -1;
  const now = Math.floor(Date.now() / 30000);
  for (const s of [now, now - 1, now + 1]) if (s > lastStep && safeEq(hotp(secret, s), c)) return s;
  return -1;
};

// ── Blocage après trop d'essais ratés ──────────────────────────────────────
const WINDOW = 15 * 60, MAX_IP = 10, MAX_ALL = 30; // le code à 6 chiffres protège aussi le compte
const failKeys = (req) => {
  const ip = String(req.headers['x-forwarded-for'] || req.headers['x-real-ip'] || 'inconnu').split(',')[0].trim();
  return ['plomb_login_fail2_ip_' + crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16), 'plomb_login_fail2_all'];
};
const isLocked = async (redis, req) => {
  try { const [a, b] = await Promise.all(failKeys(req).map((k) => redis.get(k))); return Number(a || 0) >= MAX_IP || Number(b || 0) >= MAX_ALL; } catch (e) { return false; }
};
const addFail = async (redis, req) => {
  try { for (const k of failKeys(req)) { const n = await redis.incr(k); if (n === 1) await redis.expire(k, WINDOW); } } catch (e) { /* ignore */ }
  await new Promise((r) => setTimeout(r, 1000)); // ralentit les essais à répétition
};
const clearFail = async (redis, req) => { try { await redis.del(failKeys(req)[0]); } catch (e) { /* ignore */ } };
const locked = (res) => { res.setHeader('Retry-After', String(WINDOW)); return res.status(429).json({ error: 'Trop d\'essais. Réessaie dans 15 minutes.' }); };

const loadUsers = async (redis) => { try { return (await redis.get(USERS_KEY)) || {}; } catch (e) { return {}; } };

// GET ?auth=me | POST ?auth=login {name,password} | POST ?auth=totp {code} | POST ?auth=setup {ticket,password}
// POST ?auth=setupDone {pid,code} | POST ?auth=logout | GET ?auth=users | POST ?auth=reset {id}
export async function handleAuth(req, res, redis) {
  res.setHeader('Cache-Control', 'no-store');
  const mode = String(req.query.auth);
  if (!secretKey()) return res.status(500).json({ error: 'APP_PASSWORD / CRON_SECRET manquants dans Vercel' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  if (mode === 'logout') { setCookie(res, '', 0); return res.status(200).json({ ok: true }); }

  if (mode === 'me') {
    const s = readSession(req);
    if (!s) return res.status(401).json({ error: 'Non connecté' });
    const users = await loadUsers(redis);
    const u = users[s.uid];
    if (!u) { setCookie(res, '', 0); return res.status(401).json({ error: 'Compte retiré' }); }
    if (!isAuthed(req)) return res.status(401).json({ need2fa: true, name: u.name });
    return res.status(200).json({ ok: true, name: u.name });
  }

  if (mode === 'users') {
    if (!requireAuth(req, res)) return;
    const users = await loadUsers(redis);
    const me = readSession(req).uid;
    return res.status(200).json(Object.entries(users).map(([id, u]) => ({ id, name: u.name, at: u.at, me: id === me })));
  }

  if (mode === 'reset' && req.method === 'POST') {
    if (!requireAuth(req, res)) return;
    const users = await loadUsers(redis);
    const id = String(body.id || '');
    if (!users[id]) return res.status(404).json({ error: 'Compte introuvable' });
    if (id === readSession(req).uid) return res.status(400).json({ error: 'Tu ne peux pas réinitialiser ton propre compte ici' });
    delete users[id];
    await redis.set(USERS_KEY, users);
    return res.status(200).json({ ok: true });
  }

  if (req.method !== 'POST') return res.status(400).json({ error: 'Requête invalide' });
  if (await isLocked(redis, req)) return locked(res);

  if (mode === 'login') {
    const name = String(body.name || '').trim().slice(0, 30);
    const id = userId(name);
    const users = await loadUsers(redis);
    const raw = String(body.password || '');
    // 1) Le compte au nom écrit. 2) Sinon, le compte dont c'est le mot de passe: le navigateur (Chrome sur le laptop)
    //    remplit souvent un vieux nom enregistré (« Plomberie Révolution ») à la place de « Bibe ».
    //    Sans risque: le mot de passe + le code à 6 chiffres sont quand même exigés.
    let uid = id && users[id] && pwMatches(users[id], raw) ? id : '';
    if (!uid) uid = Object.keys(users).find((k) => k !== id && pwMatches(users[k], raw)) || '';
    if (uid) {
      await clearFail(redis, req);
      setCookie(res, makeToken(uid, 0), MAX_AGE); // mot de passe OK: il reste le code
      return res.status(200).json({ need2fa: true, name: users[uid].name });
    }
    if (id && users[id]) { await addFail(redis, req); return res.status(401).json({ error: 'Mot de passe incorrect pour « ' + users[id].name + ' ». Touche 👁 pour voir ce qui a été collé.' }); }
    // Pas encore de compte à ce nom: création avec l'ancien mot de passe commun (tant qu'il reste une place)
    const legacyOk = safeEq(digest(clean(raw)), digest(clean(process.env.APP_PASSWORD || '')));
    const known = Object.values(users).map((u) => u.name).join(' ou ');
    if (id && Object.keys(users).length >= MAX_USERS) { await addFail(redis, req); return res.status(401).json({ error: 'Aucun compte au nom « ' + name + ' » (comptes: ' + known + '). Touche ✕ et écris ton nom.' }); }
    // Jamais de compte au nom de l'entreprise (nom rempli par le navigateur): ça prendrait la place de l'associé
    if (legacyOk && /plomberie|revolution/.test(id)) { await addFail(redis, req); return res.status(401).json({ error: '« ' + name + ' » a été rempli par le navigateur. Touche ✕ et écris ton prénom.' }); }
    if (!id || id.length < 2 || !legacyOk) { await addFail(redis, req); return res.status(401).json({ error: known ? 'Aucun compte au nom « ' + name + ' » (comptes: ' + known + ') et mot de passe incorrect.' : 'Nom ou mot de passe incorrect' }); }
    await clearFail(redis, req);
    return res.status(200).json({ setup: true, name, ticket: makeTicket({ k: 'setup', id, name }, 20 * 60 * 1000) });
  }

  // Changer son propre mot de passe depuis un appareil déjà connecté (exige aussi un code à 6 chiffres)
  if (mode === 'changePw' && req.method === 'POST') {
    if (!requireAuth(req, res)) return;
    const uid = readSession(req).uid;
    const users = await loadUsers(redis);
    const u = users[uid];
    if (!u) return res.status(401).json({ error: 'Compte retiré' });
    const pw = String(body.password || '');
    if (pw.length < 8) return res.status(400).json({ error: 'Au moins 8 caractères' });
    if (safeEq(digest(pw), digest(process.env.APP_PASSWORD))) return res.status(400).json({ error: 'Choisis un mot de passe différent de l\'ancien mot de passe commun' });
    const step = totpStep(u.secret, body.code, Number(u.lastStep) || -1);
    if (step < 0) { await addFail(redis, req); return res.status(400).json({ error: 'Code à 6 chiffres incorrect' }); }
    u.salt = crypto.randomBytes(16).toString('hex');
    u.hash = hashPw(pw, u.salt);
    u.lastStep = step;
    await redis.set(USERS_KEY, users);
    return res.status(200).json({ ok: true });
  }

  if (mode === 'setup') {
    const t = readTicket(body.ticket);
    if (!t || t.k !== 'setup') return res.status(400).json({ error: 'Étape expirée: recommence la connexion' });
    const pw = String(body.password || '');
    if (pw.length < 8) return res.status(400).json({ error: 'Au moins 8 caractères' });
    if (safeEq(digest(pw), digest(process.env.APP_PASSWORD))) return res.status(400).json({ error: 'Choisis un mot de passe différent de l\'ancien mot de passe commun' });
    const salt = crypto.randomBytes(16).toString('hex');
    const secret = b32enc(crypto.randomBytes(20));
    const pid = crypto.randomBytes(12).toString('hex');
    await redis.set('plomb_setup_' + pid, { id: t.id, name: t.name, salt, hash: hashPw(pw, salt), secret }, { ex: 20 * 60 });
    const label = encodeURIComponent(ISSUER + ':' + t.name);
    return res.status(200).json({ pid, secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=30` });
  }

  if (mode === 'setupDone') {
    const pend = await redis.get('plomb_setup_' + String(body.pid || '').replace(/[^a-f0-9]/g, ''));
    if (!pend) return res.status(400).json({ error: 'Étape expirée: recommence la connexion' });
    const step = totpStep(pend.secret, body.code);
    if (step < 0) { await addFail(redis, req); return res.status(401).json({ error: 'Code incorrect: vérifie l\'heure du téléphone et réessaie' }); }
    const users = await loadUsers(redis);
    if (users[pend.id] || Object.keys(users).length >= MAX_USERS) return res.status(409).json({ error: 'Ce compte existe déjà' });
    users[pend.id] = { name: pend.name, salt: pend.salt, hash: pend.hash, secret: pend.secret, lastStep: step, at: new Date().toISOString() };
    await redis.set(USERS_KEY, users);
    await redis.del('plomb_setup_' + body.pid);
    await clearFail(redis, req);
    setCookie(res, makeToken(pend.id, Date.now()), MAX_AGE);
    return res.status(200).json({ ok: true, name: pend.name });
  }

  if (mode === 'totp') {
    const s = readSession(req);
    if (!s) return res.status(401).json({ error: 'Session expirée: entre ton mot de passe' });
    const users = await loadUsers(redis);
    const u = users[s.uid];
    if (!u) return res.status(401).json({ error: 'Compte retiré' });
    const step = totpStep(u.secret, body.code, Number(u.lastStep) || -1);
    if (step < 0) { await addFail(redis, req); return res.status(401).json({ error: 'Code incorrect' }); }
    u.lastStep = step;
    await redis.set(USERS_KEY, users);
    await clearFail(redis, req);
    setCookie(res, makeToken(s.uid, Date.now()), MAX_AGE);
    return res.status(200).json({ ok: true, name: u.name });
  }

  return res.status(400).json({ error: 'Requête invalide' });
}
