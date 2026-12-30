// A short made-up lecture, so people can try the tool without a PDF on hand.
// Drawn on the spot with pdf-lib, so there's no file to download.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const SAMPLE_NAME = 'Sample lecture.pdf';

const SLIDES = [
  ['Lecture 12: Hash Tables', ['Data Structures', 'Week 7']],
  ['Why hash tables?', ['Average O(1) insert, find and delete', 'Trade extra memory for speed', 'Used in caches, databases and compilers']],
  ['Collisions', ['Two keys can land in the same bucket', 'Chaining: keep a list in each bucket', 'Open addressing: probe for the next free slot', 'Load factor = items / buckets']],
  ['Resizing', ['Grow once the load factor passes 0.75', 'Every key has to be rehashed', 'Amortized insert is still O(1)']],
];

export async function makeSample() {
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const body = await doc.embedFont(StandardFonts.Helvetica);
  const blue = rgb(0.12, 0.31, 0.55);
  const ink = rgb(0.13, 0.15, 0.19);
  const [w, h] = [960, 540];

  SLIDES.forEach(([title, lines], i) => {
    const page = doc.addPage([w, h]);
    const isTitle = i === 0;
    page.drawRectangle({ x: 0, y: h - 14, width: w, height: 14, color: blue });
    page.drawText(title, { x: 56, y: isTitle ? 300 : 440, size: isTitle ? 58 : 46, font: bold, color: blue });
    lines.forEach((line, k) => {
      const y = isTitle ? 246 - k * 36 : 360 - k * 64;
      if (!isTitle) page.drawCircle({ x: 66, y: y + 9, size: 4.5, color: blue });
      page.drawText(line, { x: isTitle ? 58 : 88, y, size: isTitle ? 26 : 30, font: body, color: ink });
    });
    page.drawText(String(i + 1), { x: w - 40, y: 20, size: 15, font: body, color: rgb(0.5, 0.5, 0.5) });
  });

  return new File([await doc.save()], SAMPLE_NAME, { type: 'application/pdf' });
}
