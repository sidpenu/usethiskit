// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeAll, compress, imagesToPdf, loadEngine, looksTheSame, openPdf, pageBox, pageText } from './index.ts';
import { drawnPdf, fullFontPdf, passwordPdf, photoPdf, picture, richPdf, textPdf, tinyPicturesPdf, untouchablePdf } from './fixtures.ts';
import { pictureSetting } from './compress-steps.ts';

const m = await loadEngine();
const open = (bytes: Uint8Array, password?: string) => {
  closeAll();
  return openPdf('a', bytes, password);
};
/** The size in dots of the first picture in a saved PDF. */
function firstPicture(bytes: Uint8Array): { width: number; height: number } {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  let found = { width: 0, height: 0 };
  doc.findPage(0).getInheritable('Resources').get('XObject').forEach((ref: import('mupdf').PDFObject) => {
    const image = doc.loadImage(ref);
    found = { width: image.getWidth(), height: image.getHeight() };
  });
  doc.destroy();
  return found;
}
const laidOpen = (bytes: Uint8Array) => {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  try {
    return Buffer.from(doc.saveToBuffer('decompress').asUint8Array()).toString('latin1');
  } finally {
    doc.destroy();
  }
};

test('a text PDF gets smaller with nothing lost', async () => {
  const source = await textPdf('REPORT', 40);
  open(source);
  const result = compress('a', 'keep');
  assert.equal(result.before, source.length);
  assert.ok(result.after < source.length * 0.8, `only ${source.length} to ${result.after}`);
  assert.equal(result.picturesShrunk, 0);
  open(result.bytes);
  for (const i of [0, 17, 39]) assert.equal(pageText('a', i), `REPORT page ${i + 1}`);
});

test('large pictures are stored smaller, and the page keeps its size', async () => {
  const source = imagesToPdf([await picture(3000, 2000, 'png', 4)], { paper: 'image', margin: 0 });
  open(source);
  const page = pageBox('a', 0);
  const smaller = compress('a', 'smaller');
  open(source);
  const smallest = compress('a', 'smallest');
  assert.equal(smaller.picturesShrunk, 1);
  assert.deepEqual(firstPicture(source), { width: 3000, height: 2000 });
  assert.deepEqual(firstPicture(smaller.bytes), { width: 1800, height: 1200 });
  assert.deepEqual(firstPicture(smallest.bytes), { width: 1100, height: 733 });
  assert.ok(smallest.after < smaller.after && smaller.after < source.length / 2, `${source.length}, ${smaller.after}, ${smallest.after}`);
  open(smallest.bytes);
  assert.deepEqual(pageBox('a', 0), page);
});

test('each step of the slider gives a smaller file than the one before', async () => {
  const source = imagesToPdf([await picture(3000, 2000, 'png', 4)], { paper: 'image', margin: 0 });
  const sizes: number[] = [];
  for (const step of [0, 1, 2, 3, 4] as const) {
    open(source);
    sizes.push(compress('a', step).after);
  }
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] < sizes[i - 1], `step ${i} is not smaller: ${sizes.join(', ')}`);
});

test('points between the steps work too, and pressing harder never gives a larger file', async () => {
  const source = imagesToPdf([await picture(3000, 2000, 'png', 4)], { paper: 'image', margin: 0 });
  const sizes: number[] = [];
  for (const step of [0.2, 0.6, 1.3, 1.9, 2.5, 3.1, 3.7, 4]) {
    open(source);
    sizes.push(compress('a', step).after);
  }
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] <= sizes[i - 1], `not smaller at point ${i}: ${sizes.join(', ')}`);
  assert.deepEqual(pictureSetting(0), null);
  assert.deepEqual(pictureSetting(2), { side: 1800, quality: 72, dpi: 220 });
  assert.deepEqual(pictureSetting(2.5), { side: 1600, quality: 67, dpi: 190 });
  assert.deepEqual(pictureSetting(0.5), { side: 2800, quality: 86, dpi: 350 });
  assert.deepEqual(pictureSetting(9), { side: 1100, quality: 52, dpi: 120 });
});

test('"keep" leaves pictures exactly as they were', async () => {
  const source = imagesToPdf([await picture(3000, 2000, 'png', 4)], { paper: 'image', margin: 0 });
  open(source);
  const result = compress('a', 'keep');
  assert.equal(result.picturesShrunk, 0);
  assert.equal(result.picturesKept, 1);
  assert.deepEqual(firstPicture(result.bytes), { width: 3000, height: 2000 });
});

test('a small picture is never stored as JPEG or with fewer dots', async () => {
  const source = imagesToPdf([await picture(40, 40, 'png', 4)], { paper: 'image', margin: 0 });
  open(source);
  const out = compress('a', 'smallest');
  const [only] = pictures(out.bytes);
  assert.deepEqual([only.width, only.height], [40, 40]);
  assert.notEqual(only.filter, 'DCTDecode');
  assert.deepEqual(drawn(out.bytes), drawn(source));
});

