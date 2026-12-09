// SPDX-License-Identifier: AGPL-3.0-or-later
// Redaction must really remove what is covered. These tests open the result again and look.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeAll, imagesToPdf, loadEngine, openPdf, ovalStrips, redact } from './index.ts';
import { picture, richPdf, textPdf } from './fixtures.ts';

const m = await loadEngine();

/** The text of every page of a saved PDF. */
function texts(bytes: Uint8Array): string[] {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  try {
    const out: string[] = [];
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const st = page.toStructuredText('preserve-whitespace');
      out.push(st.asText().trim().replace(/\s+/g, ' '));
      st.destroy();
      page.destroy();
    }
    return out;
  } finally {
    doc.destroy();
  }
}

/** The whole file with nothing compressed, as text, so that any word left anywhere in it can be found. */
function laidOpen(bytes: Uint8Array): string {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  try {
    const buffer = doc.saveToBuffer('decompress');
    return Buffer.from(buffer.asUint8Array()).toString('latin1');
  } finally {
    doc.destroy();
  }
}

/** Where the words of a page sit, as fractions of the page. */
function whereIs(bytes: Uint8Array, pageIndex: number, needle: string): { x: number; y: number; w: number; h: number } {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  const page = doc.loadPage(pageIndex);
  const [x0, y0, x1, y1] = page.getBounds();
  const st = page.toStructuredText('preserve-whitespace');
  const q = (st.search as (needle: string) => number[][][])(needle)[0][0];
  st.destroy();
  page.destroy();
  doc.destroy();
  const xs = [q[0], q[2], q[4], q[6]];
  const ys = [q[1], q[3], q[5], q[7]];
  return { x: (Math.min(...xs) - x0) / (x1 - x0), y: (Math.min(...ys) - y0) / (y1 - y0), w: (Math.max(...xs) - Math.min(...xs)) / (x1 - x0), h: (Math.max(...ys) - Math.min(...ys)) / (y1 - y0) };
}

const open = (bytes: Uint8Array) => {
  closeAll();
  openPdf('a', bytes);
};

test('the covered words are gone from the page and from the file, and the rest stays', async () => {
  const source = await textPdf('Secret', 3);
  open(source);
  const at = whereIs(source, 1, 'Secret');
  const result = redact('a', [{ page: 1, ...at }]);
  assert.deepEqual(texts(result.bytes), ['Secret page 1', 'page 2', 'Secret page 3']);
  assert.equal(result.pages, 1);
  assert.equal(result.marks, 1);
  assert.equal(result.letters, 6);
  const raw = laidOpen(result.bytes);
  assert.ok(!raw.includes('Secret page 2'), 'the old page contents are still in the file');
  assert.ok(raw.includes('Secret page 1'), 'the test can see text that was kept');
});

test('a letter that a box only touches is removed whole', async () => {
  const source = await textPdf('Secret', 1);
  open(source);
  const word = whereIs(source, 0, 'Secret');
  // A sliver across the middle of the word, starting a little inside the first letter and ending a little inside the last.
  const sliver = { x: word.x + word.w * 0.04, y: word.y + word.h * 0.45, w: word.w * 0.92, h: word.h * 0.1 };
  const result = redact('a', [{ page: 0, ...sliver }]);
  assert.deepEqual(texts(result.bytes), ['page 1']);
  assert.equal(result.letters, 6);
});

test('a box that touches the edge of one letter takes that letter and no other', async () => {
  const source = await textPdf('Secret', 1);
  open(source);
  const s = whereIs(source, 0, 'S');
  const result = redact('a', [{ page: 0, x: s.x - 0.02, y: s.y, w: 0.02 + s.w * 0.2, h: s.h }]);
  assert.deepEqual(texts(result.bytes), ['ecret page 1']);
});

test('a box over an empty part of the page changes no text', async () => {
  const source = await textPdf('Secret', 1);
  open(source);
  const result = redact('a', [{ page: 0, x: 0.1, y: 0.7, w: 0.5, h: 0.1 }]);
  assert.deepEqual(texts(result.bytes), ['Secret page 1']);
  assert.equal(result.letters, 0);
  assert.equal(result.marks, 1);
});

test('a box drawn backwards, and one that runs off the page, still work', async () => {
  const source = await textPdf('Secret', 1);
  open(source);
  const at = whereIs(source, 0, 'Secret page 1');
  const result = redact('a', [{ page: 0, x: at.x + at.w, y: at.y + at.h, w: -at.w - 5, h: -at.h }]);
  assert.deepEqual(texts(result.bytes), ['']);
});

test('a turned page is covered where the reader sees the box', async () => {
  const source = await textPdf('Secret', 1, { turn: 90 });
  open(source);
  const at = whereIs(source, 0, 'Secret');
  const result = redact('a', [{ page: 0, ...at }]);
  assert.deepEqual(texts(result.bytes), ['page 1']);
});

