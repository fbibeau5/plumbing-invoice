import React, { useEffect, useRef, useState } from "react";

// Autocomplétion d'adresse (Photon / OpenStreetMap, gratuit, sans clé). Biaisé vers Montréal.
const ABBR = { "Québec": "QC", "Quebec": "QC", "Ontario": "ON", "New Brunswick": "NB", "Nouveau-Brunswick": "NB" };

export function formatPhoton(f) {
  const p = (f && f.properties) || {};
  if (p.countrycode && p.countrycode !== "CA") return null;
  const line1 = p.housenumber && p.street ? p.housenumber + " " + p.street : (p.street || p.name || "");
  if (!line1) return null;
  const city = p.city || p.town || p.village || p.locality || p.district || "";
  const prov = ABBR[p.state] || p.state || "";
  const tail = [prov, p.postcode].filter(Boolean).join(" ");
  const text = [line1, city, tail].filter(Boolean).join(", ");
  const c = f.geometry && f.geometry.coordinates;
  return { text, lat: c ? c[1] : null, lon: c ? c[0] : null, exact: !!p.housenumber };
}

// Repli: Nominatim (OpenStreetMap) si Photon est lent, en panne ou ne trouve rien.
export function formatNominatim(r) {
  const a = (r && r.address) || {};
  const line1 = a.house_number && a.road ? a.house_number + " " + a.road : (a.road || r.name || "");
  if (!line1) return null;
  const city = a.city || a.town || a.village || a.municipality || a.suburb || "";
  const prov = ABBR[a.state] || a.state || "";
  const tail = [prov, a.postcode].filter(Boolean).join(" ");
  return { text: [line1, city, tail].filter(Boolean).join(", "), lat: +r.lat || null, lon: +r.lon || null, exact: !!a.house_number };
}

// fetch avec délai maximum (le serveur Photon public répond parfois en 40 s)
async function getJson(url, signal, ms) {
  const own = new AbortController();
  const stop = () => own.abort();
  if (signal.aborted) stop(); else signal.addEventListener("abort", stop);
  const t = setTimeout(stop, ms);
  try { const r = await fetch(url, { signal: own.signal }); if (!r.ok) throw new Error("HTTP " + r.status); return await r.json(); }
  finally { clearTimeout(t); signal.removeEventListener("abort", stop); }
}

const uniq = (arr) => { const seen = new Set(); return arr.filter((x) => x && !seen.has(x.text) && seen.add(x.text)).slice(0, 5); };

async function searchAddress(q, signal) {
  let photonOk = false;
  try {
    const j = await getJson("https://photon.komoot.io/api/?limit=8&lang=fr&lat=45.5&lon=-73.6&location_bias_scale=0.4&q=" + encodeURIComponent(q), signal, 5000);
    photonOk = true;
    const list = uniq(((j && j.features) || []).map(formatPhoton));
    if (list.length) return list;
  } catch (e) { if (signal.aborted) throw e; }
  try {
    const j = await getJson("https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=ca&viewbox=-74.4,46.0,-72.8,45.0&q=" + encodeURIComponent(q), signal, 8000);
    return uniq((Array.isArray(j) ? j : []).map(formatNominatim));
  } catch (e) {
    if (signal.aborted) throw e;
    if (photonOk) return [];
    throw e;
  }
}

export default function AddressInput({ C, value, onChange, label = "Adresse des travaux" }) {
  const [sugs, setSugs] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(""); // « aucune adresse trouvée » / « recherche indisponible »
  const timer = useRef(null);
  const ctl = useRef(null);
  const skip = useRef(false); // pas de recherche juste après un choix

  useEffect(() => {
    if (skip.current) { skip.current = false; return; }
    clearTimeout(timer.current);
    const q = (value || "").trim();
    setMsg("");
    if (q.length < 4) { setSugs([]); return; }
    timer.current = setTimeout(async () => {
      if (ctl.current) ctl.current.abort();
      const mine = new AbortController();
      ctl.current = mine;
      setBusy(true);
      try {
        const list = await searchAddress(q, mine.signal);
        if (ctl.current !== mine) return;
        setSugs(list);
        setOpen(list.length > 0);
        setMsg(list.length ? "" : "Aucune adresse trouvée — tu peux l'écrire à la main.");
      } catch (e) {
        if (ctl.current !== mine) return;
        setSugs([]);
        setMsg("Recherche d'adresse indisponible pour l'instant — écris l'adresse à la main.");
      }
      if (ctl.current === mine) setBusy(false); // seule la dernière recherche éteint « recherche… »
    }, 500);
    return () => clearTimeout(timer.current);
  }, [value]);

  const pick = (s) => { skip.current = true; setOpen(false); setSugs([]); setMsg(""); onChange(s.text, { lat: s.lat, lon: s.lon }); };

  return (
    <div style={{ marginBottom: 12, position: "relative" }}>
      <label style={{ fontSize: 12, fontWeight: 700, color: C.textMuted, display: "block", marginBottom: 4 }}>
        {label} {busy && <span style={{ fontWeight: 400 }}>· recherche…</span>}
      </label>
      <input
        value={value || ""}
        onChange={(e) => onChange(e.target.value, null)}
        onFocus={() => sugs.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 200)}
        placeholder="Commence à taper: 1234 rue Sherbrooke…"
        autoComplete="off"
        style={{ width: "100%", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px", color: C.text, fontFamily: "inherit", fontSize: 16, outline: "none", boxSizing: "border-box" }}
      />
      {open && sugs.length > 0 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: "100%", zIndex: 20, background: C.card, border: `1px solid ${C.border}`, borderRadius: 8, marginTop: 2, boxShadow: "0 6px 18px rgba(0,0,0,.25)", overflow: "hidden" }}>
          {sugs.map((s) => (
            <div key={s.text} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)} style={{ padding: "10px 12px", fontSize: 14, color: C.text, cursor: "pointer", borderBottom: `1px solid ${C.rowBorder || C.border}` }}>
              📍 {s.text}{!s.exact && <span style={{ fontSize: 11, color: C.textMuted }}> (sans numéro)</span>}
            </div>
          ))}
        </div>
      )}
      {msg && !busy && <div style={{ fontSize: 12, color: "#d97706", marginTop: 4 }}>{msg}</div>}
      <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4 }}>
        Choisis une suggestion pour une adresse exacte (utile pour Google Maps et le bandeau d'arrivée). Tu peux aussi écrire l'adresse à la main.
      </div>
    </div>
  );
}
