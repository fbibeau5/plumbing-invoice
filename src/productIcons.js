import React from "react";

// Dessins génériques par TYPE d'item (un coude 90 est le même dessin en 1½", 2" ou 3"), colorés selon la matière.
// Aucune image externe: tout est du SVG (léger, hors-ligne, aucun droit d'auteur).

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// ── Matière ─────────────────────────────────────────────────────────────────────────────────────
const MAT = {
  abs: { c: "#3d4046", o: "#14161a" },
  pvc: { c: "#f0f2f4", o: "#8b939d" },
  pex: { c: "#e5533d", o: "#8f2a1b" },
  uponor: { c: "#d9362b", o: "#7d1a14" },
  copper: { c: "#d98a4a", o: "#8a4f1f" },
  fonte: { c: "#7b8087", o: "#3a3e44" },
  chrome: { c: "#d3d9e0", o: "#6b7480" },
  brass: { c: "#d4b04a", o: "#8a7021" },
  rubber: { c: "#4b4f55", o: "#1c1e21" },
  def: { c: "#8aa4bf", o: "#44607d" },
};
export function materialOf(name, category) {
  const n = norm(name);
  const cat = norm(category);
  if (/pvc/.test(n)) return "pvc";
  if (/uponor|propex/.test(n)) return "uponor";
  if (/propress|\bcop\b|cuivre|corporation/.test(n)) return "copper";
  if (/fonte/.test(n) || /fonte/.test(cat)) return "fonte";
  if (/brass|laiton/.test(n)) return "brass";
  if (/chrom/.test(n)) return "chrome";
  if (/fernco/.test(n)) return "rubber";
  if (/\babs\b|xfr/.test(n)) return "abs";
  if (/rough abs/.test(cat)) return "abs";
  if (/rough uponor/.test(cat)) return "uponor";
  if (/rough pex/.test(cat)) return "pex";
  if (/propress/.test(cat)) return "copper";
  if (/fond de terre/.test(cat)) return "pvc";
  if (/finition/.test(cat)) return "chrome";
  return "def";
}

