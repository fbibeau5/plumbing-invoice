import React, { useState, useRef } from "react";

// Liens de navigation + photos pour un rendez-vous de l'horaire.

function compress(file, maxSide = 1000, quality = 0.65) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image illisible")); };
    img.src = url;
  });
}

export default function EventExtras({ ev, C }) {
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState(null); // null = pas encore chargé
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [zoom, setZoom] = useState(null);
  const fileRef = useRef(null);

  const q = ev.address ? encodeURIComponent(ev.address) : null;
  const linkStyle = { padding: "6px 10px", background: C.inputBg, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 12, fontWeight: 600, textDecoration: "none" };

  const load = () => {
    fetch("/api/event-photos?id=" + encodeURIComponent(ev.id))
      .then((r) => r.json())
      .then((j) => setPhotos(Array.isArray(j.photos) ? j.photos : []))
      .catch(() => setPhotos([]));
  };

  const toggle = (e) => {
    e.stopPropagation();
    const next = !open;
    setOpen(next);
    if (next && photos === null) load();
  };

  const post = async (body) => {
    const r = await fetch("/api/event-photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: ev.id, ...body }) });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error(j.error || "Erreur");
    setPhotos(j.photos);
  };

  const onFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    setBusy(true);
    setErr(null);
    try {
      for (const f of files) await post({ action: "add", photo: await compress(f) });
    } catch (x) {
      setErr(x.message);
    }
    setBusy(false);
  };

  return (
    <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 8 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {q && <a href={`https://maps.apple.com/?daddr=${q}`} target="_blank" rel="noreferrer" style={linkStyle}>🧭 Apple Plans</a>}
        {q && <a href={`https://www.google.com/maps/dir/?api=1&destination=${q}`} target="_blank" rel="noreferrer" style={linkStyle}>🗺️ Google Maps</a>}
        <button onClick={toggle} style={{ ...linkStyle, cursor: "pointer", fontFamily: "inherit" }}>
          📷 Photos{photos ? ` (${photos.length})` : ""}
        </button>
      </div>
      {open && (
        <div style={{ marginTop: 8 }}>
          {photos === null && <div style={{ fontSize: 12, color: C.textMuted }}>Chargement…</div>}
          {photos && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {photos.map((p, i) => (
                <div key={i} style={{ position: "relative" }}>
                  <img src={p} alt="" onClick={() => setZoom(zoom === i ? null : i)} style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 8, border: `1px solid ${C.border}`, cursor: "pointer" }} />
                  <button
                    onClick={() => window.confirm("Supprimer cette photo?") && post({ action: "remove", index: i }).catch((x) => setErr(x.message))}
                    style={{ position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 10, border: "none", background: "#c0392b", color: "white", fontSize: 11, cursor: "pointer", lineHeight: "20px", padding: 0 }}
                  >✕</button>
                </div>
              ))}
              {photos.length < 4 && (
                <button disabled={busy} onClick={() => fileRef.current && fileRef.current.click()} style={{ width: 72, height: 72, borderRadius: 8, border: `1px dashed ${C.border}`, background: "transparent", color: C.textMuted, fontSize: 22, cursor: "pointer" }}>
                  {busy ? "⏳" : "+"}
                </button>
              )}
            </div>
          )}
          {zoom !== null && photos && photos[zoom] && <img src={photos[zoom]} alt="" onClick={() => setZoom(null)} style={{ width: "100%", marginTop: 8, borderRadius: 8 }} />}
          {err && <div style={{ color: "#dc2626", fontSize: 12, marginTop: 6 }}>⚠️ {err}</div>}
          <input ref={fileRef} type="file" accept="image/*" multiple onChange={onFiles} style={{ display: "none" }} />
        </div>
      )}
    </div>
  );
}
