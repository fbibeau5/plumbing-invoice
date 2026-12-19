import { requireAuth } from './_auth.js';
import { Redis } from '@upstash/redis';

// Connexion unique à Gmail (lecture + brouillons). À faire une seule fois depuis un ordinateur:
// ouvrir https://<ton-site>/api/google-auth dans le navigateur et accepter.
// Le jeton de rafraîchissement est gardé dans Redis (clé google_gmail_refresh_token).

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

const TOKEN_KEY = 'google_gmail_refresh_token';
// Deuxième boîte (factures de ventes): /api/google-auth?account=ventes — jeton gardé à part, la boîte info@ n'est pas touchée
const VENTES_KEY = 'google_gmail_refresh_token_ventes';
const VENTES_EMAIL = 'service.plomberierevolution@gmail.com';
// gmail.compose = créer des BROUILLONS de réponse (assistant de bureau); l'app n'envoie jamais de courriel par Gmail toute seule
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.compose';

const page = (msg) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
  `<body style="font-family:system-ui;padding:32px;max-width:560px;margin:auto"><h2>${msg}</h2></body>`;

export default async function handler(req, res) {
  if (!requireAuth(req, res)) return;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return res.status(500).send(page('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET manquants dans Vercel.'));
  }
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || `https://${req.headers.host}/api/google-auth`;

  try {
    const { code, error, state } = req.query || {};
    const account = (req.query && (req.query.account === 'ventes' || state === 'ventes')) ? 'ventes' : '';

    if (error) return res.status(400).send(page('Connexion refusée: ' + String(error)));

    // Étape 1: envoyer vers Google
    if (!code) {
      const url =
        'https://accounts.google.com/o/oauth2/v2/auth?' +
        new URLSearchParams({
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: SCOPE,
          access_type: 'offline',
          prompt: 'consent',
          ...(account ? { state: account, login_hint: VENTES_EMAIL } : {}),
        }).toString();
      res.writeHead(302, { Location: url });
      return res.end();
    }

    // Étape 2: échanger le code contre un jeton de rafraîchissement
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: String(code),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });
    const data = await r.json();
    if (!data.refresh_token) {
      return res.status(400).send(page('Google n’a pas donné de jeton: ' + (data.error_description || data.error || 'réessaie')));
    }
    if (account === 'ventes') {
      // Vérifie que c'est bien la bonne boîte avant de garder le jeton
      const pr = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', { headers: { Authorization: 'Bearer ' + data.access_token } });
      const prof = await pr.json();
      if (!prof.emailAddress || prof.emailAddress.toLowerCase() !== VENTES_EMAIL) {
        return res.status(400).send(page('Mauvaise boîte: ' + (prof.emailAddress || 'inconnue') + '. Reconnecte-toi avec ' + VENTES_EMAIL + '.'));
      }
      await redis.set(VENTES_KEY, data.refresh_token);
      return res.status(200).send(page('Boîte des ventes connectée ✅ (' + prof.emailAddress + ') Tu peux fermer cette page.'));
    }
    await redis.set(TOKEN_KEY, data.refresh_token);
    return res.status(200).send(page('Gmail connecté ✅ Tu peux fermer cette page.'));
  } catch (e) {
    console.error('google-auth error:', e);
    return res.status(500).send(page('Erreur: ' + e.message));
  }
}
