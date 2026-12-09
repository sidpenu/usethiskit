// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addToPages, canDrawAsText, closeAll, loadEngine, openPdf, pageText } from './index.ts';
import { picture, richPdf, textPdf } from './fixtures.ts';

const m = await loadEngine();
const open = (bytes: Uint8Array) => {
  closeAll();
  openPdf('a', bytes);
};
/** How many dark dots a region of a page has when drawn. The region is in fractions of the page. */
function dark(bytes: Uint8Array, pageIndex: number, x0: number, y0: number, x1: number, y1: number): number {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  const page = doc.loadPage(pageIndex);
  const pix = page.toPixmap(m.Matrix.identity, m.ColorSpace.DeviceRGB, false, true);
  const px = pix.getPixels();
  const w = pix.getWidth();
  const h = pix.getHeight();
  const n = px.length / (w * h);
  let count = 0;
  for (let y = Math.floor(y0 * h); y < y1 * h; y++) for (let x = Math.floor(x0 * w); x < x1 * w; x++) if (px[(y * w + x) * n] < 140) count++;
  pix.destroy();
  page.destroy();
  doc.destroy();
  return count;
}
const notes = (bytes: Uint8Array, pageIndex: number) => {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  const types = (doc.loadPage(pageIndex) as import('mupdf').PDFPage).getAnnotations().map((a) => a.getType());
  doc.destroy();
  return types;
};

test('added text is on the page where it was put, readable and selectable', async () => {
  const source = await textPdf('FORM', 2);
  open(source);
  assert.equal(dark(source, 1, 0.1, 0.45, 0.6, 0.55), 0);
  const out = addToPages('a', [{ page: 1, kind: 'text', x: 0.1, y: 0.47, w: 0, h: 0, text: 'Asha Rao, 12 Hill Road', size: 16 }]);
  assert.deepEqual([out.pages, out.texts, out.textsAsPictures], [1, 1, 0]);
  open(out.bytes);
  assert.equal(pageText('a', 0), 'FORM page 1');
  assert.match(pageText('a', 1).replace(/\s+/g, ' '), /FORM page 2 Asha Rao, 12 Hill Road/);
  assert.ok(dark(out.bytes, 1, 0.1, 0.45, 0.6, 0.55) > 100, 'the words are not drawn where they were put');
  assert.equal(dark(out.bytes, 1, 0.1, 0.7, 0.6, 0.8), 0);
});

test('text keeps its line breaks and is not wrapped anywhere else', async () => {
  open(await textPdf('FORM', 1));
  const long = 'A long line that would not fit a narrow box but must stay on one line';
  const out = addToPages('a', [{ page: 0, kind: 'text', x: 0.05, y: 0.3, w: 0.01, h: 0.01, text: `${long}\nSecond line`, size: 10 }]);
  open(out.bytes);
  const text = pageText('a', 0);
  assert.ok(text.includes(long), 'the long line was broken up');
  assert.ok(text.includes('Second line'));
});

test('accents are text, and other writing systems go in as a picture of the words', async () => {
  for (const yes of ['Zoë Müller', 'Señor Peña — 50 €', "it's “quoted”", 'two\nlines']) assert.ok(canDrawAsText(yes), yes);
  for (const no of ['नमस्ते', 'నమస్కారం', '你好', 'مرحبا', 'Привет', 'smile 🙂']) assert.ok(!canDrawAsText(no), no);
  open(await textPdf('FORM', 1));
  const words = await picture(300, 40, 'png', 2);
  const out = addToPages('a', [{ page: 0, kind: 'text', x: 0.1, y: 0.4, w: 0.5, h: 0.05, text: 'नमस्ते', picture: words }, { page: 0, kind: 'text', x: 0.1, y: 0.6, w: 0, h: 0, text: 'Zoë Müller' }]);
  assert.deepEqual([out.texts, out.textsAsPictures], [2, 1]);
  assert.deepEqual(notes(out.bytes, 0), [], 'what was added is part of the page, not a note on it');
  open(out.bytes);
  assert.ok(pageText('a', 0).includes('Zoë Müller'));
  // Without a picture of the words there is nothing to draw, and nothing is saved.
  open(await textPdf('FORM', 1));
  assert.throws(() => addToPages('a', [{ page: 0, kind: 'text', x: 0.1, y: 0.4, w: 0.5, h: 0.05, text: 'नमस्ते' }]), /could not be drawn/);
});

