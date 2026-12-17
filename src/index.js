import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Mise à jour automatique: l'app installée sur l'iPhone peut garder une vieille copie en mémoire.
// À chaque retour dans l'app (et au démarrage), on relit index.html (fichier statique, aucun coût serveur)
// et, si le code a changé depuis, on recharge la page une fois.
function checkForUpdate() {
  const cur = document.querySelector('script[src*="/static/js/main."]');
  if (!cur) return; // mode développement
  const mine = (cur.getAttribute('src').match(/main\.[a-f0-9]+\.js/) || [])[0];
  fetch('/index.html?v=' + Date.now(), { cache: 'no-store' })
    .then((r) => (r.ok ? r.text() : ''))
    .then((html) => {
      const live = (html.match(/main\.[a-f0-9]+\.js/) || [])[0];
      if (!live || !mine || live === mine) return;
      const k = 'reloadedFor';
      if (sessionStorage.getItem(k) === live) return; // une seule tentative par version
      sessionStorage.setItem(k, live);
      window.location.reload();
    })
    .catch(() => {});
}
checkForUpdate();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(); });

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
