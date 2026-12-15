// The four layouts and the document builder.
//
//   margin    note space beside every slide (right, left, both, or alternating)
//   cornell   cue column on the left + summary strip along the bottom
//   blank     a full page of note paper after every slide
//   handout   1, 2, 3, 4 or 6 slides per portrait sheet, with optional note lines
//             (1 per sheet = slide on top, notes below)
import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from 'pdf-lib';
import { expandPage, readerCanvas, readerSize, pageRotation } from './reader-space.js';
import { drawPaper, divider, labelColor } from './paper.js';

export const DEFAULT_OPTIONS = Object.freeze({
  layout: 'margin',     // margin | cornell | blank | handout
  side: 'right',        // right | left | both | alternate   (margin)
  widthRatio: 0.5,      // note width as a fraction of the slide width (margin)
  style: 'lined',       // lined | grid | dots | blank
  spacingMm: 7,
  color: 'white',       // white | cream | yellow | dark      (not used for handouts)
  perSheet: 3,          // 1 | 2 | 3 | 4 | 6                  (handout)
  sheet: 'letter',      // letter | a4                         (handout)
  noteSpace: true,      // note lines beside/below each slide  (handout)
});

const SHEETS = { letter: [612, 792], a4: [595.28, 841.89] };

/** How many pages the output will have for `n` input pages. */
export function outputPageCount(n, opts) {
  const o = { ...DEFAULT_OPTIONS, ...opts };
  if (o.layout === 'blank') return n * 2;
  if (o.layout === 'handout') return Math.ceil(n / o.perSheet);
  return n;
}

/**
 * Build the output for one or more source PDFs (combined in order).
 * @param {{bytes: ArrayBuffer|Uint8Array, doc: PDFDocument}[]} sources
 * @returns {Promise<Uint8Array>}
 */
export async function build(sources, opts) {
  const o = { ...DEFAULT_OPTIONS, ...opts };
  let out;
  if (o.layout === 'handout') {
    out = await PDFDocument.create();
    const pages = sources.flatMap((s) => s.doc.getPages());
    await layoutHandout(out, pages, o);
  } else {
    if (sources.length === 1) {
      // Edit a fresh copy of the original in place: keeps bookmarks, links and metadata.
      out = await PDFDocument.load(sources[0].bytes, { updateMetadata: false });
    } else {
      out = await PDFDocument.create();
      for (const s of sources) {
        const copied = await out.copyPages(s.doc, s.doc.getPageIndices());
        copied.forEach((p) => out.addPage(p));
      }
    }
    await applyLayout(out, o, 0);
  }
  out.setProducer('Slide Margins');
  return out.save();
}

/**
 * Build a single page of the output (for the preview).
 * `outIndex` counts output pages, so for "blank" page 1 is slide 1, page 2 its note page, etc.
 */
export async function buildPreviewPage(srcDoc, outIndex, opts) {
  const o = { ...DEFAULT_OPTIONS, ...opts };
  const n = srcDoc.getPageCount();
  const out = await PDFDocument.create();

  if (o.layout === 'handout') {
    const start = outIndex * o.perSheet;
    const idx = srcDoc.getPageIndices().slice(start, Math.min(n, start + o.perSheet));
    await layoutHandout(out, idx.map((i) => srcDoc.getPage(i)), o);
    return out.save();
  }

  const srcIndex = o.layout === 'blank' ? Math.floor(outIndex / 2) : outIndex;
  const [copy] = await out.copyPages(srcDoc, [srcIndex]);
  stripAnnotations(copy); // the preview doesn't need links, and copying them can drag in the whole file
  out.addPage(copy);
  await applyLayout(out, o, srcIndex);
  if (o.layout === 'blank') out.removePage(outIndex % 2 === 0 ? 1 : 0);
  return out.save();
}

function stripAnnotations(page) {
  page.node.delete(PDFName.of('Annots'));
}

/** Apply margin / cornell / blank to every page of `doc`, in place. */
async function applyLayout(doc, o, pageOffset) {
  if (o.layout === 'cornell') {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (const page of doc.getPages()) cornell(page, o, font);
  } else if (o.layout === 'blank') {
    const pages = doc.getPages();
    for (let i = pages.length - 1; i >= 0; i--) {
      const { width, height } = readerSize(pages[i]);
      const blank = doc.insertPage(i + 1, [width, height]);
      const c = readerCanvas(blank);
      drawPaper(c, { x: 0, y: 0, w: width, h: height }, o);
    }
  } else {
    doc.getPages().forEach((page, i) => margin(page, o, pageOffset + i));
  }
}

// ---------------------------------------------------------------- margin
function margin(page, o, index) {
  const { width: W } = readerSize(page);
  const m = W * o.widthRatio;
  let side = o.side;
  if (side === 'alternate') side = index % 2 === 0 ? 'right' : 'left'; // outer edge when printed double-sided
  const right = side === 'right' || side === 'both' ? m : 0;
  const left = side === 'left' || side === 'both' ? m : 0;

  const c = expandPage(page, { left, right });
  const { x, y, w, h } = c.original;
  if (left) {
    drawPaper(c, { x: 0, y, w: left, h }, o);
    divider(c, x, y, x, y + h, o.color);
  }
  if (right) {
    drawPaper(c, { x: x + w, y, w: right, h }, o);
    divider(c, x + w, y, x + w, y + h, o.color);
  }
}