test('a picture is placed in its box', async () => {
  const source = await textPdf('FORM', 1);
  open(source);
  const out = addToPages('a', [{ page: 0, kind: 'picture', x: 0.5, y: 0.5, w: 0.3, h: 0.1, picture: await picture(300, 100, 'png', 9) }]);
  assert.equal(out.pictures, 1);
  assert.deepEqual(notes(out.bytes, 0), []);
  // The test picture is mid-grey noise: darker than the empty paper that was there.
  assert.ok(dark(out.bytes, 0, 0.52, 0.52, 0.78, 0.58) > dark(source, 0, 0.52, 0.52, 0.78, 0.58));
  assert.throws(() => addToPages('a', [{ page: 0, kind: 'picture', x: 0.5, y: 0.5, w: 0.3, h: 0.1, picture: new Uint8Array(40) }]), /could not be read/);
});

test('a white box covers what is under it, and the text under it is still in the file', async () => {
  const source = await textPdf('Secret', 1);
  open(source);
  assert.ok(dark(source, 0, 0.05, 0.05, 0.6, 0.13) > 100);
  const out = addToPages('a', [{ page: 0, kind: 'white', x: 0.05, y: 0.05, w: 0.55, h: 0.08 }]);
  assert.equal(out.whites, 1);
  assert.equal(dark(out.bytes, 0, 0.05, 0.05, 0.6, 0.13), 0, 'the words still show through');
  // This is the difference from redaction, and the tool's page says so.
  open(out.bytes);
  assert.equal(pageText('a', 0), 'Secret page 1');
});

test('on a turned page, things land where the reader put them', async () => {
  const source = await textPdf('TURN', 1, { turn: 90 });
  open(source);
  const out = addToPages('a', [{ page: 0, kind: 'text', x: 0.6, y: 0.8, w: 0, h: 0, text: 'Bottom right' }]);
  assert.ok(dark(out.bytes, 0, 0.6, 0.78, 0.95, 0.9) > 50);
  assert.equal(dark(out.bytes, 0, 0.05, 0.78, 0.4, 0.9), 0);
});

test('notes, links, form contents and bookmarks that were there are kept', () => {
  open(richPdf('RICH'));
  const out = addToPages('a', [{ page: 0, kind: 'text', x: 0.1, y: 0.5, w: 0, h: 0, text: 'Signed' }, { page: 1, kind: 'white', x: 0.6, y: 0.6, w: 0.2, h: 0.1 }]);
  assert.equal(out.pages, 2);
  assert.deepEqual(notes(out.bytes, 0).sort(), ['Highlight', 'Text'], 'the notes that were there are still notes, and nothing was added as one');
  const doc = m.Document.openDocument(out.bytes, 'application/pdf').asPDF()!;
  assert.equal(doc.loadPage(0).getLinks().length, 2);
  assert.equal((doc.loadPage(1) as import('mupdf').PDFPage).getWidgets().length, 1);
  const raw = Buffer.from(doc.saveToBuffer('decompress').asUint8Array()).toString('latin1');
  for (const kept of ['Asha Rao', 'Check this', 'Chapter One']) assert.ok(raw.includes(kept), `"${kept}" was lost`);
  doc.destroy();
});

test('nothing to add, an empty text and a page that does not exist are refused or ignored', async () => {
  open(await textPdf('FORM', 1));
  assert.throws(() => addToPages('a', []), /Nothing has been added yet/);
  assert.throws(() => addToPages('a', [{ page: 0, kind: 'text', x: 0.1, y: 0.1, w: 0, h: 0, text: '   ' }]), /Nothing has been added yet/);
  assert.throws(() => addToPages('a', [{ page: 3, kind: 'white', x: 0, y: 0, w: 0.1, h: 0.1 }]), /does not exist/);
});
