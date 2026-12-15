// Preview rendering with pdf.js. Only used to draw the preview; the actual
// output PDF is built with pdf-lib in margin.js.
//
// The "legacy" build supports older iPads/Safari versions too.
import { GlobalWorkerOptions, PDFWorker, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

// One worker shared by every preview, so re-renders don't restart it.
let worker = null;
const getWorker = () => (worker ??= new PDFWorker());

// Copied into public/pdfjs/ by scripts/copy-pdfjs-assets.mjs (runs before dev/build).
const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;

/**
 * Render page 1 of `bytes` into `canvas`, scaled to fit maxWidth x maxHeight (CSS px).
 * Renders off-screen first so the visible preview never flashes blank.
 */
export async function renderFirstPage(bytes, canvas, { maxWidth, maxHeight, isStale = () => false }) {
  const task = getDocument({
    data: bytes.slice(), // pdf.js takes ownership of the buffer it's given
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    wasmUrl: `${ASSETS}wasm/`,
    iccUrl: `${ASSETS}iccs/`,
    isEvalSupported: false,
    worker: getWorker(),
  });
  const pdf = await task.promise;
  try {
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const cssScale = Math.min(maxWidth / base.width, maxHeight / base.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const viewport = page.getViewport({ scale: cssScale * dpr });

    const off = document.createElement('canvas');
    off.width = Math.ceil(viewport.width);
    off.height = Math.ceil(viewport.height);
    await page.render({ canvas: off, viewport }).promise;
    if (isStale()) return;

    canvas.width = off.width;
    canvas.height = off.height;
    canvas.style.width = `${Math.round(off.width / dpr)}px`;
    canvas.style.height = `${Math.round(off.height / dpr)}px`;
    canvas.getContext('2d').drawImage(off, 0, 0);
  } finally {
    await task.destroy(); // frees this document; the shared worker stays up
  }
}
