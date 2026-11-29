import { useEffect, useRef, useState } from "react";

// Affiche TOUTES les pages d'un PDF (pdf.js chargé au besoin) — l'aperçu natif de l'iPhone n'en montre qu'une.
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

let loading = null;
function loadPdfJs() {
  if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions.workerSrc) return Promise.resolve(window.pdfjsLib);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = PDFJS;
      s.onload = async () => {
        try {
          const code = await (await fetch(WORKER)).text();
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
          resolve(window.pdfjsLib);
        } catch (e) { reject(e); }
      };
      s.onerror = () => reject(new Error("pdf.js"));
      document.head.appendChild(s);
    }).catch((e) => { loading = null; throw e; });
  }
  return loading;
}

export default function PdfPages({ url, C }) {
  const box = useRef(null);
  const [state, setState] = useState("loading");

  useEffect(() => {
    let dead = false;
    const el = box.current;
    (async () => {
      try {
        const lib = await loadPdfJs();
        const pdf = await lib.getDocument({ url }).promise;
        if (dead || !el) return;
        el.innerHTML = "";
        const width = el.clientWidth || 320;
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          if (dead) return;
          const base = page.getViewport({ scale: 1 });
          const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
          const vp = page.getViewport({ scale: (width / base.width) * dpr });
          const canvas = document.createElement("canvas");
          canvas.width = vp.width;
          canvas.height = vp.height;
          canvas.style.cssText = "width:100%;display:block;margin-bottom:8px;background:#fff;border-radius:4px";
          el.appendChild(canvas);
          await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
        }
        setState("ok");
      } catch (e) {
        if (!dead) setState("error");
      }
    })();
    return () => { dead = true; };
  }, [url]);

  return (
    <div>
      {state === "loading" && <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement du PDF…</div>}
      {state === "error" && <div style={{ color: "#dc2626", fontSize: 13, padding: 8 }}>Impossible d'afficher ce PDF.</div>}
      <div ref={box} />
    </div>
  );
}

// Tous les PDF d'un courriel, l'un sous l'autre
export function EmailPdfs({ receiptId, C }) {
  const [files, setFiles] = useState(null);
  useEffect(() => {
    let dead = false;
    fetch("/api/receipts-data?pdfs=" + encodeURIComponent(receiptId))
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => !dead && setFiles(Array.isArray(d) ? d : []))
      .catch(() => !dead && setFiles([]));
    return () => { dead = true; };
  }, [receiptId]);
  if (files === null) return <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Chargement…</div>;
  if (!files.length) return <div style={{ color: C.textMuted, fontSize: 13, padding: 8 }}>Aucun PDF trouvé dans le courriel.</div>;
  return (
    <div>
      {files.map((f) => (
        <div key={f.index} style={{ marginBottom: 12 }}>
          {files.length > 1 && <div style={{ fontSize: 12, color: C.textMuted, margin: "4px 0" }}>📄 {f.name} ({f.index + 1}/{files.length})</div>}
          <PdfPages C={C} url={"/api/receipts-data?pdf=" + encodeURIComponent(receiptId) + "&n=" + f.index} />
        </div>
      ))}
    </div>
  );
}