// ---------------------------------------------------------------- cornell
function cornell(page, o, font) {
  const { width: W, height: H } = readerSize(page);
  const cue = W * 0.3;
  const summary = H * 0.3;
  const c = expandPage(page, { left: cue, bottom: summary });
  const total = cue + W;

  drawPaper(c, { x: 0, y: summary, w: cue, h: H }, o);
  drawPaper(c, { x: 0, y: 0, w: total, h: summary }, o);
  divider(c, cue, summary, cue, summary + H, o.color);
  divider(c, 0, summary, total, summary, o.color);

  const size = Math.max(7, Math.min(12, H * 0.024));
  const pad = size * 0.8;
  const color = labelColor(o.color);
  // Small labels so the layout reads as Cornell at a glance. Drawn over a
  // patch of paper colour so they don't sit on top of a ruled line.
  label(c, 'CUES', pad, summary + H - pad - size, size, font, color, o);
  label(c, 'SUMMARY', pad, summary - pad - size, size, font, color, o);
}

function label(c, text, x, y, size, font, color, o) {
  const w = font.widthOfTextAtSize(text, size);
  drawPaper(c, { x: x - 2, y: y - size * 0.35, w: w + 4, h: size * 1.4 }, { ...o, style: 'blank' });
  c.text(text, x, y, { size, font, color });
}

// ---------------------------------------------------------------- handout
async function layoutHandout(out, srcPages, o) {
  if (!srcPages.length) return;
  const [SW, SH] = SHEETS[o.sheet] || SHEETS.letter;
  const N = o.perSheet;
  const cols = N >= 4 ? 2 : 1;
  const rows = N / cols;
  const M = 36;      // half-inch sheet margin
  const gap = 18;
  const cellW = (SW - 2 * M - (cols - 1) * gap) / cols;
  const cellH = (SH - 2 * M - (rows - 1) * gap) / rows;
  const linesBeside = o.noteSpace && N === 3; // classic "3 per page" layout
  const linesBelow = o.noteSpace && !linesBeside;
  const paper = { ...o, color: 'white' }; // handouts are for printing

  // pdf-lib embeds pages one source document at a time, so group runs by document.
  const embeds = [];
  for (let i = 0; i < srcPages.length; ) {
    let j = i;
    while (j < srcPages.length && srcPages[j].doc === srcPages[i].doc) j++;
    const run = srcPages.slice(i, j);
    const boxes = run.map((p) => {
      const b = p.getCropBox();
      return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height };
    });
    embeds.push(...(await out.embedPages(run, boxes)));
    i = j;
  }
  const frame = rgb(0.75, 0.78, 0.84);

  for (let start = 0; start < srcPages.length; start += N) {
    const sheet = out.addPage([SW, SH]);
    const c = readerCanvas(sheet);
    for (let k = 0; k < N && start + k < srcPages.length; k++) {
      const i = start + k;
      const col = k % cols;
      const row = Math.floor(k / cols);
      const cx = M + col * (cellW + gap);
      const cTop = SH - M - row * (cellH + gap);

      const area = linesBeside
        ? { w: cellW * 0.55, h: cellH }
        : linesBelow ? { w: cellW, h: cellH * 0.58 } : { w: cellW, h: cellH };
      const rot = pageRotation(srcPages[i]);
      const sideways = rot === 90 || rot === 270;
      const ew = embeds[i].width, eh = embeds[i].height;
      const rw = sideways ? eh : ew, rh = sideways ? ew : eh; // as the reader sees it
      const s = Math.min(area.w / rw, area.h / rh);
      const dw = rw * s, dh = rh * s;

      // Position: top-aligned; centred horizontally unless lines sit beside it.
      const x = linesBeside ? cx : cx + (area.w - dw) / 2;
      const y = linesBelow || linesBeside ? cTop - dh : cTop - (cellH + dh) / 2;
      drawEmbedded(sheet, embeds[i], rot, x, y, s);
      c.rect(x, y, dw, dh, { borderColor: frame, borderWidth: 0.6 });

      if (linesBeside) {
        const lx = cx + dw + gap;
        drawPaper(c, { x: lx, y, w: cx + cellW - lx, h: dh }, paper);
      } else if (linesBelow) {
        const ly = cTop - cellH;
        drawPaper(c, { x: cx, y: ly, w: cellW, h: y - 8 - ly }, paper);
      }
    }
  }
}

/** Draw an embedded page upright, with its displayed bottom-left corner at (x, y). */
function drawEmbedded(sheet, emb, rot, x, y, s) {
  const W = emb.width * s, H = emb.height * s;
  if (rot === 90) sheet.drawPage(emb, { x, y: y + W, width: W, height: H, rotate: degrees(-90) });
  else if (rot === 180) sheet.drawPage(emb, { x: x + W, y: y + H, width: W, height: H, rotate: degrees(180) });
  else if (rot === 270) sheet.drawPage(emb, { x: x + H, y, width: W, height: H, rotate: degrees(90) });
  else sheet.drawPage(emb, { x, y, width: W, height: H });
}