test('notes, links, form contents and bookmarks are kept', () => {
  open(richPdf('RICH'));
  const result = compress('a', 'smallest');
  const raw = laidOpen(result.bytes);
  for (const kept of ['Asha Rao', 'Check this', 'A comment', 'example.com', 'Chapter One', 'Chapter Two']) assert.ok(raw.includes(kept), `"${kept}" was lost`);
  open(result.bytes);
  assert.equal(pageText('a', 2), 'RICH page 3');
});

test('a locked PDF, opened with its password, gives a smaller copy without one', async () => {
  open(await passwordPdf('LOCKED', 20, 'open-sesame'), 'open-sesame');
  const result = compress('a', 'keep');
  assert.equal(open(result.bytes).needsPassword, false);
  assert.equal(pageText('a', 19), 'LOCKED page 20');
});

// ---------- the kinds of PDF added in December 2026. All made up in the test. ----------

/** Every picture object of a saved PDF, with its size, filter and stored bytes. */
function pictures(bytes: Uint8Array) {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  const found: { n: number; width: number; height: number; filter: string; bits: number; smask: number; mask: boolean; raw: number; data: string }[] = [];
  try {
    for (let n = 1; n < doc.countObjects(); n++) {
      const o = doc.newIndirect(n);
      if (!o.isStream() || !o.get('Subtype').isName() || o.get('Subtype').asName() !== 'Image') continue;
      const filter = o.get('Filter');
      found.push({
        n,
        width: o.get('Width').asNumber(),
        height: o.get('Height').asNumber(),
        filter: filter.isName() ? filter.asName() : '',
        bits: o.get('BitsPerComponent').asNumber(),
        smask: o.get('SMask').isIndirect() ? o.get('SMask').asIndirect() : 0,
        mask: !o.get('Mask').isNull(),
        raw: o.readRawStream().getLength(),
        data: Buffer.from(o.readStream().asUint8Array()).toString('base64'),
      });
    }
  } finally {
    doc.destroy();
  }
  return found;
}
/** Each page drawn at twice its size, as raw dots, to compare copies exactly. */
function drawn(bytes: Uint8Array): string[] {
  const doc = m.Document.openDocument(bytes, 'application/pdf');
  try {
    const out: string[] = [];
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const pix = page.toPixmap(m.Matrix.scale(2, 2), m.ColorSpace.DeviceRGB, false, true);
      out.push(Buffer.from(pix.getPixels()).toString('base64'));
      pix.destroy();
      page.destroy();
    }
    return out;
  } finally {
    doc.destroy();
  }
}

test('pages drawn as shapes with long numbers are written again tightly, and look exactly the same', async () => {
  const source = await drawnPdf(3);
  open(source);
  const result = compress('a', 'keep');
  assert.equal(result.drawingRewritten, true);
  assert.ok(result.after < source.length * 0.95, `only ${source.length} to ${result.after}`);
  assert.deepEqual(drawn(result.bytes), drawn(source));
});

test('a big photo drawn small is stored at the size it is drawn, by the slider\'s dots per inch', async () => {
  // 2400 dots across, drawn 2 inches wide (144 points): 1200 dots per inch on the page.
  const source = await photoPdf([2400, 1600], [[144, 96]]);
  for (const [step, across] of [[1, 600], [2, 440], [4, 240]] as const) {
    open(source);
    const out = compress('a', step);
    assert.equal(out.picturesShrunk, 1);
    const [only] = pictures(out.bytes);
    assert.ok(Math.abs(only.width - across) <= 1, `step ${step}: ${only.width} dots across, expected ${across}`);
    assert.ok(looksTheSame(source, out.bytes));
  }
});

test('a picture drawn twice keeps the dots its larger use needs', async () => {
  // Drawn 2 and 4 inches wide. At 220 dots per inch the larger use needs 880 dots.
  const source = await photoPdf([2400, 1600], [[144, 96], [288, 192]]);
  open(source);
  const [only] = pictures(compress('a', 2).bytes);
  assert.ok(Math.abs(only.width - 880) <= 1, `${only.width} dots across`);
});

test('a picture with see-through parts is shrunk together with its mask, and they still line up', async () => {
  const source = await photoPdf([1600, 1200], [[200, 150]], { mask: true });
  open(source);
  const out = compress('a', 2);
  assert.equal(out.picturesShrunk, 1);
  const found = pictures(out.bytes);
  const base = found.find((p) => p.smask)!;
  const mask = found.find((p) => p.n === base.smask)!;
  assert.ok(base.width < 1600 && base.width > 500, `${base.width}`);
  assert.deepEqual([mask.width, mask.height], [base.width, base.height]);
  assert.equal(mask.filter, 'FlateDecode', 'the mask is stored without loss');
  assert.ok(out.after < source.length / 4, `${source.length} to ${out.after}`);
  assert.ok(looksTheSame(source, out.bytes));
});