// Alimentation d'eau (pression: PEX, UPONOR, PROPRESS/cuivre, laiton, ½" et ¾") = raccords plus petits et tuyaux plus minces que le drainage
export function isSupply(name, category, dim) {
  const n = norm(name);
  if (/\babs\b|pvc|fonte|xfr|bnq|clean-?out|regard|p-?trap|drain/.test(n)) return false;
  const mat = materialOf(name, category);
  if (mat === "pex" || mat === "uponor" || mat === "copper" || mat === "brass") return true;
  if (/^(demi|trois-quart|pouce)$/i.test(String(dim || "").trim()) || /^(1\/2|3\/4)$/.test(String(dim || "").trim())) return true;
  return /(^|\s)(1\/2|3\/4|1\/4|3\/8)(\s|$|")|antibelier|flexible|speed ?way/.test(n);
}

// ── Type d'item (famille) ───────────────────────────────────────────────────────────────────────
const RULES = [
  ["flange", /beigne|cire.*toilette/],
  ["glue", /\bcolle\b|silicone|ciment|\bdap\b|cire|urethane|\bcanne\b/],
  ["hose", /flexible|\bhose\b|speed ?way|^(toilette|lavabo|frigo|lave ?vaiselle)\s*\d|tuyau evacuation/],
  ["heater", /^(?!.*adapt).*(chauffe-?eau|panne chauffe)/],
  ["check", /clapet|antiretour|check valve/],
  ["arrestor", /^(?!valve).*antibelier/],
  ["pump", /pompe|sump pump/],
  ["bucket", /bassin|frost pit|couvercle/],
  ["cleanout", /clean-?out|regard/],
  ["wye", /(^|\s)(y)(\s|$)|\by lave/],
  ["tee", /(^|\s)ty(\s|$)|(^|\s)(t|tee)(\s|$)/],
  ["elbow22", /coude.*22|22\.5/],
  ["elbow45", /coude.*45|(^|\s)45 fit/],
  ["elbow", /coude|oreille|elbow/],
  ["box", /boite|sortie/],
  ["valve", /valve|robinet|antibelier/],
  ["adapter", /adapt|tail-?piece|mammelon|extension/],
  ["ptrap", /p-?trap|p trap|siphon|trap adapt/],
  ["reducer", /reduit|bushing|bushin|reducteur|\d\s*x\s*\d.*(bushin|fit)|^\d+x\d+$/],
  ["cap", /\bcap\b|capuchon|bouchon/],
  ["coupling", /coupling|manchon|union|collet|couplage|ferrule|fernco|bague/],
  ["pipe", /tuyau|longueur|\btube\b|cop molle|cuivre molle|laine/],
  ["drain", /drain|grille|crepine|overflow/],
  ["flange", /flange|bride|plomb de toilette|bolt|beigne/],
];
export function familyOf(name, category, dim) {
  const n = norm(name) + (/speed/i.test(String(dim || "")) ? " speedway" : "");
  for (const [f, re] of RULES) if (re.test(n)) return f;
  return "generic";
}

// ── Dessins (viewBox 64 × 64) ──────────────────────────────────────────────────────────────────
const S = ({ d, w, c, o, cap = "butt", thin }) => {
  const ww = thin ? Math.round(w * 0.6) : w; // tuyau d'alimentation: plus mince
  return (
    <g fill="none" strokeLinejoin="round">
      <path d={d} stroke={o} strokeWidth={ww + (thin ? 3 : 4)} strokeLinecap={cap} />
      <path d={d} stroke={c} strokeWidth={ww} strokeLinecap={cap} />
    </g>
  );
};
const Ring = ({ d, w = 20, c, o, thin }) => <S d={d} w={w} c={c} o={o} thin={thin} />; // bague (bout évasé d'un raccord)
const Hub = ({ x, y, w, h, c, o, r = 2 }) => <rect x={x} y={y} width={w} height={h} rx={r} fill={c} stroke={o} strokeWidth="2" />;

const ICONS = {
  elbow: (m) => (<><S d="M6 24 H38 V58" w={14} {...m} /><Ring d="M8 24 H14" {...m} /><Ring d="M38 54 V58" {...m} /></>),
  elbow45: (m) => (<><S d="M6 42 H26 L46 22" w={14} {...m} /><Ring d="M8 42 H14" {...m} /><Ring d="M43 25 L47 21" {...m} /></>),
  elbow22: (m) => (<><S d="M6 40 H28 L52 30" w={14} {...m} /><Ring d="M8 40 H14" {...m} /><Ring d="M49 31.2 L52 30" {...m} /></>),
  tee: (m) => (<><S d="M6 42 H58" w={14} {...m} /><S d="M32 42 V10" w={14} {...m} /><Ring d="M8 42 H14" {...m} /><Ring d="M50 42 H56" {...m} /><Ring d="M32 12 V8" {...m} /></>),
  wye: (m) => (<><S d="M6 46 H58" w={14} {...m} /><S d="M22 46 L46 16" w={14} {...m} /><Ring d="M8 46 H14" {...m} /><Ring d="M50 46 H56" {...m} /><Ring d="M44.2 18.4 L46.5 15.5" {...m} /></>),
  coupling: (m) => (<><S d="M4 32 H60" w={14} {...m} /><S d="M16 32 H48" w={22} {...m} /></>),
  cap: (m) => (<><S d="M6 32 H40" w={14} {...m} /><Ring d="M8 32 H14" {...m} /><circle cx="44" cy="32" r="11" fill={m.c} stroke={m.o} strokeWidth="2" /></>),
  reducer: (m) => (<path d={m.thin ? "M6 23 H24 L38 28 H58 V36 H38 L24 41 H6 Z" : "M6 18 H24 L40 25 H58 V39 H40 L24 46 H6 Z"} fill={m.c} stroke={m.o} strokeWidth="2.5" strokeLinejoin="round" />),
  adapter: (m) => (<><S d="M6 32 H32" w={14} {...m} /><Ring d="M8 32 H14" {...m} /><Hub x={32} y={24} w={26} h={16} c={m.c} o={m.o} />{[37, 42, 47, 52].map((x) => <line key={x} x1={x} y1={25} x2={x} y2={39} stroke={m.o} strokeWidth="1.6" />)}</>),
  ptrap: (m) => (<><S d="M14 6 V36 Q14 56 32 56 Q50 56 50 36 V28 H60" w={12} {...m} /><Ring d="M14 8 V12" w={18} {...m} /></>),
  pipe: (m) => (<><S d="M4 32 H60" w={14} {...m} /><Ring d="M6 32 H12" {...m} /><Ring d="M52 32 H58" {...m} /><line x1="22" y1="26" x2="22" y2="38" stroke={m.o} strokeWidth="1.5" opacity=".5" /><line x1="42" y1="26" x2="42" y2="38" stroke={m.o} strokeWidth="1.5" opacity=".5" /></>),
  valve: (m) => (<><S d="M4 42 H60" w={12} {...m} /><rect x="20" y="28" width="24" height="26" rx="6" fill={MAT.brass.c} stroke={MAT.brass.o} strokeWidth="2.5" /><rect x="29" y="16" width="6" height="12" fill={MAT.brass.o} /><rect x="12" y="8" width="40" height="8" rx="4" fill="#d9362b" stroke="#7d1a14" strokeWidth="2" /></>),
  cleanout: (m) => (<><S d="M4 46 H60" w={14} {...m} /><S d="M32 46 V28" w={14} {...m} /><circle cx="32" cy="22" r="11" fill={m.c} stroke={m.o} strokeWidth="2.5" /><rect x="27" y="17" width="10" height="10" rx="1.5" fill="none" stroke={m.o} strokeWidth="2" /></>),
  drain: (m) => (<><circle cx="32" cy="32" r="26" fill={m.c} stroke={m.o} strokeWidth="2.5" /><circle cx="32" cy="32" r="19" fill="#fff" fillOpacity=".55" stroke={m.o} strokeWidth="1.5" />{[-10, -4, 2, 8].map((dy) => <line key={dy} x1="18" y1={32 + dy} x2="46" y2={32 + dy} stroke={m.o} strokeWidth="2.2" strokeLinecap="round" />)}</>),
  flange: (m) => (<><circle cx="32" cy="32" r="26" fill={m.c} stroke={m.o} strokeWidth="2.5" /><circle cx="32" cy="32" r="13" fill="#fff" fillOpacity=".7" stroke={m.o} strokeWidth="2.5" /><ellipse cx="9" cy="32" rx="3" ry="6" fill={m.o} opacity=".7" /><ellipse cx="55" cy="32" rx="3" ry="6" fill={m.o} opacity=".7" /></>),
  check: (m) => (<><S d="M4 40 H60" w={12} {...m} /><path d="M18 40 V30 Q18 24 24 24 H40 Q46 24 46 30 V40 V50 Q46 56 40 56 H24 Q18 56 18 50 Z" fill={MAT.brass.c} stroke={MAT.brass.o} strokeWidth="2.5" strokeLinejoin="round" /><rect x="26" y="12" width="12" height="12" rx="2" fill={MAT.brass.c} stroke={MAT.brass.o} strokeWidth="2.5" /><path d="M24 40 H35 M32 33 L39 40 L32 47" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M24 40 H35 M32 33 L39 40 L32 47" fill="none" stroke={MAT.brass.o} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity=".6" /></>),
  arrestor: (m) => (<><S d="M4 46 H60" w={12} {...m} /><S d="M32 46 V34" w={12} {...m} /><path d="M22 36 V16 Q22 8 32 8 Q42 8 42 16 V36 Z" fill={MAT.chrome.c} stroke={MAT.chrome.o} strokeWidth="2.5" strokeLinejoin="round" /><rect x="20" y="34" width="24" height="7" rx="2" fill={MAT.brass.c} stroke={MAT.brass.o} strokeWidth="2" /><path d="M28 18 V30" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" /></>),
  pump: (m) => (<><path d="M28 24 V10 H54" fill="none" stroke={m.o} strokeWidth="10" strokeLinejoin="round" /><path d="M28 24 V10 H54" fill="none" stroke={MAT.chrome.c} strokeWidth="6" strokeLinejoin="round" /><rect x="12" y="24" width="32" height="30" rx="7" fill={MAT.def.c} stroke={MAT.def.o} strokeWidth="2.5" /><ellipse cx="28" cy="56" rx="18" ry="4" fill={MAT.def.o} /><rect x="22" y="32" width="12" height="8" rx="2" fill="#fff" fillOpacity=".5" /></>),
  bucket: (m) => (<><path d="M10 14 H54 L48 58 H16 Z" fill={MAT.def.c} stroke={MAT.def.o} strokeWidth="2.5" strokeLinejoin="round" /><ellipse cx="32" cy="14" rx="22" ry="5" fill="#fff" fillOpacity=".5" stroke={MAT.def.o} strokeWidth="2" /></>),
  heater: (m) => (<><rect x="14" y="8" width="36" height="52" rx="10" fill="#eef1f4" stroke="#8b939d" strokeWidth="2.5" /><rect x="24" y="2" width="6" height="8" fill={MAT.copper.c} /><rect x="36" y="2" width="6" height="8" fill={MAT.pex.c} /><rect x="22" y="40" width="20" height="8" rx="2" fill="#cfd5dc" stroke="#8b939d" strokeWidth="1.5" /></>),
  hose: (m) => (<><path d="M10 50 C10 14 54 50 54 14" fill="none" stroke={m.o} strokeWidth="9" strokeLinecap="round" /><path d="M10 50 C10 14 54 50 54 14" fill="none" stroke={MAT.chrome.c} strokeWidth="5" strokeLinecap="round" strokeDasharray="3 2" /><Hub x={5} y={48} w={12} h={10} c={MAT.brass.c} o={MAT.brass.o} /><Hub x={47} y={6} w={12} h={10} c={MAT.brass.c} o={MAT.brass.o} /></>),
  glue: (m) => (<><rect x="14" y="16" width="36" height="42" rx="5" fill="#e2a32b" stroke="#8a5f10" strokeWidth="2.5" /><rect x="14" y="30" width="36" height="14" fill="#fff" fillOpacity=".85" /><ellipse cx="32" cy="16" rx="18" ry="5" fill="#8a5f10" /><rect x="22" y="6" width="20" height="8" rx="2" fill="#4b4f55" /></>),
  box: (m) => (<><rect x="8" y="22" width="48" height="34" rx="5" fill={MAT.def.c} stroke={MAT.def.o} strokeWidth="2.5" /><rect x="14" y="8" width="8" height="14" fill={MAT.copper.c} stroke={MAT.copper.o} strokeWidth="2" /><rect x="42" y="8" width="8" height="14" fill={MAT.copper.c} stroke={MAT.copper.o} strokeWidth="2" /></>),
  generic: (m) => (<><path d="M32 6 L56 18 V44 L32 58 L8 44 V18 Z" fill={MAT.def.c} stroke={MAT.def.o} strokeWidth="2.5" strokeLinejoin="round" /><path d="M8 18 L32 32 L56 18 M32 32 V58" fill="none" stroke={MAT.def.o} strokeWidth="2" /></>),
};

export function ProdIcon({ name, category, dim, size = 40, style }) {
  const fam = familyOf(name, category, dim);
  const supply = isSupply(name, category, dim) && !["pump", "bucket", "heater", "glue", "box", "generic", "hose", "drain", "flange"].includes(fam);
  const m = { ...MAT[materialOf(name, category)], thin: supply };
  const draw = ICONS[fam] || ICONS.generic;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label={fam} style={{ flexShrink: 0, background: "rgba(127,127,127,.12)", borderRadius: Math.round(size / 6), ...style }}>
      <g transform={supply ? "translate(32 32) scale(.78) translate(-32 -32)" : undefined}>{draw(m)}</g>
    </svg>
  );
}
