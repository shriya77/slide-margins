// Draw on a PDF page in "reader space": x to the right, y up, origin at the
// bottom-left corner of the page *as the reader sees it*.
//
// PDF pages can carry a /Rotate of 90/180/270, so the page's own coordinate
// system doesn't always match what's on screen. Lecture slides exported from
// some tools are stored portrait with /Rotate 90. Working in reader space keeps
// every layout correct on those pages without per-layout rotation code.
import { degrees } from 'pdf-lib';

export function pageRotation(page) {
  return (((page.getRotation().angle || 0) % 360) + 360) % 360;
}

/** Maps reader coordinates to page coordinates for a given box and rotation. */
function makeFrame(box, rot) {
  const x0 = box.x, y0 = box.y, x1 = box.x + box.width, y1 = box.y + box.height;
  const sideways = rot === 90 || rot === 270;
  const W = sideways ? box.height : box.width;
  const H = sideways ? box.width : box.height;
  let toPage;
  // /Rotate N turns the page N degrees clockwise for display.
  if (rot === 90) toPage = (xr, yr) => ({ x: x1 - yr, y: y0 + xr });
  else if (rot === 180) toPage = (xr, yr) => ({ x: x1 - xr, y: y1 - yr });
  else if (rot === 270) toPage = (xr, yr) => ({ x: x0 + yr, y: y1 - xr });
  else toPage = (xr, yr) => ({ x: x0 + xr, y: y0 + yr });
  return { rot, W, H, toPage };
}

/** Width and height of the page as the reader sees it. */
export function readerSize(page) {
  const f = makeFrame(page.getCropBox(), pageRotation(page));
  return { width: f.W, height: f.H };
}

/** Drawing context for a page in reader space. */
export function readerCanvas(page) {
  return canvasFor(page, makeFrame(page.getCropBox(), pageRotation(page)));
}

/**
 * Grow the visible page by the given amounts on each side (reader's view),
 * and return a drawing context for the grown page.
 * The original content is untouched, so text stays selectable and searchable.
 */
export function expandPage(page, { left = 0, right = 0, top = 0, bottom = 0 }) {
  const rot = pageRotation(page);
  const f = makeFrame(page.getCropBox(), rot);
  const a = f.toPage(-left, -bottom);
  const b = f.toPage(f.W + right, f.H + top);
  const nb = {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
  // Widen every box so nothing re-clips the new area.
  page.setMediaBox(nb.x, nb.y, nb.width, nb.height);
  page.setCropBox(nb.x, nb.y, nb.width, nb.height);
  page.setTrimBox(nb.x, nb.y, nb.width, nb.height);
  page.setBleedBox(nb.x, nb.y, nb.width, nb.height);
  page.setArtBox(nb.x, nb.y, nb.width, nb.height);
  const canvas = canvasFor(page, makeFrame(nb, rot));
  // Where the original content now sits, in the new reader space.
  canvas.original = { x: left, y: bottom, w: f.W, h: f.H };
  return canvas;
}

function canvasFor(page, frame) {
  const { toPage, rot } = frame;
  const pt = (x, y) => toPage(x, y);
  return {
    page,
    width: frame.W,
    height: frame.H,
    rect(x, y, w, h, style) {
      const a = pt(x, y), b = pt(x + w, y + h);
      page.drawRectangle({
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y),
        ...style,
      });
    },
    line(x1, y1, x2, y2, { thickness = 0.5, color }) {
      page.drawLine({ start: pt(x1, y1), end: pt(x2, y2), thickness, color });
    },
    dot(x, y, size, color) {
      page.drawCircle({ ...pt(x, y), size, color });
    },
    text(str, x, y, { size, font, color }) {
      page.drawText(str, { ...pt(x, y), size, font, color, rotate: degrees(rot) });
    },
  };
}
