// Note paper: lined, grid, dots or blank, in a few colors.
import { rgb } from 'pdf-lib';

const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

export const PAPER_COLORS = {
  white:  { bg: hex('#ffffff'), line: hex('#c2c9d8'), dot: hex('#949cab'), divider: hex('#adb5c7'), label: hex('#8a93a3') },
  cream:  { bg: hex('#fbf7ec'), line: hex('#d6cdb8'), dot: hex('#a89f8a'), divider: hex('#c9bfa6'), label: hex('#9a9079') },
  yellow: { bg: hex('#fdf5c4'), line: hex('#9fb9d8'), dot: hex('#8ea3bd'), divider: hex('#d98a80'), label: hex('#8b8f73'), redLine: hex('#e39a93') },
  dark:   { bg: hex('#22262d'), line: hex('#474e5c'), dot: hex('#6e7686'), divider: hex('#5d6575'), label: hex('#8d95a5') },
};

export const mmToPt = (mm) => (mm / 25.4) * 72;

/**
 * Fill a region (reader space) with paper.
 * @param canvas  a reader-space canvas from reader-space.js
 * @param r       {x, y, w, h}
 * @param opts    {style, spacingMm, color}
 */
export function drawPaper(canvas, r, { style = 'lined', spacingMm = 7, color = 'white' } = {}) {
  const pal = PAPER_COLORS[color] || PAPER_COLORS.white;
  const s = mmToPt(spacingMm);
  canvas.rect(r.x, r.y, r.w, r.h, { color: pal.bg });
  if (style === 'blank' || r.w < 4 || r.h < 4) return;

  if (style === 'lined') {
    const pad = Math.min(s * 0.8, r.w * 0.06);
    // Rule from the top down, so the first line sits a comfortable gap below the top edge.
    for (let y = r.y + r.h - s; y > r.y + s * 0.4; y -= s) {
      canvas.line(r.x + pad, y, r.x + r.w - pad, y, { thickness: 0.45, color: pal.line });
    }
    if (pal.redLine && r.w > s * 6) {
      const x = r.x + Math.min(r.w * 0.1, s * 3);
      canvas.line(x, r.y, x, r.y + r.h, { thickness: 0.6, color: pal.redLine });
    }
  } else if (style === 'grid') {
    for (let y = r.y + r.h - s; y > r.y + s * 0.4; y -= s) canvas.line(r.x, y, r.x + r.w, y, { thickness: 0.4, color: pal.line });
    for (let x = r.x + s; x < r.x + r.w - s * 0.4; x += s) canvas.line(x, r.y, x, r.y + r.h, { thickness: 0.4, color: pal.line });
  } else if (style === 'dots') {
    for (let y = r.y + r.h - s; y > r.y + s * 0.4; y -= s)
      for (let x = r.x + s; x < r.x + r.w - s * 0.4; x += s) canvas.dot(x, y, 0.9, pal.dot);
  }
}

export function divider(canvas, x1, y1, x2, y2, color = 'white') {
  const pal = PAPER_COLORS[color] || PAPER_COLORS.white;
  canvas.line(x1, y1, x2, y2, { thickness: 0.75, color: pal.divider });
}

export function labelColor(color) {
  return (PAPER_COLORS[color] || PAPER_COLORS.white).label;
}