test('notes, links and a form box under a cover go with it, and what was typed is not left in the file', () => {
  const source = richPdf('RICH');
  assert.ok(laidOpen(source).includes('Asha Rao'), 'the test file holds the typed name to begin with');
  open(source);
  const result = redact('a', [{ page: 0, x: 0, y: 0, w: 1, h: 1 }, { page: 1, x: 0, y: 0, w: 1, h: 1 }]);
  assert.equal(result.notes, 2);
  assert.equal(result.links, 2);
  assert.equal(result.fields, 1);
  assert.deepEqual(texts(result.bytes), ['', '', 'RICH page 3']);
  const raw = laidOpen(result.bytes);
  for (const gone of ['Asha Rao', 'Check this', 'A comment', 'example.com', 'RICH page 1', 'RICH page 2']) assert.ok(!raw.includes(gone), `"${gone}" is still in the file`);
  assert.ok(raw.includes('RICH page 3'));
});

test('notes and links that a cover does not touch are kept', () => {
  open(richPdf('RICH'));
  const result = redact('a', [{ page: 0, x: 0.6, y: 0.8, w: 0.3, h: 0.1 }]);
  assert.equal(result.notes + result.links + result.fields, 0);
  const raw = laidOpen(result.bytes);
  for (const kept of ['Asha Rao', 'Check this', 'A comment', 'example.com']) assert.ok(raw.includes(kept), `"${kept}" was lost`);
});

test('the covered part of a picture is wiped inside the picture itself', async () => {
  const pdf = imagesToPdf([await picture(200, 200, 'png', 3)], { paper: 'image', margin: 0 });
  open(pdf);
  const result = redact('a', [{ page: 0, x: 0.25, y: 0.25, w: 0.5, h: 0.5 }]);
  const doc = m.Document.openDocument(result.bytes, 'application/pdf').asPDF()!;
  const things = doc.findPage(0).getInheritable('Resources').get('XObject');
  let checked = 0;
  things.forEach((ref: import('mupdf').PDFObject) => {
    const pix = doc.loadImage(ref).toPixmap();
    const px = pix.getPixels();
    const n = px.length / (pix.getWidth() * pix.getHeight());
    const at = (x: number, y: number) => Array.from(px.subarray((y * pix.getWidth() + x) * n, (y * pix.getWidth() + x) * n + 3)).join();
    const w = pix.getWidth();
    const h = pix.getHeight();
    // Inside the cover every dot is the same. Outside, the noise of the test picture is still there.
    const inside = new Set<string>();
    for (let y = Math.round(h * 0.3); y < h * 0.7; y += 3) for (let x = Math.round(w * 0.3); x < w * 0.7; x += 3) inside.add(at(x, y));
    const outside = new Set<string>();
    for (let x = 2; x < w * 0.2; x++) outside.add(at(x, 3));
    assert.equal(inside.size, 1, 'dots under the cover still differ from each other');
    assert.ok(outside.size > 5, 'the rest of the picture was wiped too');
    checked++;
  });
  doc.destroy();
  assert.equal(checked, 1);
});

test('an oval removes what is inside it and leaves what is only in the corner of its box', async () => {
  const source = await textPdf('Hi', 1);
  open(source);
  const word = whereIs(source, 0, 'Hi page 1');
  // A large oval whose box starts just above and left of the words: they sit in the empty corner.
  const corner = { page: 0, x: word.x - 0.01, y: word.y - 0.005, w: 0.85, h: 0.85 };
  const kept = redact('a', [{ ...corner, oval: true }]);
  assert.deepEqual(texts(kept.bytes), ['Hi page 1']);
  assert.equal(kept.marks, 1);
  assert.deepEqual(texts(redact('a', [corner]).bytes), ['']);
  // An oval drawn around the words takes them all.
  const around = redact('a', [{ page: 0, x: word.x - 0.03, y: word.y - 0.03, w: word.w + 0.06, h: word.h + 0.06, oval: true }]);
  assert.deepEqual(texts(around.bytes), ['']);
  assert.equal(around.marks, 1);
  assert.equal(around.letters, 7);
});

test('the strips of an oval cover all of it', () => {
  const strips = ovalStrips([100, 200, 300, 260]);
  for (let k = 0; k < 2000; k++) {
    const angle = (k / 2000) * Math.PI * 2;
    for (const reach of [0.2, 0.7, 0.999]) {
      const x = 200 + Math.cos(angle) * 100 * reach;
      const y = 230 + Math.sin(angle) * 30 * reach;
      assert.ok(strips.some((s) => x >= s[0] && x <= s[2] && y >= s[1] && y <= s[3]), `the point ${x.toFixed(1)}, ${y.toFixed(1)} of the oval is not covered`);
    }
  }
  for (const s of strips) assert.ok(s[0] >= 100 && s[2] <= 300 && s[1] >= 200 && s[3] <= 260, 'a strip reaches outside the box of the oval');
});

test('nothing covered, or a page that does not exist, is refused', async () => {
  open(await textPdf('Secret', 1));
  assert.throws(() => redact('a', []), /Nothing is covered yet/);
  assert.throws(() => redact('a', [{ page: 0, x: 0.5, y: 0.5, w: 0, h: 0 }]), /Nothing is covered yet/);
  assert.throws(() => redact('a', [{ page: 4, x: 0, y: 0, w: 1, h: 1 }]), /does not exist/);
});

test('the file the person has open is not changed by redacting a copy', async () => {
  const source = await textPdf('Secret', 1);
  open(source);
  redact('a', [{ page: 0, x: 0, y: 0, w: 1, h: 1 }]);
  const second = redact('a', [{ page: 0, x: 0.9, y: 0.9, w: 0.05, h: 0.05 }]);
  assert.deepEqual(texts(second.bytes), ['Secret page 1']);
});