test('tiny pictures are stored again without loss when that is smaller', async () => {
  // Drawn at 240 dots per inch, under the 300 of step 1, so no dot is taken away.
  const source = await tinyPicturesPdf(120, 0.3);
  open(source);
  const out = compress('a', 1);
  // The very smallest may already be as small as they get, and are left.
  assert.ok(out.picturesShrunk > 60, `${out.picturesShrunk} of 120`);
  assert.ok(out.after < source.length * 0.85, `${source.length} to ${out.after}`);
  // A picture still stored as JPEG is one left exactly as it was.
  const before = pictures(source).map((p) => p.data);
  assert.ok(pictures(out.bytes).every((p) => p.filter === 'FlateDecode' || before.includes(p.data)), 'none stored again as JPEG');
  // Without loss: the dots shown are exactly the dots the JPEG decoded to.
  assert.deepEqual(drawn(out.bytes), drawn(source));
});

test('the slider at 0 never touches a picture', async () => {
  const source = await tinyPicturesPdf(40);
  open(source);
  const out = compress('a', 0);
  assert.equal(out.picturesShrunk, 0);
  assert.deepEqual(pictures(out.bytes).map((p) => [p.filter, p.raw]), pictures(source).map((p) => [p.filter, p.raw]));
});

test('black-and-white scans and pictures with a colour-key mask are left as they were', () => {
  const source = untouchablePdf();
  open(source);
  const out = compress('a', 'smallest');
  assert.equal(out.picturesShrunk, 0);
  const before = pictures(source);
  const after = pictures(out.bytes);
  assert.deepEqual(after.map((p) => [p.width, p.height, p.bits, p.mask, p.data]), before.map((p) => [p.width, p.height, p.bits, p.mask, p.data]));
  assert.deepEqual(drawn(out.bytes), drawn(source));
});

test('a fully embedded font is cut down to the letters used; text and pages stay exactly the same', async () => {
  const source = await fullFontPdf('MADE UP LETTER');
  open(source);
  const text = pageText('a', 0);
  const out = compress('a', 1);
  assert.equal(out.fontsSubset, true);
  assert.ok(out.after < source.length / 2, `${source.length} to ${out.after}`);
  open(out.bytes);
  assert.equal(pageText('a', 0), text);
  assert.deepEqual(drawn(out.bytes), drawn(source), 'not one dot may change');
});

test('a file with a form keeps its fonts whole, because a field may need letters nobody has typed yet', async () => {
  const source = await fullFontPdf('MADE UP FORM', { form: true });
  open(source);
  const out = compress('a', 'smallest');
  assert.equal(out.fontsSubset, false);
  assert.ok(out.after > source.length * 0.8, `${source.length} to ${out.after}`);
});

test('the check notices a changed letter and a changed picture', async () => {
  assert.equal(looksTheSame(await textPdf('REPORT', 2), await textPdf('REPORT', 2)), true);
  assert.equal(looksTheSame(await textPdf('REPORT', 2), await textPdf('REPORX', 2)), false);
  assert.equal(looksTheSame(await textPdf('REPORT', 2), await textPdf('REPORT', 3)), false);
  const photo = await photoPdf([800, 600], [[300, 225]]);
  const other = await photoPdf([800, 600], [[300, 225]], { mask: true });
  assert.equal(looksTheSame(photo, other), false);
});

test('what a file is made of is reported, to say why it cannot be made smaller', async () => {
  open(await drawnPdf(1));
  const { makeup } = compress('a', 4);
  assert.equal(makeup.pictures, 0);
  assert.equal(makeup.fonts, 0);
  assert.ok(makeup.drawing > makeup.other);
  open(await fullFontPdf('FONT'));
  assert.ok(compress('a', 4).makeup.fonts > 20000);
});

test('sizes at the measured points predict the sizes between them within reason', async () => {
  const source = await photoPdf([2400, 1600], [[288, 192]]);
  const at = (point: number) => {
    open(source);
    return compress('a', point / 25).after;
  };
  // The points the screen measures. 1 is there because 0 keeps every picture and 1 does not: the size drops at once.
  const points = [0, 1, 25, 50, 75, 100];
  const anchors = new Map(points.map((p) => [p, at(p)]));
  for (const point of [10, 40, 60, 90]) {
    const below = Math.max(...points.filter((p) => p < point));
    const above = Math.min(...points.filter((p) => p > point));
    const guess = anchors.get(below)! + ((anchors.get(above)! - anchors.get(below)!) * (point - below)) / (above - below);
    const real = at(point);
    // An estimate is shown with "about". Within a third of the real size is near enough to steer by.
    assert.ok(Math.abs(guess - real) <= real / 3, `at ${point}: guessed ${Math.round(guess)}, really ${real}`);
  }
});
