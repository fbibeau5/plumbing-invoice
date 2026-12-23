# CLAUDE.md — Révolution Facturation

This file helps Claude work efficiently on this project across sessions.

---

## Project Overview

A private, in-house plumbing management app for Plomberie Révolution. Built
exclusively for internal use by Bibe and his partner — not a commercial product.

**Goal:** Centralize all business operations in one place:
1. Add a project to a schedule
2. Send a contract to the client when needed
3. Send automatic appointment reminders to clients
4. When the project is done, streamline invoicing
5. Push that invoice to Sage automatically (bidirectional sync)
6. Send the invoice to the customer by email

- **Business:** Plomberie Révolution
- **Domain:** plomberierevolution.ca
- **Users:** Bibe (fbibeau5@gmail.com) and his partner — no one else
- **Repository:** https://github.com/fbibeau5/plumbing-invoice
- **Deployed on:** Vercel

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React (single large file: `src/App.js`) |
| Backend | Vercel serverless functions (`api/` directory) |
| Storage | Upstash Redis (tokens, invoice mappings) |
| Accounting | Sage Business Cloud Accounting REST API v3.1 |
| Email | Resend (`RESEND_FROM_EMAIL` env var) |

---

## Key Files

| File | Purpose |
|---|---|
| `src/App.js` | Entire React frontend (large single file) |
| `api/sage-sync.js` | (n'existe pas — voir la note dans « Sage Sync Architecture ») |
| `api/` | All other Vercel serverless API routes |

---

## Sage Sync Architecture

> **À jour (6 déc. 2026): cette synchronisation N'EXISTE PAS dans le code.** Aucun fichier `api/sage-sync.js`, aucune connexion OAuth à Sage, aucun jeton Sage dans Redis. La facturation et les soumissions se font dans Sage, à la main; l'application ne lit Sage que par les courriels de factures (voir « Finances »). Ce qui suit est le plan d'origine, à titre indicatif.
> **Décision de Bibe (6 déc. 2026):** connexion Sage **mise de côté** (jugée trop lourde; peu de soumissions). Il continue de recopier à la main les heures et le matériel à charger dans Sage. Si le sujet revient, l'intérêt principal serait la **facturation** (pas les soumissions); l'API Sage v3.1 a `POST /sales_quotes` (documenté pour Accounting Plus au Canada, forfait de Bibe non confirmé) et il faudrait d'abord créer une application OAuth dans le portail développeur Sage.

- **PUSH (App → Sage):** Sends local invoices to Sage
- **PULL (Sage → App):** Imports Sage invoices into the app
- **API base URL:** `https://api.accounting.sage.com/v3.1`

### Critical Sage API Field Mappings (easy to get wrong)

| What | Correct field | Wrong field (don't use) |
|---|---|---|
| Invoice subtotal | `total_net_amount` | `net_amount` |
| Client name | `contact.displayed_as` | `contact.name` |
| Line item price | `unit_price` (fallback: `net_amount / quantity`) | — |

When `invoice_lines` is empty or `unit_price` is 0, fetch the individual invoice
detail endpoint to get full line data.

---

## Environment Variables (managed in Vercel dashboard)

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `RESEND_FROM_EMAIL` → update to `info@plomberierevolution.ca` once DNS is live
- Sage OAuth client ID / secret (check Vercel dashboard)

---

## Known Constraints

### VM proxy blocks GitHub
The development VM cannot push to GitHub via `git push` or `curl` — both are
blocked by the outbound proxy allowlist. **Workaround:** use the GitHub REST API
through the Claude in Chrome browser tool.

- Small files: single `fetch()` PUT call from a github.com tab
- Large files (like App.js): base64-encode, split into ~25000-char chunks,
  assemble via `window._content += chunk` in browser tab, then PUT

### Mixed content restriction
`fetch('http://localhost:...')` from an HTTPS browser tab is blocked by Chrome.

---

## Workflow Rules (critical — read before every task)

1. **No snowballing without approval.** If a task starts growing beyond its
   original scope, STOP immediately and check in with Bibe before going further.
2. **Interview before starting.** For any multi-step task, ask clarifying
   questions first so we agree on scope before touching any code.
3. **Keep it simple.** Prefer the simplest solution that solves the problem.
   Don't over-engineer.
4. **User is not a developer.** Do not ask Bibe to make code changes manually.
   Handle all code and git operations from Claude's side.
5. **Commit message format:** `fix:`, `feat:`, `chore:` conventional prefixes.
6. **Always verify Vercel deployment** after any push to confirm the build passes.
7. **Mise en ligne sans confirmation (accord de Bibe, 14 déc. 2026):** une fois un changement terminé et le build vérifié, le pousser directement sur `main` (production) sans redemander.

---

## Pending Items

- [ ] DNS records for `plomberierevolution.ca` — web developer adding (Monday)
- [ ] Update `RESEND_FROM_EMAIL` in Vercel after DNS goes live
- [ ] Continue testing and fixing Sage bidirectional sync edge cases
- [ ] Future: project scheduling feature
- [ ] Future: contract sending to clients
- [ ] Future: automatic appointment reminders
- [ ] Future: invoice email delivery to customers

---

## Session Continuity Tips

- Check recent GitHub commits before making changes to understand current state.
- Vercel function logs are the best place to debug API-side errors.
- The Sage OAuth token is stored in Upstash Redis — check there if auth fails.

---

## UTF-8 Encoding Safety (CRITICAL — read before every App.js push)

**Problem:** App.js contains French accented characters and emoji (é, è, à, →, ✅, etc.).
Every time App.js is fetched via GitHub API, modified, and pushed back, there is risk
of "double-encoding" corruption where multi-byte UTF-8 sequences get stored as individual
characters (Mojibake). This has corrupted the file multiple times.

### Mandatory encode/decode procedure

**Fetching (decode):**
```javascript
const b64 = data.content.replace(/\n/g, '');
const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const content = new TextDecoder('utf-8').decode(bytes);  // ALWAYS use TextDecoder
// NEVER use: atob(b64) directly as string — it misreads multi-byte chars
```

**Pushing (encode):**
```javascript
const bytes = new TextEncoder().encode(content);  // ALWAYS TextEncoder
let binStr = '';
for (let i = 0; i < bytes.length; i++) binStr += String.fromCharCode(bytes[i]);
const encoded = btoa(binStr);
// NEVER use: btoa(unescape(encodeURIComponent(content))) — unreliable
```

### Mandatory verification before every push

After modifying content and BEFORE pushing, run this check:
```javascript
function hasMojibake(src) {
  for (let i = 0; i < src.length - 1; i++) {
    const c0 = src.charCodeAt(i), c1 = src.charCodeAt(i+1);
    if (c0 >= 0xC2 && c0 <= 0xDF && c1 >= 0x80 && c1 <= 0xBF) return true;
    if (c0 >= 0xE0 && c0 <= 0xEF && i+2 < src.length) {
      const c2 = src.charCodeAt(i+2);
      if (c1 >= 0x80 && c1 <= 0xBF && c2 >= 0x80 && c2 <= 0xBF) return true;
    }
  }
  return false;
}
// If hasMojibake(content) === true → DO NOT PUSH, run fixMojibake first
```

### Full Mojibake fixer (use if hasMojibake returns true)

```javascript
function fixMojibake(src) {
  let result = '', i = 0;
  while (i < src.length) {
    const c = src.charCodeAt(i);
    // 4-byte (emoji)
    if (c >= 0xF0 && c <= 0xF7 && i+3 < src.length) {
      const [c1,c2,c3] = [src.charCodeAt(i+1),src.charCodeAt(i+2),src.charCodeAt(i+3)];
      if (c1>=0x80&&c1<=0xBF&&c2>=0x80&&c2<=0xBF&&c3>=0x80&&c3<=0xBF) {
        result += new TextDecoder('utf-8').decode(new Uint8Array([c,c1,c2,c3]));
        i+=4; continue;
      }
    }
    // 3-byte (arrows, symbols, box-drawing)
    if (c >= 0xE0 && c <= 0xEF && i+2 < src.length) {
      const [c1,c2] = [src.charCodeAt(i+1),src.charCodeAt(i+2)];
      if (c1>=0x80&&c1<=0xBF&&c2>=0x80&&c2<=0xBF) {
        result += new TextDecoder('utf-8').decode(new Uint8Array([c,c1,c2]));
        i+=3; continue;
      }
    }
    // [0xCD, x] — "+10 lead-byte shift" bug: correct char = U+00C0|(trail&0x3F)
    if (c === 0xCD && i+1 < src.length) {
      const c1 = src.charCodeAt(i+1);
      if (c1>=0x80&&c1<=0xBF) { result += String.fromCodePoint(0xC0|(c1&0x3F)); i+=2; continue; }
    }
    // Regular 2-byte sequences
    if (c >= 0xC2 && c <= 0xDF && i+1 < src.length) {
      const c1 = src.charCodeAt(i+1);
      if (c1>=0x80&&c1<=0xBF) {
        result += new TextDecoder('utf-8').decode(new Uint8Array([c,c1]));
        i+=2; continue;
      }
    }
    result += src.charAt(i); i++;
  }
  return result;
}
```

**Root cause of past corruption:** A previous fix script used `'Ã '` (with regular space)
instead of `'Ã\u00A0'` (NBSP) to fix `à`, leaving some occurrences broken. A subsequent
re-encode then shifted the lead byte from 0xC3 to 0xCD for those characters, creating
a new type of Mojibake. Always use `fixMojibake()` + `hasMojibake()` as a safety net.

---

## Achats / Fournisseurs (ajouté nov. 2026)

- **Onglet Achats** (`src/Achats.js`): 3 sections — Reçus (photos + factures courriel « à vérifier »), Fournisseurs (`src/CatalogueFournisseurs.js`), Taxes (`src/Taxes.js`).
- **Import Gmail** (`api/email-import.js`, cron `0 9 */2 * *`, protégé par `CRON_SECRET`): lit les PDF de fournisseurs (expéditeurs dans `SENDERS`), extrait totaux + lignes d'items avec Claude, crée des reçus `status: pending`, alimente le catalogue fournisseur.
  - Paramètres utiles: `?since=YYYY/MM/DD` (relecture), `?auto=1` (page qui se recharge seule), `?slow=1` (gros PDF, modèle haiku), `?rebuild=1` (efface le catalogue fournisseur, UNE fois), `?normalize=1&auto=1` (noms standards), `?days=N`.
  - Gmail connecté via `/api/google-auth` (jeton dans Redis `google_gmail_refresh_token`). Env: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CRON_SECRET`, `ANTHROPIC_API_KEY` (crédits sur la Console Anthropic, pas claude.ai).
- **Catalogue fournisseur**: Redis `plombinvoice_supplier_items_v1_<slug>` (un fichier par fournisseur) + index `plombinvoice_supplier_index_v1`. Item: `k, c (code), d (nom fournisseur), u, p (dernier prix), dt, n, h (historique 10 max), s (nom standard), sc (code catalogue Révolution), sd (description), sg (catégorie)`. Prix unitaire = total de ligne ÷ quantité.
- **Normalisation** (`api/_normalize.js`, cron quotidien `30 20 * * *`): noms standards d'après `api/_products.js` (copie des noms du catalogue; à régénérer si le catalogue de base change).
- **PDF**: relus à la demande depuis Gmail (`/api/receipts-data?pdf=<id>&n=<i>`), affichés page par page avec pdf.js (`src/PdfPages.js`).
- Limite Vercel Hobby: 12 fonctions max dans `api/` (fichiers préfixés `_` ne comptent pas) — ajouter des modes aux handlers existants plutôt que de nouveaux fichiers.
- Sécurité: voir la section « Connexion et sécurité » ci-dessous.

---

## Calendrier, heures et rappels (ajouté nov. 2026)

- **Données agenda**: `api/schedule-data.js` (Redis `plombinvoice_schedule_v1`). Actions POST: `add/update/delete`, `import` (import en masse idempotent, ignore les ids existants), `pushSubscribe`, `pushTest`. GET `?vapid=1` retourne la clé publique.
- **Import TimeTree** (fait une fois, oct. 2025 → ): via l'API web de TimeTree (cookie de session de Bibe, header `X-Timetreea`), envoi POST en `text/plain` vers l'API de l'app. Descriptions incluses. Ids `tt_<id>`.
- **Vues**: `src/AgendaList.js` (liste par jour, affiche les heures ⏱), bascule `calView` dans `App.js`. Correctif « aujourd'hui » = date locale (`toLocaleDateString('en-CA')`, pas `toISOString`).
- **Heures par rendez-vous**: `src/TimeClock.js` — boutons « Arrivé / Parti » sur chaque rendez-vous (champ timelog sur l'événement).
- **Rappels push** (iOS = app installée sur l'écran d'accueil, déjà fait sur les 2 iPhone):
  - `public/sw.js` (service worker), `public/manifest.json`, `src/ArriveAssistant.js` (bandeau de proximité + `PushToggle` + `registerSW`).
  - Clés VAPID générées une fois côté serveur, stockées dans Redis `plombinvoice_vapid_v1`; abonnements `plombinvoice_push_subs_v1`; envoyés `plombinvoice_push_sent_v1`.
  - `web-push` est ESM-only → toujours `await import('web-push')` (lazy, dans `getWp()`), sinon FUNCTION_INVOCATION_FAILED.
  - Déclencheur: **Upstash QStash** (gratuit) POST sur `/api/schedule-data?pushcheck=1`, cron `*/10 5-22 * * *` (fuseau America/New_York; étendu à 22 h 50 le 3 déc. 2026, région US de QStash). Accepte GET et POST, sans secret (idempotent, retourne seulement des compteurs). Notifie les événements du jour dont l'heure est entre −30 et +15 min, une fois par événement/jour, sauf annulé / terminé / journée entière / heure déjà saisie.
- **Google Timeline**: évalué sur l'export de Bibe (nov. 2026): ~63 % des rendez-vous détectés à ≤300 m, seulement ~27 % avec arrivée à ±30 min, durées peu fiables → **abandonné**, ne pas relancer.

## Catalogue fournisseur — garde-fou de diamètre (nov. 2026)

- Règle métier: le **premier nombre** de la description fournisseur est presque toujours le diamètre. Un match avec le catalogue Révolution est rejeté si un diamètre de tête du fournisseur est absent des diamètres du produit.
- Code: `leadSizes` / `sizeOk` dans `api/_normalize.js` (serveur) et copie client `src/sizeGuard.js`. `revalidate()` nettoie les anciens matchs (`it.v = 2` = revalidé). Filtre aussi côté client dans `useSupplierIndex` (`src/SupplierRefs.js`).
- Règle Emco/Noble: un item contenant « Q&E » est un produit **UPONOR** (expansion) → lien permis seulement vers un produit du catalogue dont le nom contient UPONOR/ProPEX/expansion (`ruleOk` dans `api/_normalize.js` et `src/sizeGuard.js`; `it.v = 3` = diamètre + règle Q&E vérifiés). Les liens faits à la main (`it.man`) ne sont jamais défaits automatiquement. **Règle W/WHA (déc. 2026)**: « W/WHA » / « WHA » = With Water Hammer Arrestor = **avec antibélier** (tous les fournisseurs). `whaOk` (dans `ruleOk`, `api/_normalize.js` + `src/sizeGuard.js`): un item W/WHA ne se relie qu'à un produit avec antibélier, et une valve « antibélier » du catalogue n'accepte que des items qui mentionnent l'antibélier. `revalidate` passe à `it.v = 4` (défait les faux liens une fois, relance la liaison des items W/WHA non reliés). Le terme est aussi un glossaire intégré (`loadRulesText`) et est expliqué dans la fiche (`explainTerms`).
- Page des écarts (`GapPage` dans `src/SupplierRefs.js`, bouton « Voir » du bandeau): sections coût trop bas / trop haut; menu « Mauvais match » (relier à un autre item / créer le bon item / retirer le lien) et « ÷ Prix pour plusieurs unités » (`it.pd` = diviseur mémorisé, appliqué aux prochaines factures dans `email-import.js`). Bouton « 📏 Prix au pied » (déc. 2026): pour les tuyaux vendus au pied, multiplie le prix par la longueur (proposée d'après le nom du produit, ex. « Longueur 12' » → 12) → `it.pm` (multiplicateur mémorisé, même action `unitFix` avec `mul` au lieu de `div`, appliqué aux prochaines factures dans `email-import.js`). Actions POST de `api/receipts-data.js`: `badMatch`, `linkMatch`, `unitFix`. **« 🚫 Ignorer le prix de <fournisseur> »** (déc. 2026): pose `it.ng` sur l'item fournisseur (action `gapIgnore` `{slug,k,on}`) → `gapOf` saute ce fournisseur et prend le suivant (alertes, bandeau, compteurs); le prix reste dans la fiche; garde l'effet sur les factures suivantes; section « 🚫 Prix ignorés » en bas de la page avec « ↩ Rétablir ».
- `src/CatalogueFournisseurs.js`: filtre/tri par diamètre, onglet 💲 Coûts (écart ≥ 5 % catalogue vs dernier prix payé) séparé en **« Coût trop bas »** (prix payé > coût catalogue) et **« Coût trop haut »** (prix payé < coût catalogue).

## Achats (compléments nov. 2026)

- `src/Achats.js`: vue Photos (galerie triée par date, `/api/receipts-data?photo=<id>&raw=1`), « ✅ Tout approuver », plage de dates personnalisée + presets (année fiscale 1er oct → 30 sept).
- Nouveau fournisseur: **Outils Pierre-Berger** (expéditeur Lcaisse2@outilspierreberger.com; les courriels arrivent à info@plomberierevolution.ca). Relecture depuis le début de l'année fiscale: `/api/email-import?since=2025/10/01&auto=1&key=<CRON_SECRET>`.
- Interface: l'affichage desktop/laptop du catalogue a été réaménagé (grille `minmax(0,1fr)`); l'iPhone était déjà correct — ne tester les changements de mise en page que sur laptop sauf demande contraire.
- Rappel sécurité: le CRON_SECRET a été partagé en clair dans une conversation → à changer dans Vercel (les anciens liens `?key=` ne marchent plus après le changement).

## Suivi par chantier (nov. 2026)

- Chantier = un rendez-vous du calendrier. Liens **manuels seulement**: `receipt.eventId` (menu « Chantier du calendrier » dans la fiche d'un reçu/brouillon, `src/Achats.js`) et `historyEntry.eventId` (menu « 🔗 Chantier du calendrier » sur chaque facture de l'onglet Historique, mobile + desktop).
- `src/JobCosts.js`: `EventSelect` (menu des rendez-vous; la liste complète n'est remplie qu'au premier toucher/clic/focus, sinon l'Historique (1 menu par liste) gelait 11 s), `refreshJobCosts()` (vide le cache), et le composant `JobCosts` affiché sous `TimeClock` : heures pointées, matériel (reçus approuvés reliés, avant taxes = subtotal ou total−tps−tvq), facturé avant taxes (`entry.subtotal`) et « facturé − matériel ». Pas de coût de main-d'œuvre ni de % de profit (non demandé). Aucune nouvelle fonction API (champs ajoutés aux `update` existants).

## Connexion et sécurité (nov. 2026)

- Le mot de passe n'est plus dans le code: `APP_PASSWORD` (variable Vercel) est vérifié côté serveur. Ne jamais écrire le mot de passe dans le code, CLAUDE.md ou une conversation.
- `api/_auth.js` (ne compte pas dans la limite de 12 fonctions): cookie de session `plomb_session` signé HMAC, HttpOnly + Secure + SameSite=Lax, valide 30 jours, partagé entre les appareils (chaque appareil se connecte une fois). La clé de signature = `AUTH_SECRET` (optionnel) ou `CRON_SECRET`, combinée à `APP_PASSWORD` → changer l'un ou l'autre déconnecte tous les appareils. Si `APP_PASSWORD` ou `CRON_SECRET` manque, tout reste **fermé** (fail-closed).
- Connexion/déconnexion/état: modes `?auth=login|logout|me` de `api/catalog-data.js` (pas de nouvelle fonction). Pause de 1 s sur mauvais mot de passe; blocage 15 min après 10 essais ratés par IP (clés `plomb_login_fail2_*` depuis le 19 déc. 2026: changer le préfixe remet les compteurs à zéro) (voir « Améliorations de fluidité »).
- `requireAuth(req, res)` protège: catalog-data, event-photos, history-data, receipts-data, report-data, schedule-data (sauf `?pushcheck=1`, public pour QStash), send-agreement, send-reminder, parse, google-auth, et `sign-agreement?eventId=` (le lien de signature du client par `token` reste public).
- `email-import` reste protégé par `CRON_SECRET` (cron Vercel + `?key=`).
- Client (`src/App.js`): état `authed` (null = vérification), `fetch` enveloppé: toute réponse 401 de `/api/` renvoie à l'écran de connexion; après connexion, rechargement de la page. Hors-ligne: accès gardé si connexion récente (< 30 jours).
- Tout nouvel endpoint `api/` doit appeler `requireAuth` (sauf s'il doit être public, comme la signature client).
- **Comptes personnels + code à 6 chiffres (déc. 2026, demande de Bibe)**: un compte par personne (3 max depuis le 19 déc. 2026: Bibe, l’associé + « Bibe Mac » pour le laptop), Redis `plomb_users_v1` = `{ [id]: {name, salt, hash (scrypt), secret (TOTP base32), lastStep, at} }`. Connexion = nom + mot de passe (`?auth=login`) puis code TOTP (`?auth=totp`, 30 s, 6 chiffres, SHA-1, ±1 pas, un code ne sert qu'une fois via `lastStep`), redemandé **aux 7 jours** (`TWO_FA_MS`). Cookie v2 = `v2.<id>.<exp 30 j>.<heure du dernier code>.<signature>`; `isAuthed` exige un code de moins de 7 jours; après 7 jours, `?auth=me` répond `need2fa` et l'écran ne demande que le code. Création de compte: nom sans compte + **ancien mot de passe commun** (`APP_PASSWORD`) tant qu'il y a < 2 comptes → `?auth=setup` (nouveau mot de passe ≥ 8, différent de l'ancien) → `?auth=setupDone` (premier code; lien `otpauth://` « Ajouter le code à mon iPhone » = app Mots de passe, QR via le module `qrcode`). Écran: `src/Login.js`; le nom du compte devient `whoAmI`. Menu du bouton 🔒 (`AccountMenu`): liste des comptes, « Réinitialiser » le compte de l'autre (téléphone perdu / mot de passe oublié; il le recrée avec l'ancien mot de passe commun), « Se déconnecter ». Secours si les deux sont bloqués: supprimer la clé Redis `plomb_users_v1` (tout le monde recrée son compte). Les anciens cookies v1 ne sont plus acceptés. Hors-ligne: accès gardé 7 jours. Champ du nom: bouton « ✕ » qui vide nom + mot de passe (Chrome sur le laptop remplissait un ancien identifiant enregistré « Plomberie Révolution »); 👁 pour afficher le mot de passe; le serveur accepte aussi le mot de passe sans espaces au début/à la fin (copier-coller); nom inconnu quand les 2 comptes existent → « Aucun compte au nom … ». **« 🔑 Changer mon mot de passe »** dans le menu 🔒 (appareil déjà connecté + code à 6 chiffres, `?auth=changePw`; un mauvais code répond 400, pas 401, pour ne pas déconnecter l'appareil). **Connexion robuste (19 déc. 2026)**: si le mot de passe ne va pas avec le nom écrit, le serveur l'essaie sur les autres comptes (le mot de passe désigne le compte; Chrome remplissait « plomberie revolution »); mot de passe nettoyé (`clean`/`pwVariants`: espaces insécables, caractères invisibles, NFC/NFD); jamais de création de compte au nom de l'entreprise (`plomberie|revolution`); messages « Mot de passe incorrect pour « X » » et « Aucun compte au nom … (comptes: …) »; champs dans un vrai `<form>` (name=username/password) pour que Chrome mette à jour l'identifiant enregistré.

## Rappels automatiques aux clients (nov. 2026)

- Interrupteur **par rendez-vous**, désactivé par défaut: `ev.autoReminder` (case « 🔔 Rappel automatique au client » dans le formulaire de rendez-vous, sous le courriel client). Courriel seulement (pas de SMS).
- Envoi: le déclencheur QStash existant (`/api/schedule-data?pushcheck=1`, toutes les 10 min de 5 h à 18 h 50) envoie, entre 17 h et 19 h (Toronto), le courriel de rappel pour les rendez-vous dont la **date de début = demain** (chantier multi-jours: la veille du premier jour), non annulés/terminés, avec courriel client. Une fois par rendez-vous+date: Redis `plombinvoice_client_reminders_sent_v1` + champ `ev.autoReminderSentAt` (affiché dans le formulaire; le client ne le renvoie jamais, géré par le serveur).
- Le courriel est construit par `sendReminderEmail` dans `api/_reminder.js` (partagé avec le bouton manuel `api/send-reminder.js`). L'envoi automatique retire `notes` (notes internes) et est toujours en français. Si Resend échoue (ex. domaine d'envoi non vérifié), rien n'est marqué envoyé et ça réessaie au prochain passage; `clientErrors` dans la réponse de pushcheck.
- Limite connue: un rendez-vous créé pour le lendemain après 19 h ne reçoit pas de rappel.

## Historique de factures (nov. 2026)

- L'onglet Historique sert à retrouver le **montant des matériaux à charger**; la vraie facturation et le suivi des paiements se font dans Sage, à l'externe. Le suivi des paiements (« impayé », ajout de paiement, « à recevoir ») a été **retiré** (ne pas le remettre). Les anciens champs `payments` restent dans les données, sans effet.

## Stock / inventaire (nov. 2026)

- Onglet **🗃️ Stock** (`src/Stock.js`): un seul stock global, Redis `plombinvoice_stock_v1` = `[{id, code?, sup?, text, qty, at}]` (code = produit du catalogue Révolution; `sup` = item fournisseur sans produit Révolution `{sl,k,name}`; sinon ligne libre). API: `api/_stock.js` via `api/catalog-data.js?stock=1` (GET liste; POST `import` (mode `replace`|`add`), `set` (qty/text), `link`, `delete`). Les lignes de même identité sont fusionnées (quantités additionnées).
- Import: l'utilisateur colle sa note d'inventaire; `parseInventory` repère les **titres de section** (bloc sans ligne commençant par un chiffre: BNQ, ABS, Fonte, Truck / Uponor 1/2…) et les ajoute en préfixe `[section]` à chaque ligne; liaison au catalogue interne par paquets de 40 lignes via `/api/parse` (3 en parallèle, 1 reprise); confiance ≥ 0,85 = auto, sinon choix parmi 3 suggestions, sans match = ligne libre « À RELIER ». « Relier à un produit » cherche dans le catalogue interne ET les items fournisseurs (un item fournisseur avec `sc` devient le produit Révolution correspondant).
- Valeur au coûtant (bas de l'onglet + sous-total par catégorie): `qty × product.cost` du catalogue Révolution, sinon dernier prix payé `sup.p` de l'item fournisseur relié; les lignes sans coût (dont « À relier ») sont exclues et comptées en avertissement. La liaison automatique à l'import ne cherche que dans le catalogue interne; les items fournisseurs se cherchent ensuite avec le bouton « 🔎 Chercher chez les fournisseurs » ou « Relier à un produit ».
- **Date du décompte**: champ date à l'import (défaut: aujourd'hui) → Redis `plombinvoice_stock_meta_v1` `{countDate}` (affiché en haut de l'onglet; en mode « Ajouter » la date existante est gardée). **Copies datées**: bouton « 📌 Enregistrer une copie datée » (date demandée, valeur et coûts unitaires **figés**, lignes incluses) → Redis `plombinvoice_stock_snapshots_v1` (30 max); consultation + export CSV (`SnapshotView`). Actions API: `snapshot`, `snapshotDelete`, `linkMany`; GET `?meta=1`, `?snapshots=1`, `?snapshot=<id>`. À faire après avoir relié les lignes (la valeur dépend des coûts connus à ce moment).
- **Recherche fournisseurs des lignes « À relier »** (`SupplierMatchModal`): présélection locale (8 candidats par ligne, score de mots) puis l'IA choisit (paquets de 15); ≥ 0,85 = pré-choisi, sinon 3 choix; appliqué via `linkMany` (un item fournisseur avec `sc` devient le produit Révolution correspondant).
- **Seuil minimum** (`it.min`, un seul chiffre par ligne, champ « min » sous le nom): sous le minimum (`qty < min`) → bordure rouge + section « 🛒 À recommander » en haut de l'onglet (alertes dans l'onglet Stock seulement, pas de pastille), avec le prix le plus bas connu et le fournisseur (`useSupplierIndex`).
- **Sortie par chantier** (`src/StockDeduct.js`, dans chaque liste de l'Historique): bouton « 🗃️ Déduire du stock » seulement si la liste est reliée à un chantier (`entry.eventId`); une seule sortie par liste (action `deduct`, refusée si déjà faite, 409); quantités plafonnées à 0 et produits manquants/insuffisants signalés; « Annuler la sortie » (`undoDeduct`) remet les quantités. Journal Redis `plombinvoice_stock_moves_v1` (500 max), GET `?moves=1`.
- **Point 3 (entrées automatiques depuis les factures fournisseurs) : ANNULÉ par Bibe pour l'instant** (30 nov. 2026). Constat si repris: les reçus ne gardent pas leurs lignes d'items (`email-import.js` les envoie au catalogue fournisseur puis les jette) → il faudrait stocker les lignes sur le reçu et relire les PDF depuis la date du décompte; décisions prises avant l'annulation: entrer au stock à l'**approbation** de la facture, seulement les factures **postérieures à la date du décompte**.

## Modèles Claude utilisés (nov. 2026)

- `claude-sonnet-4-5` a été **retiré le 30 nov. 2026** (erreur 404 « model not found ») → remplacé partout par `claude-sonnet-5-5` (lecture des notes dans `App.js`, reçus dans `Achats.js`, import Gmail/PDF et normalisation dans `api/email-import.js` / `api/_normalize.js`, import du stock dans `Stock.js`). Mode lent de l'import Gmail: `claude-haiku-4-5-20251001`. Vérifier les dates de retrait sur https://platform.claude.com/docs/en/about-claude/model-deprecations avant de réutiliser un modèle.

## Notifications de changement d'horaire (déc. 2026)

- **Identité par appareil** (`src/Identity.js`): le mot de passe est partagé, donc chaque appareil choisit son nom une fois (« Bibe » ou prénom de l'associé, `localStorage.whoAmI`; écran `WhoPrompt` au premier usage, « changer » dans la ligne `WhoBadge` sous le bouton de rappels). `syncPushWho()` renvoie l'abonnement push avec le nom (`who`) à chaque ouverture. `getWho()` est envoyé en `by` avec chaque add/update/delete de l'horaire.
- **Serveur** (`api/schedule-data.js` + `api/_schedule-changes.js`): `recordChange()` écrit le journal et envoie un push à tous les abonnements **sauf ceux de l'auteur** (`who` comparé sans casse; appareils sans nom reçoivent tout). Notifie seulement: ajout (nouvel id, pas `silent`), changement de date/fin/heure/journée entière, adresse, statut, suppression. **Jamais** pour les notes, les heures pointées (Arrivé/Parti) ni les resynchronisations (`silent:true` dans `syncSchedule`). Tag `chg-<id>` (une nouvelle alerte remplace la précédente du même rendez-vous); clic → `/?open=<id>` (géré dans `ArriveAssistant`).
- **Chevauchements**: `findOverlaps` (même jour + plages d'heures qui se recoupent, durée par défaut 1 h; rendez-vous sans heure, annulés et complétés ignorés). Copies identiques: `api/_schedule-changes.js` (serveur, ajoute « ⚠️ Ça chevauche » à la notification) et `src/overlap.js` (client, bandeau orange dans `EventFormModal`, bouton « ⚠️ Enregistrer quand même »; ne bloque jamais).
- **Journal**: Redis `plombinvoice_schedule_log_v1` (300 max, récent d'abord), GET `/api/schedule-data?log=1`; vue « 🕘 Journal » (`src/ScheduleLog.js`) à côté de Grille/Liste dans l'onglet Agenda.

## Rappel de départ (déc. 2026)

- Suivi GPS automatique **écarté** (iPhone: une page web ne lit pas la position écran verrouillé; Timeline déjà abandonné; la seule vraie solution = app native, jugée trop lourde). À la place: bouton « Arrivé » + notification de départ.
- Serveur (`pushcheck` de `api/schedule-data.js`, même déclencheur QStash): si un rendez-vous du jour est pointé « Arrivé » sans « Parti », que l'heure de fin prévue (heure + durée, 1 h si absente) est passée ET que l'arrivée date de ≥ 30 min, envoie « Tu as quitté [titre]? » (une fois par rendez-vous+jour, clé `end:<id>:<date>` dans `plombinvoice_push_sent_v1`). Ignore les pointages d'un autre jour. Envoyé seulement à l'appareil de la personne qui a pointé (`timeLog[].w` = `getWho()`; sans `w`: tous les appareils).
- Clic → `/?leave=<id>` → carte « Parti » dans `ArriveAssistant` (`onLeave` = `leaveAt` dans `App.js`: ferme le pointage puis ouvre les notes comme le bouton Parti). L'heure « Parti » enregistrée = le moment du clic.
- Le déclencheur tourne de 5 h à 22 h 50 (rappel de départ possible le soir).

## Finances (déc. 2026)

- **Dépôt public**: ne JAMAIS y mettre de données financières (relevés, clients, montants). Les données vivent seulement dans Redis.
- Onglet **💰 Finances** (`src/Finances.js`, calculs purs dans `src/financeCalc.js`): mois en bref (vs mois précédent / an passé), alertes (seuils dans `TH` de financeCalc.js), graphique 12 mois, trésorerie, TPS/TVQ estimées (remises trimestrielles), sorties habituelles.
- Serveur: `api/_finance.js` via `api/catalog-data.js?fin=1` (requireAuth, maxDuration 60). Redis: `plombinvoice_fin_sales_v1`, `_fin_bank_v1`, `_fin_visa_v1`, `_fin_meta_v1` (formats compacts, voir l'en-tête du fichier). Catégories recalculées à la lecture (`catBank`, `catVisa`): changer une règle corrige tout l'historique.
- Actions POST: `statement` (PDF base64 chèques ou Visa, lu par Claude, fusion sans doublons), `salesSync` (courriels Sage `from:sbc.sage.com subject:Facture` de la boîte service.plomberierevolution@gmail.com, jeton `google_gmail_refresh_token_ventes`, autoriser via `/api/google-auth?account=ventes`), `seed` (chargement d'historique), `clear` (confirm: 'EFFACER').
- Rappel push le 2 du mois (puis le 7 si relevés manquants) dans `pushcheck` (`financeReminder`); clic → `/?tab=finances`.
- **Période de plusieurs mois (déc. 2026, demande de Bibe)**: bascule « 📅 Un mois / 🗓️ Une période » en haut de l'onglet; menus De / à + raccourcis (année fiscale en cours, précédente, 12 derniers mois). `sumPeriod` / `periodKeys` dans `financeCalc.js` additionnent les mois de `buildMonths` (aucun appel API de plus): tuiles (ventes, résultat, main-d'œuvre, matériel, encaissé, dépenses + moyennes par mois), « Où va l'argent » avec %, mois par mois (toucher = ouvre ce mois), avertissement des mois sans relevé. Choix gardé dans `localStorage` (`finMode/finFrom/finTo`).
- **Heures facturées par plombier par semaine (déc. 2026, demande de Bibe)**: tuile dans les vues mois et période + ligne sous chaque mois (`hPerWeek`, `weeksOf`, `PLOMBIERS = 2`, `HEURES_PAYEES = 40` dans `financeCalc.js`) = heures-plombier facturées (`m.hrs`) ÷ 2 ÷ semaines (mois en cours: jours écoulés). Rouge < 70 % des 40 h payées, orange < 85 %. Constat oct. 2025–oct. 2026: ≈ 21 h/sem. par plombier pour 40 h payées.
- Règles: dépenses = chèques + lignes Visa avant taxes; paiements Visa, avances de marge, prêt et remises de taxes ne sont PAS des dépenses; paie = virements EOP + Interac Francis Godin (à confirmer avec les comptables).

## Heures manuelles et suivi « À facturer » (déc. 2026)

- Champs sur chaque rendez-vous (via `update`, aucune nouvelle fonction API; jamais de notification): `hoursManual` (heures travaillées saisies à la main, **remplacent** le pointage Arrivé/Parti dans `workedMs`; `loggedMs` = pointage seul) et `invoiced` / `invoicedAt` (case « 🧾 Facture envoyée (Sage) »), `noInvoice` (« 🚫 Non facturable »: sort le rendez-vous de la liste À facturer; réversible par la case dans la fiche). UI dans `src/TimeClock.js` (donc fiche de chaque rendez-vous, mobile + bureau).
- **Plusieurs entrées d'heures (déc. 2026)**: « ➕ Ajouter des heures » (date + heures) → `ev.hoursLog = [{id, d, h, w}]`, liste avec ✕ pour retirer. Elles **s'additionnent** au reste: `workedMs` = (`hoursManual` ancien champ s'il existe, sinon pointage Arrivé/Parti) + somme de `hoursLog`. Le champ unique « Heures travaillées » a été remplacé; un ancien `hoursManual` s'affiche comme « Heures saisies » (retirable). `hasHours(ev)` (TimeClock.js) sert à À facturer et à la liste de l'Agenda.
- **Ajout manuel**: case « 📋 À facturer (ajouter à la liste) » dans `TimeClock` (champ `ev.toInvoice`, masquée si déjà facturé; cocher décoche « Non facturable »): le rendez-vous apparaît dans la liste quelle que soit sa date/son statut (sauf annulé, facturé ou non facturable). `src/ToInvoice.js`: carte « 🧾 À facturer (N) » en haut de l'onglet Agenda = rendez-vous non annulés, non facturés, des 90 derniers jours, terminés (`status: completed`) ou avec des heures; bouton « ✓ Facturé » rapide. **Bouton « 📋 Copier pour Sage »** sur chaque ligne (`sageText` dans `src/ToInvoice.js`, prop `history={listHistory}`): copie client/titre/adresse, date, heures (décimales, virgule) et matériel à charger avant taxes (somme des `subtotal` des listes reliées, `materialOf`), sans espace ni $ dans les nombres. Repli `execCommand` pour iPhone. `AgendaList` affiche les heures (manuelles incluses) et « 🧾 Facturé ». `JobCosts` utilise `workedMs`, donc les heures manuelles y comptent.

## Rappels personnalisés par rendez-vous (déc. 2026)

- Champs sur chaque rendez-vous (via add/update, jamais de notification de changement): `myRem` (tableau parmi `eve` = veille 17 h, `morning` = jour même 7 h, `h2` / `h1` = 2 h / 1 h avant; absent = `DEFAULT_REM` = `['eve']`) et un message libre `memoText` + `memoDate` + `memoTime`. UI: bloc « 🔔 Mes rappels » dans le formulaire de rendez-vous (`App.js`, sous le rappel client).
- Serveur: dans `pushcheck` de `api/schedule-data.js` (même déclencheur QStash, 5 h à 18 h 50): envoie aux **deux appareils** quand l'échéance est passée depuis ≤ 60 min, une seule fois (clé `rem:<id>:<date>:<type>` dans `plombinvoice_push_sent_v1`, 800 max). Ignore annulés/terminés; `h1`/`h2` exigent une heure. Un rappel dont l'heure tombe hors de 5 h–22 h 30 ne part jamais. Clic → `/?open=<id>`. Le rappel « 30 min avant / Arrivé » existant reste inchangé.

## Catalogue fournisseur → catalogue interne (déc. 2026)

- `src/SupplierToCatalog.js`: **Fonction 1** `AddToCatalogModal` = bouton « ➕ Ajouter à mon catalogue » sur chaque item fournisseur sans `sc` (modes Par fournisseur, Comparer, Home Depot de `CatalogueFournisseurs.js`); fiche à confirmer (nom `it.s || it.d`, dimension via `dimFromDesc`, coût = dernier prix payé `it.p`, catégorie = `it.sg` si elle existe sinon « NOUVEAUX ITEMS »). Crée via `createProductFromSupplier` (App.js, prix de vente = marge de la catégorie) puis relie l'item (`linkMatch` de `api/receipts-data.js`).
- **Fonction 2** `SupplierSuggest` + `useAllSupplierItems`: dans la liste « items à confirmer » d'une facture (mobile + bureau), 3 propositions du catalogue fournisseur (`suggestFromSuppliers`: mots en commun ≥ 50 % + même diamètre de tête); un clic ajoute le produit déjà au catalogue (`it.sc`) ou en crée un (confirmation) puis l'ajoute à la facture (`confirmReviewItem(id, code, newProduct)`). Les items **sans aucun match** ne sont plus ignorés en silence: ils apparaissent aussi dans la liste à confirmer.

## Ajouter une liste de matériel à un rendez-vous (déc. 2026)

- Écran de la liste (onglet Facture, mobile + bureau): bouton « 📅 Ajouter au rendez-vous » (`src/LinkToEvent.js`, recherche client/adresse/date, rendez-vous les plus proches d'aujourd'hui d'abord). Pose `entry.eventId` (même champ que le menu de l'Historique) via `linkInvoiceToEvent` dans `App.js`: met à jour la dernière sauvegarde de la liste (`invoiceEntryId`) ou, si elle n'est pas encore sauvegardée, la sauvegarde déjà reliée. Copie client + adresse du rendez-vous seulement s'ils sont vides. « Retirer » = `eventId: ''`. Nouvelle liste / nouvelle facture réinitialise `invoiceEventId` / `invoiceEntryId`.
- `JobCosts` (fiche du rendez-vous): la tuile s'appelle maintenant « Matériel à charger (N listes, avant taxes) » (= somme des `subtotal` des listes reliées) et la ligne « À charger − matériel acheté ».
- **Sauvegarde automatique (déc. 2026)**: une liste reliée à un rendez-vous (`invoiceEventId`) est sauvegardée/mise à jour toute seule dans l'historique 1,5 s après chaque changement (effet dans `App.js`, près de `newListForEvent`); `JobCosts` reçoit `history={listHistory}` (copie locale, toujours à jour). « ➕ Nouvelle liste de matériel » ne demande plus de confirmation si la liste en cours est identique à sa sauvegarde (`currentListIsSaved`).
- **Doublons**: un effet dans `App.js` supprime automatiquement les listes d'un même rendez-vous au contenu identique (même `eventId`, client, marge, items); garde celle déjà déduite du stock (move `ref`), sinon la plus ancienne. `handleSaveInvoice` met à jour la liste déjà sauvegardée (`invoiceEntryId`) au lieu d'en créer une 2e. `deleteFromHistory` utilise une mise à jour fonctionnelle (suppressions en rafale).
- **Rouvrir une liste depuis le rendez-vous**: `JobCosts` (prop `onOpenList`) affiche chaque liste reliée (date, nb d'items, sous-total) avec « ↩ Ouvrir / modifier » → `openListFromEvent` (App.js) recharge items, client, description, n° et marge dans l'onglet Facture (adresse = celle du rendez-vous) et pose `invoiceEditId`. Tant que `invoiceEditId` est posé, le bouton devient « 💾 Mettre à jour la liste » et met à jour la **même** entrée d'historique (`updatedAt`), sans doublon. Réinitialisé par une nouvelle liste / « Nouvelle facture ». Le bouton « ↩ Charger » de l'Historique n'a pas changé (il crée une nouvelle sauvegarde).

## Grille du mois sur téléphone: titres (déc. 2026)

- Grille mobile de l'Agenda (`App.js`, bloc « Grille calendrier »): chaque jour affiche le **titre** des rendez-vous comme TimeTree (plus de points/traits). Rendez-vous de plusieurs jours = barre pleine avec le titre au premier jour de chaque semaine (déborde sur les jours suivants de la barre); rendez-vous d'un jour = pastille teintée (couleur de statut), titre coupé sans « … »; barré si annulé. 4 lignes max par jour puis « +N ». Le bureau affichait déjà les titres (inchangé).

## Google Cloud / OAuth Gmail (déc. 2026)

- Projet Google Cloud `plomberie-facturation` (compte info@plomberierevolution.ca): écran de consentement **Externe, En production** (nécessaire pour connecter la boîte gmail.com des ventes et pour que les jetons n'expirent pas après 7 jours). Branding: nom « Plomberie Révolution Facturation », accueil `https://plumbing-invoice.vercel.app`, confidentialité `/confidentialite.html` (`public/confidentialite.html`). Avertissement « application non validée » = normal (Avancé → Accéder à…).

## Améliorations de fluidité (déc. 2026)

- **Démarrage**: `Achats`, `Stock` et `Finances` sont chargés à la demande (`React.lazy` + `Suspense` dans `App.js`).
- **Sécurité connexion**: `handleAuth(req, res, redis)` bloque 15 min après 5 mauvais mots de passe par IP (30 au total), Redis `plomb_login_fail_ip_*` / `plomb_login_fail_all`; `robots.txt` Disallow + `noindex` (meta + en-tête `X-Robots-Tag` dans `vercel.json`). Dépôt GitHub à passer en privé (réglage à faire par Bibe).
- **Impression iPhone**: sur iOS, `printInvoice` ouvre la facture dans un onglet (blob) avec un bouton « Imprimer / PDF » (l'impression par iframe est ignorée sur iPhone).
- **Liste ↔ rendez-vous**: bouton « ➕ Nouvelle liste de matériel » dans la fiche du rendez-vous (`newListForEvent`, `pendingLinkRef`: la prochaine analyse de notes y est reliée d'office, valide 2 h); sauvegarde d'une liste sans rendez-vous → relie d'office s'il n'y a qu'**un** rendez-vous (-7/+14 jours) au même client (`autoMatchEvent`).
- **Historique « ↩ Charger »** met maintenant à jour la même entrée (`invoiceEditId`); « 📄 Enregistrer comme nouvelle copie » (`saveAsNewCopy`) pour repartir d'un modèle.
- **Carte « ☀️ Aujourd'hui »** (`src/TodayCard.js`, haut de l'Agenda): rendez-vous du jour + bouton « articles à recommander » (stock sous le minimum, vers l'onglet Stock).
- **Brouillon automatique**: la liste en cours (articles, client, adresse, description, marge, liens) est gardée dans `localStorage.invoiceDraft_v1` et restaurée au démarrage; effacée quand la liste devient vide (« Nouvelle facture »).

## Catalogue unifié (déc. 2026)

- Onglet **Catalogue**: boutons de section « 🔎 Tout / 📦 Mon catalogue / 🏭 Fournisseurs » (`src/CatalogSections.js`, état `catSection` dans `App.js`). En « Tout », une recherche affiche la liste interne puis un groupe « 🏭 Fournisseurs (N) » (`searchSupplierRows`, recherche par mots sans accents, 15 max + « Voir tout dans Fournisseurs »). En « Fournisseurs », `CatalogueFournisseurs` utilise la même recherche (props `qExt` / `onQExt`).
- Le catalogue fournisseur n'est **plus dans Achats** (sections: Reçus, Taxes, À payer). La recherche interne est aussi par mots sans accents (`hasAllWords`).
- Piège: dans `App.js`, le JSX qui utilise `C` doit être créé dans des fonctions (`catToggle()`, `fournCat()`, `supGroup()`), sinon erreur « Cannot access before initialization ».

## Traducteur de termes fournisseurs (déc. 2026)

- Achats → section **🔤 Termes** (`src/Traducteur.js`): « À clarifier » = items fournisseurs non reliés (`!it.sc`, `!it.ig`), triés par fréquence; « Expliquer » (mots cliquables → terme, explication, portée **ce fournisseur** par défaut ou **tous**) , « ✓ Bonne réponse » (nom de l'IA confirmé, `it.ig` + `it.ok`) ou « Pas dans mon catalogue » (`it.ig`). « Mes règles » = liste/suppression.
- Redis `plombinvoice_translator_v1` = `[{id, t, m, sl ('*' = tous), at}]`. API dans `api/receipts-data.js`: GET `?translator=1`, POST `trAdd` (remet à zéro `s`/`rm` des items non reliés qui contiennent le terme, sans toucher les liens manuels), `trDelete`, `trIgnore`.
- `api/_normalize.js`: `loadRulesText` ajoute un **glossaire** aux prompts `askClaude` et `askMatches` (chaque item porte `f` = nom du fournisseur; règle fournisseur = seulement ce fournisseur, règle « tous » = partout). Les items remis à zéro sont relus au prochain passage (cron quotidien ou `?normalize=1&auto=1`). L'import Gmail ne reçoit pas le glossaire (seulement la normalisation).

## États de compte → « À payer » (déc. 2026)

- Règle de Bibe: une facture (reçu `source: email`, approuvé, non payé) qui **ne figure plus** sur l'état de compte du fournisseur est payée; si elle y figure encore, elle reste due.
- **Format réel des relevés (vu dans Gmail le 3 déc. 2026)**: Emco et Noble envoient par un service de documents automatique (sujet « … Your Statement Is Attached », PDF nommé `<compte>_<AAAAMMJJ>_….pdf`, le 2–3 du mois; le solde est dans le sujet). Le relevé arrêté au 30 nov. liste seulement les factures encore dues (N° de facture, montant), avec des dates en **MM/JJ/AA** (américain). Un fournisseur peut avoir plusieurs numéros de compte. Main: « État de compte / Account Statement » (JJ/MM/AAAA). Sutton: « ETAT DE COMPTE SUTTON ». Deschênes: télécopies (sujet `DFL-STM:…`, PDF `F….PDF`). Wolseley: courriel « Invoice is Available » avec `STATEMENTS_<date>`. Des « états de compte » d'autres entreprises (comptes clients, recouvrement) existent dans la boîte: aucun reçu correspondant, donc sans effet. **Ne jamais écrire de numéros de compte ni de noms dans ce fichier (dépôt public).**
- `api/_statements.js` (pas une nouvelle fonction): Gmail `STMT_Q` (PDF, 45 jours, sujet/nom de fichier état de compte / statement / relevé / DFL-STM / STATEMENTS_, **sans restriction d'expéditeur**) → `statementsRead` (Claude lit un relevé: `supplier`, `account`, `statementDate` imprimée, `openInvoices`, `balanceTotal`, `complete`) → `compareAll`. Garde-fous: relevé complet, solde cohérent (±5 %), facture datée ≤ date du relevé, le relevé le plus récent par compte, plusieurs comptes d'un fournisseur regroupés (si un autre compte n'a pas de relevé à moins de 10 jours → fournisseur ignoré), « encore due » si le numéro correspond (même partiel) OU si un montant identique figure au relevé. Payée = `paid`, `paidDate` = date du relevé, `paidBy: 'statement'`.
- Manuel: carte « 📑 États de compte » dans Achats → À payer (`StatementCheck`, `src/APayer.js`): « 🔍 Vérifier maintenant » lit un courriel à la fois (POST `statementsCheck`), puis `statementsCompare` → aperçu par fournisseur; « Marquer N facture(s) payée(s) » (`statementsApply`). Rien n'est changé avant ce clic. `receipts-data.js` a maxDuration 60 (vercel.json).
- Automatique: `api/email-import.js` (cron `?normalize=1&chain=1`, 1er passage): le **4 de chaque mois** (Toronto; choix de Bibe, les relevés arrivent le 2–3), reprise les jours 5 à 7 si non terminé, `runStatementsAuto` applique directement (une fois par mois, Redis `plombinvoice_statements_cron_<AAAA-MM>`; courriels traités `plombinvoice_statements_done_v1`; rapport `plombinvoice_statements_last_v1`, GET `?statements=1`). Test: `/api/email-import?normalize=1&chain=1&statements=force&key=<CRON_SECRET>`. Les relevés du mois M (arrêtés à la fin de M-1) sont donc déjà arrivés au passage du 4.

## Palmarès des items vendus (déc. 2026)

- **Marges par catégorie** (onglet Marges): curseurs pour **toutes** les catégories de `CAT_COLORS`, avec « = coût + X % » sous chaque marge. **Changer une marge recalcule les prix** (1,2 s après le dernier mouvement du curseur, `saveCategoryMargins` → `staleProducts` + `applyPrices` dans `App.js`): prix de vente = coût ÷ (1 − marge) pour chaque produit de la catégorie **sans marge individuelle** (`overrideMargin`), base `PRODUCTS` incluse → `customProducts` + serveur (action POST `saveMany` de `api/catalog-data.js`) + liste ouverte. Les listes déjà sauvegardées ne changent pas. Bandeau « ⚠️ N produit(s) ne suivent pas la marge » + bouton « 🔄 Appliquer les marges à tout le catalogue » (confirmation). Marges **partagées** entre les appareils: Redis `plombinvoice_margins_v1` (`/api/catalog-data?margins=1`, GET/POST), relues avec `syncCatalog` (copie locale `localStorage.categoryMargins`).

- Onglet **Marges** (mobile + bureau), sous les marges par catégorie: `src/Palmares.js` (`buildPalmares`, `simGain`). Calculé dans le navigateur à partir de `listHistory` (aucune donnée dans le dépôt, aucune API): ventes avant taxes = `qty × product.sell × (1 + margeBonus)`, coût = `qty × product.cost` (coûts du catalogue au moment de la sauvegarde, pas les prix payés). Les copies identiques d'une liste (même client + chantier + items) ne comptent qu'une fois. Tri (ventes / marge $ / quantité / nb de listes), filtre catégorie, Top 10/20/50/100, simulateur « +X points de marge » (nouveau prix = coût ÷ (1 − marge), mêmes quantités). Constat du 6 déc. 2026: FINITION à 15 % vs 30 % ailleurs (la valve antibélier UPONOR 1/2 x 3/8, #1 des ventes, est en FINITION).

## Essai: identification par recherche web (déc. 2026)

- Achats → 🔤 Termes → bouton « 🌐 Essai: chercher sur le web (20 items) »: pour chaque item non relié, `api/_webid.js` (`webIdentify`) appelle Claude avec l'outil de recherche web d'Anthropic (`web_search_20250305`, 3 recherches max, catalogue Révolution en contexte pour proposer un lien), puis lit l'image principale (`og:image`) de la page source trouvée (souvent vide: sites en JavaScript).
- Résultat gardé sur l'item: `it.wr = {n nom, d description, g catégorie, m code catalogue|null, mn nom catalogue, c confiance 0-1, u page source, i image, s sources[]}`. Rien n'est relié avant « ✓ Accepter » (`webDecide`: relie à `it.sc` si `m`, sinon pose `it.s/sd/sg`, `ig`, `ok`; garde `it.img` et `it.src`). « ✗ Rejeter » pose `it.wx` (ne pas relancer). Actions POST de `api/receipts-data.js`: `webId`, `webDecide`.
- Si l'essai est concluant: relancer en arrière-plan sur tous les items (cron/chaîne comme `normalize&auto=1`) et décider du stockage durable des images (Redis ne convient pas).
- Bouton « ✓ Accepter tous ceux à 55 % et plus » (Termes): action `webAcceptMin` (`webDecideMin` dans `api/_webid.js`; aperçu `dry:true` puis confirmation). La liste « À clarifier » met les items avec résultat web d'abord, du moins confiant au plus confiant. Premier passage complet du 6 déc. 2026: 367 items cherchés (235 ≥ 85 %, 35 reliés au catalogue, ~35 % avec image).
- « ✏️ Renommer » sur chaque résultat web: nom écrit à la main (`webDecide` avec `name`), sans lien automatique au catalogue.
- Chaque carte de « À clarifier » affiche « 📄 Voir la facture N° (date) » (jusqu'à 3, d'après `it.h[3]` = n° de facture, relié au reçu par fournisseur + n°; même PDF que le catalogue fournisseur, via `EmailPdfs`).

## Fenêtre du jour dans l'Agenda (déc. 2026)

- Mobile, vue Grille: toucher un jour ouvre une **feuille du bas** (`src/DayModal.js`, z-index 150, sous `EventFormModal` à 200): date en français, nombre de rendez-vous, ‹ › jour précédent/suivant (`shiftDay` dans `App.js`), ✕ fermer (aussi toucher à côté ou Échap), « + Ajouter un rendez-vous » à la date du jour; le contenu (cartes de rendez-vous) est le JSX d'avant, inchangé. Rendez-vous triés: journée entière d'abord, puis par heure. Bureau inchangé (panneau latéral permanent).

## Types de rendez-vous et bouton Actualiser (déc. 2026)

- **Type de rendez-vous** (`ev.type`, via add/update): liste dans `src/evTypes.js` (`EV_TYPES`, liste par défaut proposée par Claude: Service/réparation, Installation, Fond de terre, Rough, Finition, Soumission/visite, Urgence, Autre — **modifier ce seul fichier** pour changer noms/couleurs). Choix par pastilles dans le formulaire de rendez-vous (re-toucher = enlever). Couleur de la grille (mobile + bureau), des cartes et de la liste = couleur du type (`evColor`); **sans type, couleur du statut comme avant**. Le statut reste en badge (carte) et texte (liste); annulé = barré / atténué. Légende sous la grille (`EvLegend`). Pas de notification de changement pour le type.
- **Achats → Reçus → « 📧 Actualiser (courriel) »** (`refreshMail` dans `src/Achats.js`): appelle `/api/email-import?days=14` en boucle (max 12) tant qu'il reste des factures, puis quelques passages `?normalize=1`, puis recharge les reçus. `api/email-import.js` accepte maintenant aussi la **session de l'app** (`isAuthed`) en plus de `CRON_SECRET`.

- **Supprimer une liste depuis le rendez-vous** (déc. 2026): bouton 🗑️ à côté de « ↩ Ouvrir / modifier » dans `JobCosts` (prop `onDeleteList` = `deleteListFromEvent` dans `App.js`): confirmation, puis `deleteFromHistory` (local + serveur). Si la liste est celle ouverte dans l'onglet Facture, elle est détachée (`invoiceEntryId/EditId/EventId`) pour que la sauvegarde automatique ne la recrée pas. Ne touche pas au stock: si la liste avait été « déduite du stock », annuler la sortie avant (Historique).

## Alertes ‼️ matériel important par rendez-vous (déc. 2026)

- Champs sur chaque rendez-vous (via update, **jamais de notification de changement d'horaire**): `matAlerts` = `[{id, text, done}]` (done = « chargé » dans le camion) et `matRem` (tableau parmi `eve` = veille 17 h, `morning` = jour même 7 h, `h2` / `h1` = 2 h / 1 h avant; absent = `['eve']`; vide = aucune notification).
- UI: `src/MatAlerts.js` (bloc « ‼️ Matériel important » dans la fiche du rendez-vous, mobile + bureau, au-dessus de `TimeClock`; ajouter / cocher « chargé » / ✕ supprimer; pastilles « 🔔 Me rappeler » visibles seulement s'il reste une alerte non chargée). Marqueur « ‼️ » devant le titre dans la grille (mobile + bureau), la liste (`AgendaList`) et la carte « Aujourd'hui » (qui affiche aussi le texte des alertes non chargées) tant qu'une alerte n'est pas cochée.
- Push: `pushcheck` de `api/schedule-data.js`, dans la boucle des rappels personnalisés (clé `rem:<id>:<date>:mat:<type>`, une fois, aux **deux** appareils, dans l'heure qui suit l'échéance). Titre « ‼️ À charger — … », corps = les alertes non chargées. Aucune notification si tout est coché; alerte ajoutée après l'heure d'échéance = pas de rappel pour ce créneau.

## Économies possibles / prix fournisseurs à vérifier (déc. 2026)

- Catalogue → Fournisseurs → onglet **💸 Économies** (`CatalogueFournisseurs.js`, calcul dans `src/savings.js` → `findSavings`): pour chaque produit relié (`it.sc`), dernier achat de chaque fournisseur (12 mois max). Un achat des **6 derniers mois** est signalé s'il est **≥ 10 %** plus cher que le meilleur prix d'un autre fournisseur OU que le coût du catalogue. Estimation = (prix − référence) × quantité du dernier achat (`it.h[0][2]`); référence = l'autre fournisseur, sinon le coût du catalogue. Écart ≥ 4× = section « À vérifier » (probable autre unité), exclu des totaux et du push.
- **Push quotidien** (`api/_savings.js` → `savingsAlert`, appelé par `pushcheck` de `api/schedule-data.js`, une fois par jour dès 8 h): nouveaux achats trop chers vs **autres fournisseurs seulement** (le serveur n'a pas les coûts du catalogue: `api/_products.js` = noms seulement). Redis `plombinvoice_savings_meta_v1` `{day, seen[]}`; le tout premier passage mémorise l'existant sans notifier. Clic → `/?tab=catalog&mode=econ`.
- `src/savings.js` et `api/_savings.js` sont des **copies**: garder synchronisées. Seuils: `SAV_PCT`, `SAV_RECENT_DAYS`, `SAV_REF_DAYS`, `SAV_SUSPECT`.

## Tableau comparatif des prix fournisseurs (déc. 2026)

- Catalogue → Fournisseurs → **📊 Tableau** (`src/PriceTable.js`, `buildPriceTable`): demande de Bibe pour une rencontre avec un fournisseur. Lignes = produits du catalogue (`it.sc`) achetés chez ≥ 2 fournisseurs (12 mois); colonnes = fournisseurs; case = dernier prix payé (vert = moins cher, rouge = plus cher). « Fournisseur à rencontrer » = sa colonne en premier, colonne « Écart » vs le meilleur prix des autres, résumé (plus cher sur N, moyenne +X %), case « Seulement les produits où il est plus cher ». Écart ≥ 4× = « unité à vérifier », exclu du résumé. Recherche = barre partagée du Catalogue; « ⬇️ Exporter (Excel) » = CSV `;` (UTF-8 BOM). Aucun appel API de plus (mêmes `allItems` que « Comparer »).

## Items d'une facture avec comparaison de prix (déc. 2026)

- Achats → fiche d'un reçu (factures courriel seulement): bloc « 🏭 Items de la facture (N) » (`src/InvoiceItems.js`, liste défilante 380 px). Les lignes viennent du catalogue fournisseur: items du même fournisseur dont l'historique `it.h` contient le **n° de facture** du reçu (`h[3]`; `h` garde 10 achats max, donc une vieille facture peut manquer des lignes). Par ligne: prix payé × qté, variation vs achat précédent (≥ 3 %), coût du catalogue, dernier prix de chaque autre fournisseur (12 mois, même `sc`, mêmes garde-fous diamètre/Q&E). ⚠️ si ≥ 10 % plus cher (`SAV_PCT`), ✅ si ≥ 10 % moins cher. Aucun changement d'API; cache de 2 min des fichiers fournisseurs. `catalog` est passé de `Achats` à `ReceiptDetail`.

## Import courriel: verrou et doublons (déc. 2026)

- `api/email-import.js`: un **verrou Redis** `plombinvoice_import_lock_v1` (nx, 120 s) empêche deux imports en même temps (cron + bouton « Actualiser »); un 2e appel reçoit `{busy:true}` (le bouton affiche « déjà en cours »). L'écriture des reçus relit l'index et **ignore un reçu déjà présent (même courriel + n° de facture + total)**: l'id d'un reçu courriel change à chaque lecture (fin de l'id de pièce jointe Gmail), d'où 15 reçus en double nov.–déc. 2026.
- `api/receipts-data.js` POST `{action:'dedupe', dry?:true}`: retire les reçus enregistrés en double (même courriel + n° de facture + total), garde la meilleure copie; `dry:true` = aperçu.
- Diagnostic: `/api/email-import?diag=<mot d'expéditeur>&days=N` (session de l'app) liste les courriels trouvés, pièces jointes, « done » et reçus créés. Constat Deschênes (9 déc. 2026): leurs factures sont bien importées; les courriels « Confirmation commande » (avant la facture) et « DFL-STM » (état de compte) ne créent pas de reçu, c'est normal.

## Liste « à commander » partagée (déc. 2026)

- Carte « 🛒 À commander (N) » en haut de l'onglet Agenda (`src/OrderList.js`, sous « Aujourd'hui », mobile + bureau; repliable, état dans `localStorage.orderListOpen`). Redis `plombinvoice_order_list_v1` = `[{id, text, qty, sup, by, at, ordered, orderedBy, orderedAt, np}]`; fournisseur = texte libre avec suggestions (`SUPPLIERS` dans OrderList.js).
- API (aucune nouvelle fonction): `api/schedule-data.js`, GET `?orders=1`; POST `orderAdd`, `orderToggle` (commandé: barre la ligne, note qui l'a fait, descend en bas), `orderEdit` (bouton ✏️ sur chaque ligne: qté, item, fournisseur modifiables sur place), `orderDelete`, `orderClear` (vide les commandés), `orderNotify`. Le client relit la liste toutes les ~10 s (écran visible) et fait des mises à jour optimistes.
- **Une seule notification par lot**: `orderAdd` pose `np:true` sans envoyer; le client envoie `orderNotify` 15 s après le dernier ajout (ou dès que l'app passe en arrière-plan / se ferme) → un seul push « N articles ajoutés par X: … » à l'autre personne (`notifyOrders`, auteur exclu). Filet de sécurité: `pushcheck` envoie les `np` vieux de ≥ 3 min. Clic → `/?tab=schedule&orders=1`.


## Adresse des travaux: autocomplétion (déc. 2026)

- `src/AddressInput.js`: Photon (photon.komoot.io) avec délai max 5 s; s'il est lent, en panne ou ne trouve rien → repli Nominatim (`formatNominatim`, boîte Montréal, 8 s). Seule la dernière recherche éteint « recherche… » (avant: la recherche annulée l'éteignait). Message « Aucune adresse trouvée » / « Recherche indisponible » au lieu de rien. Le serveur public Photon a été très lent (~40 s) vers le 9 déc. 2026.

## Analyse des notes: confirmer avant la liste (déc. 2026)

- Tant que `pendingReview` (items « à confirmer » après l'analyse) n'est pas vide, on reste sur l'onglet Notes: un effet dans `App.js` renvoie `tab === 'invoice'` vers `'parse'` (onglet Liste touché, etc.) et affiche `reviewNag`. Les boutons « Voir la liste / Voir la facture → » (qui jetaient les items non confirmés) sont remplacés par un rappel. La liste s'ouvre seule quand le dernier item est confirmé ou ignoré (`confirmReviewItem` / `skipReviewItem`). `confirmReviewItem`/`skipReviewItem` lisent `pendingReviewRef` / `invoiceItemsRef` (jamais l'état capturé: une confirmation après création de produit via `SupplierSuggest` faisait réapparaître des items); un produit déjà dans la liste additionne la quantité; double clic ignoré. Dans la liste à confirmer, toucher n'importe où sur une proposition du catalogue interne confirme d'un coup (plus de `sheetClick` sur le nom: il ouvrait la fiche, dont « Ajouter » n'enlevait pas la question); pas de retour en haut de page. Les propositions **fournisseurs** demandent une confirmation (`window.confirm`), même si le produit est déjà au catalogue. À l'analyse, les items à confirmer de même note (sans la quantité de tête) ET mêmes propositions sont fusionnés (quantités additionnées).

## Mise à jour automatique de l'app (déc. 2026)

- L'app installée sur l'iPhone gardait une vieille copie (Bibe ne voyait pas 2 changements pourtant en ligne). `src/index.js` → `checkForUpdate()`: au démarrage et à chaque retour dans l'app (`visibilitychange`), relit `/index.html` (statique, `no-store`) et compare le nom `main.<hash>.js`; s'il diffère → `location.reload()` une fois par version (`sessionStorage.reloadedFor`). Aucun coût de fonction Vercel.
- Tests faits avec Playwright sur un serveur local qui simule `/api/*` (build + fausse réponse de `/api/parse`): pratique pour vérifier le flux « items à confirmer » sans connexion.

## Glisser pour changer de jour / de mois (déc. 2026)

- `src/swipe.js` → `swipeProps(onNext, onPrev)` (props touch; gauche = suivant, droite = précédent; ≥ 60 px, surtout horizontal, < 0,8 s; ignoré dans les champs texte et les zones qui défilent de côté; état gardé sur l'élément `el._sw`). Branché sur la fenêtre du jour `DayModal` (jour suivant/précédent via `shiftDay`) et sur la grille mobile de l'Agenda (`shiftMonth` dans `App.js`, `touchAction: pan-y`). Bureau inchangé.

## Consommation CPU Vercel (déc. 2026)

- 17 déc. 2026: courriel Vercel « 75 % du Fluid Active CPU gratuit (4 h) utilisé » (forfait Hobby; au-delà, le projet est **mis en pause**). Réductions faites: les relectures de catalogue / historique / horaire (aux 60 s) et le journal ne tournent plus quand l'app est cachée (`document.visibilityState`), relecture immédiate au retour (≥ 30 s depuis la dernière); liste « À commander » relue aux 30 s (avant 10 s). Si ça ne suffit pas: regarder Vercel → Usage (par fonction), puis réduire `pushcheck` (QStash aux 10 min), la chaîne `normalize` ou passer à Pro.
- 19 déc. 2026: quota atteint à 100 % (pause annoncée pour le 20 déc.). 2e réduction: relecture catalogue + historique aux 5 min, horaire aux 2 min, « À commander » aux 2 min, journal aux 5 min, relecture au retour dans l'app si ≥ 2 min; prix Home Depot relus du serveur au plus aux 12 h (`hdRefs_at`); chaîne `normalize` de nuit limitée à 8 passages (avant 80). Décision Pro / rester gratuit: à Bibe.

## Fiche d'item cliquable + dessins par type (déc. 2026)

- **Fiche** (`src/ProductSheet.js`, `SheetHost` monté une fois à côté de chaque `WhoPrompt` dans `App.js`): feuille du bas avec le dessin, nom, dimension, catégorie, coût / prix de vente / marge, et « 🏭 Prix fournisseurs » (dernier prix payé par fournisseur, écart vs coût, 5 derniers achats; données de `useSupplierIndex`, chargées à la première ouverture). Fiche d'un **item fournisseur** (code, unité, historique des achats, lien vers le produit du catalogue s'il est relié). Boutons: « ➕ Ajouter à la liste de matériel » (produits), Échap / toucher dehors = fermer. Sous chaque prix fournisseur: « 💲 Utiliser X $ comme coût » (masqué si égal au coût) → confirmation puis `updateProductCost` (App.js, prop `onUpdateCost` de `SheetHost`): coût = prix fournisseur, prix de vente recalculé selon la marge de la catégorie (ou `overrideMargin`), sauvegardé dans le catalogue (`catalog-data` action `save`). `updateProductCost` met aussi à jour la copie du produit dans la liste ouverte (`invoiceItems`), donc la liste/facture en cours change tout de suite (et sa sauvegarde automatique); l'historique déjà sauvegardé des autres listes ne change pas.
- **Marge par produit dans la fiche (déc. 2026)**: bloc « 📊 Marge de ce produit » (`MarginEdit` dans `ProductSheet.js`) sous les tuiles: champ %, aperçu du prix de vente, « Appliquer » → `setProductMargin` (App.js) pose `overrideMargin` et recalcule la vente (bagues comprises) via `applyPrices`; « ↩ Marge de la catégorie » retire `overrideMargin`. Même champ que la marge individuelle du formulaire de modification du catalogue.
- **Ouverture de partout** sans passer de props: `src/sheetBus.js` (`openProductSheet(code)`, `openSupplierSheet(sl, it, name)`, `openSupplierKeySheet(sl, k)`, `openStockSheet(ligne)`) → événement `open-product-sheet`. Branchée dans: catalogue interne (mobile + bureau: dessin + nom + #code), résultats d'analyse de notes et lignes de la liste/facture (`sheetClick` dans `App.js`), Stock (nom des lignes reliées + « À recommander »), Catalogue → Fournisseurs (Par fournisseur, Comparer, groupe « 🏭 Fournisseurs » de la recherche « Tout »). La liste « À commander » (texte libre) n'est pas cliquable: aucun lien à un produit.
- **Dessins** (`src/productIcons.js`, SVG pur, aucune image externe): `familyOf(nom, catégorie, dim)` choisit un type par mots-clés (RULES, l'ordre compte: coude 90/45/22.5, T, Y, coupling, bouchon, réduit, adapteur, P-trap, tuyau, valve, drain, bride, regard, pompe, bassin, chauffe-eau, flexible, colle, boîte, générique) et `materialOf` la couleur (ABS noir, PVC blanc, PEX/UPONOR rouge, PROPRESS/cuivre, fonte, chrome, laiton). `<ProdIcon name category dim size />`. Pour un nouveau type: ajouter une règle dans RULES + un dessin dans ICONS (viewBox 64).
- **Alimentation d'eau vs drainage** (`isSupply` dans `productIcons.js`): PEX / UPONOR / PROPRESS / cuivre / laiton, dimensions Demi / Trois-Quart / Pouce / ½" ¾" et antibéliers → raccords réduits (échelle .78) et tuyaux plus minces (60 %); ABS / PVC / fonte / drains restent en grand. Familles ajoutées: `check` (clapet antiretour avec flèche de sens, avant la règle `valve`) et `arrestor` (antibélier, sauf les « Valve … antibélier » qui restent des valves).

## Rafraîchissement de l'interface (déc. 2026)

- **Barre du bas (iPhone)** = `src/BottomNav.js`: 4 onglets (Notes, Liste, Horaire, Catalogue) + « Plus » (grille: Historique, Achats, Stock, Finances, Marges, Rapport). Icônes SVG (`NavIcon`, une par id d'onglet), pastille de l'onglet actif, pastille orange du nombre d'items sur « Liste ». Hauteur ~55 px + zone sûre. **Elle se cache (translateY) quand un champ texte a le focus** (clavier ouvert): c'est ce qui la faisait flotter au milieu de l'écran. z-index 55 (sous les fenêtres: DayModal 150, formulaire 200, fiche 300). Pour ajouter un onglet: `mTabs` dans `App.js` + une icône dans `I` de BottomNav.js; il tombe dans « Plus » sauf s'il est dans `mainIds`.
- **En-tête**: logo recadré `public/logo-wide.svg` (même logo, viewBox rogné; l'ancien `logo.svg` avait un grand vide) → en-tête mobile ~50 px (avant ~130 px), boutons carrés 36 px; bureau: onglets sans cadre, nowrap, en-tête 60 px.
- Filigrane (tuyaux, grand logo, photo de Punch) **retiré** des deux mises en page (fond uni); `punch.jpg` n'existait de toute façon pas dans `public/`. Page principale mobile en `100dvh`.
- `src/index.css`: retour tactile des boutons (scale .97), anneau de focus, défilement doux.

## Image de la liste de matériel (déc. 2026)

- Carte « 🧾 À facturer » (`src/ToInvoice.js`): bouton « 📸 Image du matériel » (visible si du matériel est relié). `src/listImage.js` dessine un PNG (canvas, ×2): en-tête, chantier, client, date, adresse, tableau Qté / Description / Prix / Total (toutes les listes reliées au rendez-vous, mêmes produits additionnés, prix = `sell × (1 + margeBonus)`) et sous-total avant taxes.
- iPhone: menu de partage (`navigator.share` avec fichier) → « Enregistrer dans Fichiers » (une page web ne peut pas écrire seule dans un dossier choisi; iOS repropose le dernier dossier). Le PNG est produit de façon **synchrone** (`toDataURL`) pour garder l'activation par le toucher (sinon iOS refuse le partage). Ailleurs: téléchargement `Materiel_<client>_<date>.png`.
- **Image avec coûtants** (demande ponctuelle de Bibe, déc. 2026, pour un client qui doutait des prix): petit bouton « 🏭 Image avec coûtants » sous « 📸 Image du matériel ». 1er toucher = charge les prix fournisseurs (`useSupplierIndex`, prop `products` de `ToInvoice`), 2e toucher = partage (iOS exige un toucher direct). `drawListImage(ev, history, costIndex)`: image 1280 px, colonne « Coûtant » = dernier prix réellement payé (achat le plus récent relié par `it.sc`) + ligne « Payé chez <fournisseur> le <date> » sous chaque item (« Aucun achat fournisseur relié » sinon). Fichier `Materiel_coutants_…png`.
- **Facturés**: dans la même carte, boutons « À facturer (N) / ✓ Facturés (N) » (`invoicedList` dans `src/ToInvoice.js`: rendez-vous `invoiced`, non annulés, du plus récent `invoicedAt` au plus ancien, 30 à la fois + « Voir plus »). Chaque ligne garde « Copier pour Sage » et « 📸 Image du matériel », plus « ↩ Remettre à facturer » (confirmation). La carte s'affiche aussi quand il ne reste rien à facturer mais qu'il y a des facturés.

## Bagues UPONOR comprises dans les raccords (déc. 2026)

- Choix de Bibe (option A): le prix de vente d'un raccord UPONOR **comprend ses bagues**. `src/rings.js`: `ringDims(p)` (règle fixe, pas d'IA: T = 3, coude / coupling / réduit / ball valve = 2, cap / adapteurs / coude à oreille / antibélier = 1, tuyau / J-Clip / bague = 0; **3/8 = jamais de bague** (filet mâle où se visse le flexible du robinet; ex. valve antibélier 1/2 x 3/8 = 1 bague 1/2); diamètres lus dans le nom pour les réduits, ex. « T 3/4 x 1/2 x 1/2 » = 1 × 3/4 + 2 × 1/2; `p.rings` = nombre choisi à la main, tous au diamètre du produit), `ringPrices` = coût des produits « Bague UPONOR » du catalogue par diamètre (`sizeKey`: Demi = 1/2, Trois-Quart = 3/4, POUCE = 1).
- `product.cost` reste le **raccord seul** (comparaisons fournisseurs, écarts, économies inchangées); `product.ringCost` = coût des bagues; prix de vente = (cost + ringCost) ÷ (1 − marge) (`getSellPrice(cost, cat, override, ringCost)` dans `App.js`). Palmarès: coût = cost + ringCost.
- Changer le coût d'une bague (ex. « 💲 Utiliser X $ comme coût » dans sa fiche) → un effet dans `App.js` (`staleProducts(..., ringsOnly)` + `applyPrices`) recalcule tous les raccords touchés (catalogue + serveur + liste ouverte). Les listes déjà sauvegardées ne changent pas.
- Fiche d'un raccord UPONOR (`ProductSheet.js`): bloc « 🔘 Bagues UPONOR comprises » (détail, avertissement si une bague de ce diamètre n'a pas de prix) + boutons 0–4 / « Auto » (`setProductRings` dans `App.js`). Ne plus ajouter de « Bague UPONOR » séparément dans les listes (double facturation).

## Prix de référence Home Depot (essai, déc. 2026)

- Demande de Bibe: voir le prix Home Depot (homedepot.ca) de ses produits à titre de **référence** (ils vendent du PEX-A expansion équivalent Uponor et du Viega ProPress). Aucun coût n'est changé.
- `api/_hdref.js` (`hdLookup`): Claude + outil de recherche web d'Anthropic **limité à `homedepot.ca`** (`allowed_domains`), 3 recherches max; règles d'équivalence (UPONOR = PEX-A expansion F1960, jamais crimp/push; PROPRESS = cuivre à sertir; prix ramené à UNE pièce si paquet). Redis `plombinvoice_hd_ref_v1` = `{ [code]: {f, p, pk, pp, n, b, u, c, x, at} }`. API dans `api/receipts-data.js`: GET `?hdref=1`, POST `{action:'hdRef', product:{code,name,dim,category}}` (un produit par appel, ≈ 20 s).
- Client `src/hdRef.js`: `HdRefRow` = ligne « 🏠 Home Depot (référence) » dans la fiche (`ProductSheet.js`) avec bouton « 🌐 Chercher / 🔄 Revérifier le prix Home Depot »; `HdTrial` = carte d'essai dans Catalogue → Fournisseurs → 🏠 Home Depot (20 items: 7 UPONOR, 7 PROPRESS, 6 ABS sans bagues, 2 recherches en parallèle) + liste des résultats.
- Coût: crédits Anthropic (recherche web + jetons), estimé 2–4 ¢/item (non mesuré).
- **ARRÊTÉ le 19 déc. 2026 (demande de Bibe, quota CPU Vercel à 90 %)**: `HD_PAUSED = true` dans `api/email-import.js` → `?hdall=1` ne fait rien et la chaîne de nuit ne la lance plus. « Revérifier » dans la fiche (un produit à la fois) marche encore. Remettre à `false` seulement si Bibe le demande.
- **Tout le catalogue (19 déc. 2026)**: stockage dans le hash Redis `plombinvoice_hd_ref_h1` (un champ JSON par code, écritures parallèles sans perte; `hdAll` fusionne avec l'ancien `plombinvoice_hd_ref_v1`). Mode `/api/email-import?hdall=1&chain=1` (session de l'app ou CRON_SECRET): `hdBatch` cherche 5 produits en parallèle (absents ou vieux de 30 jours) puis se relance seul (verrou `plombinvoice_hd_lock_v1`, état `plombinvoice_hd_status_v1`, arrêt si aucun succès). La chaîne normalize quotidienne lance `hdall` à son 1er passage → chaque prix est revérifié environ une fois par mois et les nouveaux produits sont couverts. Bouton « 🌐 Chercher tout le catalogue (N restants) » dans `HdTrial` (relit les résultats aux 15 s). Une réponse illisible marque le produit « rien trouvé » (pas de blocage).
- **Prix du jour + paquets (19 déc. 2026, cas des lames Sawzall: l'IA avait pris un vieux prix d'extrait de recherche et divisé par 3)**: outils `web_search_20260318` + `web_fetch_20260318` (ouvre la page produit, `use_cache: false`, sans en-tête bêta; boucle `pause_turn` 2 fois max). `priceSource` ≠ « page » → confiance plafonnée à 0,4 et « ⚠️ Prix à vérifier » dans la fiche. Prix ramené à **notre unité**: `packOf(nom)` (« paquet de 3 », « (100 pcs) »…; copie dans `src/hdRef.js`) → `p = prix du paquet HD ÷ pièces HD × pièces de notre produit`, champ `ou`. Résultats `v: 2`; les anciens résultats en paquet ou à moins de 85 % sont refaits par `hdBatch`. Les pages homedepot.ca sont en partie en JavaScript: le prix peut rester illisible (alors « à vérifier »). **Article trouvé mais prix illisible** (cas fréquent: homedepot.ca charge le prix en JavaScript, ex. T UPONOR 1/2): résultat `f: true, np: true` avec le lien → la fiche affiche « Équivalent trouvé… ouvre le lien » au lieu de « Pas trouvé ». Les anciens « pas trouvé » dont la note parle du prix (avant le 2026-12-19) sont refaits une fois par `hdBatch`. **« ✏️ Noter le prix vu »** (fiche, à côté de Revérifier): prix tapé à la main pour l'unité de notre produit → POST `hdManual` (`hdSetManual`, garde nom + lien trouvés) → `{ps: 'manuel', c: 1}`, affiché « ✏️ Prix noté à la main le … ». Jamais remplacé par la relance mensuelle (seulement par « Revérifier »). **Préchargement (19 déc. 2026)**: les résultats HD sont lus 2,5 s après l'ouverture de l'app (`loadHdRefs` dans `App.js`) et gardés dans `localStorage.hdRefs_v1` → la fiche les affiche tout de suite (avant: lus seulement à la 1re fiche ouverte, et « Chercher » s'affichait pendant le chargement). Pendant la lecture: « Chargement du prix Home Depot… »; produit jamais cherché: « Pas encore cherché ». Recherche de nuit: une recherche qui dépasse 52 s est notée « Recherche trop longue » (réessayée 2 jours plus tard) au lieu d'arrêter toute la chaîne. **« 💲 Utiliser X $ (Home Depot) comme coût »** (fiche, sous le prix HD, prop `onUseCost` de `HdRefRow`): même flux que les prix fournisseurs (`applyCost` → `updateProductCost`, confirmation, prix de vente recalculé selon la marge).

## Prix en temps réel de la liste ouverte (déc. 2026)

- La liste **ouverte** (onglet Liste, `invoiceItems`) suit toujours le catalogue: un seul effet dans `App.js` (`livePrice` / `curProduct` = `customProducts[code] || PRODUCTS[code]`) recopie `sell`, `cost`, `ringCost` à chaque changement (marges, coût fournisseur, bagues). `applyPrices` et `updateProductCost` ne touchent plus la liste eux-mêmes.
- **Prix figés** (`pricesLocked`): liste reliée à un rendez-vous déjà facturé (`ev.invoiced`, bandeau « 🔒 Facture déjà envoyée »), choix « Garder les anciens prix » (`priceFrozen`, gardé dans le brouillon), ou rendez-vous pas encore chargé au démarrage.
- Réouverture d'une liste (Historique « ↩ Charger » ou fiche du rendez-vous): `notePriceChanges` affiche « 🔄 N prix mis à jour aux prix d'aujourd'hui: ancien sous-total → nouveau » avec « Garder les anciens prix » (`priceBanner()`, mobile + bureau). Les listes de l'historique ne changent jamais seules.
- **Versions V1, V2… (déc. 2026, idée de Bibe)**: rouvrir une liste (Historique « ↩ Charger » ou rendez-vous « ↩ Ouvrir / modifier ») ne modifie **jamais** la sauvegarde d'origine. `versionBaseRef` = `{id}` de la version rouverte (gardé dans le brouillon); `invoiceEntryId`/`invoiceEditId` = null. Dès que le matériel ou les prix diffèrent (`sameItemsAs`), `saveToHistory` crée la version suivante: `entry.ver` = n + 1, `entry.prevId` = dernière version de la chaîne (`headOf`); les changements suivants mettent à jour cette nouvelle version. Rouverte sans changement = aucune copie. « Garder les anciens prix » retire la version qui venait d'être créée.
- `src/listVersions.js`: `currentLists` (sans les versions remplacées), `chainOf`, `headOf`, `verOf`. `liveHistory` (App.js) = dernières versions seulement → `ToInvoice` (matériel, Copier pour Sage, images), `JobCosts` (pastille « V2 »), `Palmares`. L'Historique montre tout, avec « 🔖 V1: ancienne version, remplacée par V2 (jamais modifiée) ». `StockDeduct`: si une autre version de la chaîne a déjà été déduite → pas de 2e sortie. L'effet anti-doublons ignore les listes qui font partie d'une chaîne de versions.

## Rabais de marge sur une liste (déc. 2026)

- Le bloc « 📈 Bonification de marge » de la liste (mobile + bureau) a aussi une rangée « 📉 Rabais de marge » : −5 / −10 / −15 / −20 %. Même champ `margeBonus`, en négatif (prix × (1 + margeBonus)); tous les calculs (sous-total, historique, PDF, Palmarès, image du matériel) l'acceptent tels quels. Ligne rouge « 📉 Rabais −X % » dans les totaux. Boutons : `bonusBtn` / `bonusLabel` dans `App.js`. Aucun avertissement si le rabais passe sous le coûtant. **Affiché au client comme « Rabais de volume » (déc. 2026, demande de Bibe)**: facture imprimée (`printInvoice`) = prix unitaires pleins, puis « Sous-total avant rabais », « Rabais de volume (X %) », sous-total, taxes; soumission = même ligne (champ `discount` envoyé par `QuoteButton`, `gross`/`disc`/`discAmt` dans `api/_quote.js`). La bonification (+) reste cachée dans les prix comme avant.

## 5 ajouts de la nuit du 19 déc. 2026 (approuvés par Bibe)

- **Nom du client dans l'Historique**: `histLabel(entry)` (App.js) = `clientName`, sinon « 📅 » + client/titre du rendez-vous relié, sinon description. Affichage seulement (les données ne changent pas).
- **Rappel « pas encore facturé »**: `api/_invoiceRemind.js` (`lateToInvoice`, `invoiceReminder`), appelé par `pushcheck`: une fois par jour dès 8 h, aux deux téléphones, chantiers de la liste À facturer finis depuis ≥ 3 jours. Redis `plombinvoice_invoice_remind_v1`.
- **Reçu → chantier suggéré**: `suggestEventsFor` (`src/JobCosts.js`) propose dans la fiche d'un reçu sans chantier les rendez-vous de cette date (pointés « Arrivé » d'abord). Rien n'est relié sans un toucher.
- **Matériel acheté vs chargé** (`src/MaterialCheck.js`, onglet Finances): bilan du mois (reçus « Matériaux » avant taxes vs listes au coûtant, main-d'œuvre exclue) + variation du stock entre les 2 dernières copies datées, et liste des chantiers terminés avec achats mais sans liste. Rappel métier: le surplus acheté retourne au stock du camion, ce n'est pas une perte.
- **Soumission au client** (`api/_quote.js`, `src/QuoteButton.js`): bouton « 📄 Envoyer une soumission au client » dans l'onglet Liste (mobile + bureau). **Jamais envoyée automatiquement** (courriel demandé + confirmation). Courriel Gmail (nodemailer, `GMAIL_USER`/`GMAIL_APP_PASSWORD`) avec tableau, TPS/TVQ, total, lien public `/api/sign-agreement?quote=<jeton>` (page imprimable + « J'accepte », valide 30 jours). Création: POST `/api/send-agreement?quote=1`; état: GET `?quoteFor=<id de liste>`. Acceptation → courriel à info@ + push aux deux téléphones par `pushcheck` (`quoteNotify`, file `plombinvoice_quote_notify_v1`). Redis `plombinvoice_quote_<jeton>`, `plombinvoice_quote_entry_<id>`. Prix = `sell × (1 + margeBonus)`. **Le client ne voit pas le prix de chaque item** (qté + description, puis sous-total / TPS / TVQ / total). Option par envoi (question OK/Annuler, seulement si la liste a de la main-d'œuvre ET du matériel): `split` = lignes « Main-d'œuvre » et « Matériaux » (main-d'œuvre = codes 1251/1252 ou nom plombier seul / équipe de 2 / main-d'œuvre, champ `lab` par ligne).

## Relier un produit à ses achats depuis la fiche (déc. 2026)

- Fiche d'un produit (`ProductSheet.js`) → bloc « 🔗 Achats qui pourraient être ce produit » (`src/LinkSuggest.js`, `linkCandidates`): items fournisseurs **non reliés** dont les mots ressemblent au nom (préfixes acceptés: « auto » = « automatique »), même diamètre (`sizeOk`/`ruleOk`), même matériau, jamais un item refusé à la main (`it.bad`). « 🔗 Relier » (confirmation) → `linkMatch` (lien manuel `it.man`), puis la fiche relit les prix fournisseurs. Aucun appel IA, aucune tâche de fond.
- Suggestions: diamètre vérifié par `leadOk` (`src/sizeGuard.js`, seul le **premier** diamètre du fournisseur doit être celui du produit, ex. « 1-1/2X1/2 ABS Y LAVE VAISSCOUD » → Y Lave vaisselle 1 1/2); `sizeOk` strict reste pour la liaison automatique.
- « 🔎 Chercher un achat à relier » (même bloc): recherche libre par mots/code (`searchSupplierRows`) dans tous les items fournisseurs, 15 max; un item déjà relié à un autre produit est signalé et, après confirmation, déplacé (l'ancien code va dans `it.bad`).
- Pourquoi: la normalisation ne tente la liaison qu'**une fois par item** (`it.rm`, ou `it.ig` après l'essai web / « Pas dans mon catalogue »); un produit renommé ou ajouté plus tard (ex. « Sure Vent Auto ») n'est donc jamais relié automatiquement.
- `useSupplierIndex` / `useAllSupplierItems`: une erreur serveur (ex. panne du 19 déc. 2026) n'est plus gardée en mémoire comme « aucun achat »: nouvel essai à la prochaine ouverture de la fiche.

## Thèmes futuristes (déc. 2026)

- Deux thèmes ajoutés au menu 🎨 (choix de Bibe: « les deux, au choix »): `neon` (« 🌌 Néon », fond bleu nuit, tuyaux cyan, raccords orange) et `clair` (« ✨ Clair épuré », dégradé indigo-violet-rose). Champ optionnel `headerBg` (dégradé/verre) dans `THEMES`; `header` reste une couleur hex (sert à `lum()` dans BottomNav).
- Toile de tuyauterie (demande de Bibe, inspirée de l'ancien fond): `src/bg-pipes-neon.svg` / `src/bg-pipes-clair.svg` (dérivés de `public/bg-pipes.svg`), posés par `.app-root.theme-…::before` (fixe) dans `src/index.css`. Classes `app-root`, `app-hdr`, `app-nav` pour le verre dépoli. Lueur des boutons d'accent / ombre des cartes = sélecteurs `[style*="background: rgb(…)"]` (si on change la couleur d'accent de ces thèmes, mettre à jour index.css).
- Néon: `color-scheme: dark` (cases à cocher sombres) et boutons pastel 🗑️ (#fdecea/#fee2e2) teintés en rouge transparent (index.css).

## Image d'une liste depuis le rendez-vous (déc. 2026)

- Fiche du rendez-vous → `JobCosts`: bouton « 📸 Image » à côté de « ↩ Ouvrir / modifier » sur chaque liste (`ImgBtn`): même PNG que « 📸 Image du matériel » (`shareListImage` de `src/listImage.js`), mais pour **cette liste seulement**. iPhone = menu de partage (Enregistrer dans Fichiers / Photos), ordinateur = téléchargement. Pour joindre à la facture Sage.

## Assistant de bureau (déc. 2026)

- `api/_assistant.js` via `api/catalog-data.js?assist=1` (requireAuth): GET = état; POST `scan`, `done` `{tid, undo?}`, `draft` `{tid, hint}`, `ask` `{question, history}`. Redis `plombinvoice_assist_v1` = `{at, me, items, cls (tri Claude par "thread:dernier message"), done, pushed, slot, ignored}`.
- **Suivi**: boîte info@ (jeton `google_gmail_refresh_token`), `in:inbox newer_than:14d` sans promotions/réseaux/forums ni fournisseurs (`SUPPLIERS`). Une conversation est « à répondre » si son dernier message n'est pas de nous (label `SENT` / adresse du profil / plomberierevolution). Tri par Claude Haiku (`need`, `cat`, `sum`, `act`, `urg` 1–3), seulement pour les nouveaux messages. « ✓ Réglé » cache la conversation jusqu'au prochain message reçu.
- **Pourriels (déc. 2026, demande de Bibe, ex. « Bark Team »)**: `SPAM_RX` (bark.com / « bark team ») + liste `state.block` (bouton « 🚫 Pourriel » = action `block`: l'adresse, ou `@domaine` si ce n'est pas une boîte publique gmail/hotmail/…; « ↩ Débloquer » = `unblock`) → ignorés avant le tri. Le tri Claude a une catégorie `pourriel` (plateformes de leads payants, SEO, marketing, prêts, hameçonnage) → jamais « à répondre » ni notifié. `CLS_V` = version des règles (l'augmenter refait le tri). Rien n'est changé dans Gmail.
- **Alerte**: `mailWatch` dans `pushcheck`, relecture à 8 h et 13 h seulement (CPU), push aux deux téléphones une fois par message sans réponse depuis 24 h; clic → `/?tab=schedule&mail=1`.
- **Brouillons**: `draftReply` (Sonnet) crée un BROUILLON Gmail dans la conversation (In-Reply-To/References). **Jamais d'envoi automatique.** Exige la permission `gmail.compose` (ajoutée à `SCOPE` de `api/google-auth.js`): tant que Gmail n'est pas reconnecté via `/api/google-auth`, la réponse revient `needScope` et l'app montre le texte à copier + « 🔗 Reconnecter Gmail ».
- **Questions** (`ask`): Claude Sonnet avec l'horaire (−21/+45 jours), À facturer, À commander, courriels en attente, et outils (8 tours max, 55 s): `search_emails`, `read_email`, `search_schedule`, `hours_summary` (heures par personne `w` et par semaine), `finance_summary` (ventes Sage + chèques/Visa par catégorie, `catBank`/`catVisa`), `search_sales`, `search_lists`/`read_list` (historique), `search_receipts`, `search_catalog`, `supplier_prices`, `stock`. Lecture seulement (ne modifie rien). Catalogue côté serveur = `api/_catalogBase.js` (copie de `PRODUCTS` de App.js, **à régénérer si PRODUCTS change**) + Redis `revfact_custom_catalog_v1` (prioritaire).
- Client `src/Assistant.js`: `MailCard` (Agenda, sous « Aujourd'hui », relecture auto si > 3 h) et `AssistantChat` (bouton 💬 flottant, caché quand un champ texte a le focus; micro = `webkitSpeechRecognition` fr-CA si offert, sinon le 🎤 du clavier; réponse lue à voix haute si la question a été dictée, ou « 🔊 Lire »). Historique local `localStorage.assistChat_v1`.

## Pause des notifications (vacances, déc. 2026)

- Demande de Bibe (19 déc. 2026): aucune notification push du 19 déc. 2026 au 5 janv. 2027 inclus. `PUSH_PAUSE_UNTIL = '2027-01-06'` dans `sendAll` (`api/schedule-data.js`, seul point d'envoi de tous les push): avant cette date (Toronto), rien n'est envoyé et les rappels sont marqués traités (pas de rafale le 6). Le bouton « Test » des rappels passe quand même (`force`). Les courriels de rappel aux **clients** ne sont pas en pause. Pour finir plus tôt ou refaire une pause: changer la date.

## Profit au bas de la liste (déc. 2026)

- Demande de Bibe: sous le TOTAL de la liste/facture (onglet Liste, mobile + bureau), encadré « 💰 Profit » = sous-total avant taxes (bonification/rabais compris) − coûtant (`qty × (cost + ringCost)`), avec le % et le coûtant (`profitRow` dans `App.js`). Classe `no-print` + absent de `printInvoice`, de la soumission et des images: **jamais visible par le client**. La main-d'œuvre compte avec son propre `cost` du catalogue.

## Fenêtres sur iPhone: bouton caché et zoom (22 déc. 2026)

- Bogue: formulaire de rendez-vous impossible à enregistrer (thèmes Néon / Clair). La barre du bas est rendue dans `<body>`; `isolation: isolate` sur `.app-root` faisait passer toutes les fenêtres (z-index 150–300) **sous** la barre (55). **Ne jamais remettre `isolation`, `transform` ou `filter` sur `.app-root`.** Le fond des thèmes est peint par `::before` avec `--app-bg`.
- Un champ de moins de 16 px fait zoomer l'iPhone, et la page reste zoomée/décalée: `src/index.css` force 16 px sur les écrans tactiles (classe `big-input` = exception, code à 6 chiffres).
- `EventFormModal`: titre et boutons Annuler/Enregistrer toujours visibles, seuls les champs défilent.

## Enregistrer la facture en PDF dans le téléphone (22 déc. 2026)

- Demande de Bibe: « Imprimer / PDF » ouvre sur iPhone une page `blob:` que le menu de partage ne peut pas enregistrer. Bouton **« 📲 Enregistrer la facture (PDF) »** (onglet Liste, mobile + bureau) et **« 📲 PDF »** sur chaque liste de l'Historique (`src/invoicePdf.js`, module `jspdf`): vrai fichier `Facture_<n°>_<client>_<date>.pdf`, mêmes montants que `printInvoice` (garder les deux synchronisés). Depuis la liste ouverte, la facture est aussi sauvegardée dans l'Historique (`handleSaveInvoice`).
- iPhone: menu de partage → « Enregistrer dans Fichiers » (obligatoire, une page web ne peut pas écrire seule dans Fichiers); ordinateur: téléchargement. `jspdf` et `public/logo-pdf.jpg` sont **préchargés** à l'affichage du bouton pour que le partage suive directement le toucher. Polices de base du PDF = alphabet latin seulement (`clean()` retire les emoji et remplace les caractères spéciaux).
