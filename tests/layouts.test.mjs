// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { build, buildPreviewPage, outputPageCount } from '../src/pdf/layouts.js';
import { readerSize } from '../src/pdf/reader-space.js';

/** 5 slides: normal, /Rotate 90, custom crop box, /Rotate 270, /Rotate 180. */
async function makeSlides(label = 'Slide') {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 5; i++) {
    const p = doc.addPage([720, 405]);
    p.drawText(`${label} ${i}`, { x: 40, y: 300, size: 24, font });
  }
  doc.getPage(1).setRotation(degrees(90));
  doc.getPage(2).setCropBox(20, 20, 680, 365);
  doc.getPage(3).setRotation(degrees(270));
  doc.getPage(4).setRotation(degrees(180));
  const bytes = await doc.save();
  return { bytes, doc: await PDFDocument.load(bytes) };
}

const sizes = (doc) => doc.getPages().map(readerSize);
const near = (a, b) => Math.abs(a - b) < 0.01;

test('margin: right/half grows each page by half its visible width, height unchanged', async () => {
  const src = await makeSlides();
  const out = await PDFDocument.load(await build([src], { layout: 'margin', side: 'right', widthRatio: 0.5 }));
  sizes(src.doc).forEach((before, i) => {
    const after = readerSize(out.getPage(i));
    assert.ok(near(after.width, before.width * 1.5), `page ${i + 1} width`);
    assert.ok(near(after.height, before.height), `page ${i + 1} height`);
  });
});

test('margin: the note space is on the reader’s right on every rotation', async () => {
  const src = await makeSlides();
  const out = await PDFDocument.load(await build([src], { layout: 'margin', side: 'right', widthRatio: 0.5, style: 'blank' }));
  // Unrotated: box grows to the right, origin unchanged.
  assert.equal(out.getPage(0).getCropBox().x, 0);
  // /Rotate 90: reader's right is the page's top edge, so y origin stays put.
  assert.equal(out.getPage(1).getCropBox().y, 0);
  // /Rotate 270: reader's right is the page's bottom edge, so y origin moves down.
  assert.ok(out.getPage(3).getCropBox().y < 0);
  // /Rotate 180: reader's right is the page's left edge, so x origin moves left.
  assert.ok(out.getPage(4).getCropBox().x < 0);
});

test('margin: alternate puts the margin on the outside edge (right, left, right…)', async () => {
  const src = await makeSlides();
  const out = await PDFDocument.load(await build([src], { layout: 'margin', side: 'alternate', widthRatio: 0.5 }));
  assert.equal(out.getPage(0).getCropBox().x, 0);   // page 1: right, so x origin unchanged
  assert.equal(out.getPage(2).getCropBox().x, 20);  // page 3: right (its crop box started at x=20)
  // page 2 is /Rotate 90 and gets a LEFT margin: reader's left = page's bottom edge, so y moves down.
  assert.ok(out.getPage(1).getCropBox().y < 0);
});

test('margin: both sides at full width triples the width', async () => {
  const src = await makeSlides();
  const out = await PDFDocument.load(await build([src], { layout: 'margin', side: 'both', widthRatio: 1 }));
  assert.ok(near(readerSize(out.getPage(0)).width, 720 * 3));
});

test('cornell: adds 30% on the left and 30% at the bottom', async () => {
  const src = await makeSlides();
  const out = await PDFDocument.load(await build([src], { layout: 'cornell' }));
  sizes(src.doc).forEach((before, i) => {
    const after = readerSize(out.getPage(i));
    assert.ok(near(after.width, before.width * 1.3), `page ${i + 1} width`);
    assert.ok(near(after.height, before.height * 1.3), `page ${i + 1} height`);
  });
});

test('blank: a note page the same visible size follows every slide', async () => {
  const src = await makeSlides();
  const out = await PDFDocument.load(await build([src], { layout: 'blank', style: 'grid', color: 'yellow' }));
  assert.equal(out.getPageCount(), 10);
  sizes(src.doc).forEach((s, i) => {
    const note = readerSize(out.getPage(i * 2 + 1));
    assert.ok(near(note.width, s.width) && near(note.height, s.height), `note page after slide ${i + 1}`);
  });
});

test('handout: right number of sheets at the right paper size', async () => {
  const src = await makeSlides();
  for (const [perSheet, sheets] of [[1, 5], [2, 3], [3, 2], [4, 2], [6, 1]]) {
    const out = await PDFDocument.load(await build([src], { layout: 'handout', perSheet, sheet: 'letter' }));
    assert.equal(out.getPageCount(), sheets, `${perSheet} per sheet`);
    const { width, height } = out.getPage(0).getSize();
    assert.ok(near(width, 612) && near(height, 792));
  }
  const a4 = await PDFDocument.load(await build([src], { layout: 'handout', perSheet: 6, sheet: 'a4', noteSpace: false }));
  assert.ok(near(a4.getPage(0).getWidth(), 595.28));
});

test('combine: several files become one document in order', async () => {
  const a = await makeSlides('A');
  const b = await makeSlides('B');
  const out = await PDFDocument.load(await build([a, b], { layout: 'margin' }));
  assert.equal(out.getPageCount(), 10);
  const handout = await PDFDocument.load(await build([a, b], { layout: 'handout', perSheet: 4 }));
  assert.equal(handout.getPageCount(), 3); // 10 slides / 4 per sheet
});

test('outputPageCount matches what build produces', async () => {
  const src = await makeSlides();
  for (const o of [{ layout: 'margin' }, { layout: 'cornell' }, { layout: 'blank' }, { layout: 'handout', perSheet: 4 }]) {
    const out = await PDFDocument.load(await build([src], o));
    assert.equal(out.getPageCount(), outputPageCount(5, o), o.layout);
  }
});

test('preview: one page for every layout and output index', async () => {
  const src = await makeSlides();
  for (const o of [{ layout: 'margin', side: 'alternate' }, { layout: 'cornell' }, { layout: 'blank' }, { layout: 'handout', perSheet: 2 }]) {
    const count = outputPageCount(5, o);
    for (let i = 0; i < count; i++) {
      const doc = await PDFDocument.load(await buildPreviewPage(src.doc, i, o));
      assert.equal(doc.getPageCount(), 1, `${o.layout} page ${i + 1}`);
    }
  }
});

test('every paper style and colour builds', async () => {
  const src = await makeSlides();
  for (const style of ['lined', 'grid', 'dots', 'blank'])
    for (const color of ['white', 'cream', 'yellow', 'dark']) {
      const out = await PDFDocument.load(await build([src], { layout: 'margin', side: 'left', widthRatio: 0.25, style, color, spacingMm: 10 }));
      assert.equal(out.getPageCount(), 5, `${style}/${color}`);
    }
});
