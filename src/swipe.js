// Glisser le doigt à gauche / à droite (téléphone): renvoie les props touch à mettre sur un élément.
// Gauche = suivant, droite = précédent. Ignoré si le geste est surtout vertical (défilement), trop court,
// ou commence dans un champ texte / une zone qui défile de côté.
export function swipeProps(onNext, onPrev, min = 60) {
  // Le début du geste est gardé sur l'élément lui-même: il survit à un nouveau rendu pendant le glissement
  const skip = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const tag = n.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
      if (n.scrollWidth > n.clientWidth + 2) { const ox = getComputedStyle(n).overflowX; if (ox === "auto" || ox === "scroll") return true; }
    }
    return false;
  };
  return {
    onTouchStart: (e) => {
      const el = e.currentTarget;
      if (e.touches.length !== 1 || skip(e.target)) { el._sw = null; return; }
      el._sw = { x0: e.touches[0].clientX, y0: e.touches[0].clientY, t0: Date.now() };
    },
    onTouchEnd: (e) => {
      const el = e.currentTarget, st = el._sw;
      el._sw = null;
      if (!st) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - st.x0, dy = t.clientY - st.y0;
      if (Date.now() - st.t0 > 800 || Math.abs(dx) < min || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (dx < 0) onNext(); else onPrev();
    },
  };
}
