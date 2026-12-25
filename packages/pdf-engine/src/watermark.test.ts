// SPDX-License-Identifier: AGPL-3.0-or-later
// The watermark, as a reader sees it: each result is drawn again and searched for the watermark's colour.
// The test pages are black on white, so red dots are the watermark and nothing else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeAll, loadEngine, openPdf, pageText, watermark, watermarkPreview, watermarkWords, type WatermarkOptions } from './index.ts';
import { crc32, deflateSync } from 'node:zlib';
import { textPdf } from './fixtures.ts';

const m = await loadEngine();
const open = (bytes: Uint8Array) => {
  closeAll();
  return openPdf('a', bytes);
};
const RED: WatermarkOptions = { text: 'CONFIDENTIAL', size: 'large', angle: 'flat', position: 'middle', strength: 'strong', colour: 'red' };

/** Where the reddish dots of a page are, as parts of the page, and which way they slope. */
function red(bytes: Uint8Array, page = 0) {
  const doc = m.Document.openDocument(bytes, 'application/pdf');
  const p = doc.loadPage(page);
  const pix = p.toPixmap(m.Matrix.identity, m.ColorSpace.DeviceRGB, false, true);
  try {
    const [w, h, data] = [pix.getWidth(), pix.getHeight(), pix.getPixels()];
    const n = data.length / (w * h);
    let [count, sx, sy, sxx, syy, sxy, strongest] = [0, 0, 0, 0, 0, 0, 0];
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * n;
        const redness = data[i] - Math.max(data[i + 1], data[i + 2]);
        if (redness < 20) continue;
        strongest = Math.max(strongest, redness);
        count++;
        sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
    // Above 0 when the dots run down to the right on screen, below 0 when they rise to the right.
    const slope = count ? sxy / count - (sx / count) * (sy / count) : 0;
    return { count, strongest, width: w, height: h, x: (x0 + x1 + 1) / 2 / w, y: (y0 + y1 + 1) / 2 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h, pw: x1 + 1 - x0, ph: y1 + 1 - y0, slope };
  } finally {
    pix.destroy();
    p.destroy();
    doc.destroy();
  }
}

test('flat words in the middle are in the middle and lie flat, on a page stored any way round', async () => {
  for (const turn of [0, 90, 180, 270] as const) {
    open(await textPdf('WM', 1, { turn }));
    const out = watermark('a', RED);
    assert.deepEqual([out.pages, out.copies, out.asPicture], [1, 1, false]);
    const seen = red(out.bytes);
    assert.ok(seen.count > 500, `turn ${turn}: red dots ${seen.count}`);
    assert.ok(Math.abs(seen.x - 0.5) < 0.02 && Math.abs(seen.y - 0.5) < 0.02, `turn ${turn}: middle at ${seen.x}, ${seen.y}`);
    assert.ok(seen.pw > seen.ph * 5, `turn ${turn}: ${seen.pw} wide, ${seen.ph} high`);
    // The page itself is the same size and still says what it said, and the words are real text on it.
    assert.deepEqual([seen.width, seen.height], turn % 180 ? [842, 595] : [595, 842]);
    open(out.bytes);
    const text = pageText('a', 0);
    assert.ok(text.includes('WM page 1') && text.includes('CONFIDENTIAL'), text);
  }
});

test('"up" rises from left to right and "down" falls, on a page stored any way round', async () => {
  for (const turn of [0, 90, 180, 270] as const) {
    open(await textPdf('WM', 1, { turn }));
    const up = red(watermark('a', { ...RED, angle: 'up' }).bytes);
    const down = red(watermark('a', { ...RED, angle: 'down' }).bytes);
    assert.ok(up.slope < -1000, `turn ${turn}: up slopes ${up.slope}`);
    assert.ok(down.slope > 1000, `turn ${turn}: down slopes ${down.slope}`);
    // At 45 degrees the words take about as much room down as across.
    for (const seen of [up, down]) {
      assert.ok(seen.ph / seen.pw > 0.8 && seen.ph / seen.pw < 1.25, `turn ${turn}: ${seen.pw} by ${seen.ph}`);
      assert.ok(Math.abs(seen.x - 0.5) < 0.03 && Math.abs(seen.y - 0.5) < 0.03);
    }
  }
});

test('"top" and "bottom" put the words near that edge, wholly on the page', async () => {
  for (const turn of [0, 90] as const) {
    open(await textPdf('WM', 1, { turn }));
    const top = red(watermark('a', { ...RED, size: 'medium', position: 'top' }).bytes);
    const bottom = red(watermark('a', { ...RED, size: 'medium', position: 'bottom' }).bytes);
    assert.ok(top.y > 0.02 && top.y < 0.15, `turn ${turn}: top at ${top.y}`);
    assert.ok(bottom.y > 0.85 && bottom.y < 0.98, `turn ${turn}: bottom at ${bottom.y}`);
    assert.ok(Math.abs(top.y - (1 - bottom.y)) < 0.01);
    assert.ok(Math.abs(top.x - 0.5) < 0.02 && Math.abs(bottom.x - 0.5) < 0.02);
  }
});

test('"all over" repeats the words across the whole page, as many times as the report says', async () => {
  open(await textPdf('WM', 1));
  const one = red(watermark('a', { ...RED, size: 'small', angle: 'up' }).bytes);
  const out = watermark('a', { ...RED, size: 'small', angle: 'up', position: 'all' });
  assert.ok(out.copies >= 6 && out.copies <= 60, `${out.copies} copies`);
  const seen = red(out.bytes);
  assert.ok(seen.w > 0.7 && seen.h > 0.7, `spread over ${seen.w} by ${seen.h}`);
  // The words are a little smaller when repeated, so the dots do not multiply exactly.
  assert.ok(seen.count > one.count * out.copies * 0.5 && seen.count < one.count * out.copies * 1.5, `${seen.count} dots for ${out.copies} copies of ${one.count}`);
});

test('light is fainter than medium, and medium fainter than strong; the words stay the same size', async () => {
  open(await textPdf('WM', 1));
  const [light, medium, strong] = (['light', 'medium', 'strong'] as const).map((strength) => red(watermark('a', { ...RED, strength }).bytes));
  assert.ok(light.strongest < medium.strongest && medium.strongest < strong.strongest, `${light.strongest}, ${medium.strongest}, ${strong.strongest}`);
  assert.ok(light.strongest > 20 && strong.strongest < 160);
  assert.ok(Math.abs(light.pw - strong.pw) <= 2);
});

test('grey and blue are not red, and are there', async () => {
  open(await textPdf('WM', 1));
  for (const colour of ['grey', 'blue'] as const) {
    const out = watermark('a', { ...RED, colour });
    assert.equal(red(out.bytes).count, 0);
    open(out.bytes);
    assert.ok(pageText('a', 0).includes('CONFIDENTIAL'));
    open(await textPdf('WM', 1));
  }
});

test('every page gets the words, long words are fitted, and the file that is open is not changed', async () => {
  open(await textPdf('WM', 4));
  const words = 'Copy for Alex Morgan, 25 December 2026, not to be passed on';
  const out = watermark('a', { ...RED, text: `  ${words}\n`, angle: 'up' });
  assert.equal(out.pages, 4);
  for (let i = 0; i < 4; i++) {
    const seen = red(out.bytes, i);
    assert.ok(seen.count > 300, `page ${i + 1}`);
    assert.ok(seen.w < 0.95 && seen.h < 0.95, `page ${i + 1}: the words fit, ${seen.w} by ${seen.h}`);
  }
  assert.ok(!pageText('a', 0).includes('Alex Morgan'), 'the open file still has no watermark');
  open(out.bytes);
  for (let i = 0; i < 4; i++) assert.ok(pageText('a', i).replace(/\s+/g, '').includes(words.replace(/\s+/g, '')), `page ${i + 1}: ${pageText('a', i)}`);
  assert.equal(watermarkWords('  a \n b\t c  '), 'a b c');
});

test('the preview shows the page with the words on it and changes nothing', async () => {
  open(await textPdf('WM', 3));
  const view = watermarkPreview('a', { ...RED, position: 'all', size: 'medium' }, 1, 400);
  assert.equal(view.width, 400);
  assert.ok(view.copies >= 2);
  assert.ok(view.bytes[0] === 0xff && view.bytes[1] === 0xd8, 'a JPEG');
  assert.ok(!pageText('a', 1).includes('CONFIDENTIAL'));
  assert.throws(() => watermarkPreview('a', RED, 3, 400), /does not exist/);
});

test('no words, and words the engine has no letters for without a picture of them, are refused in plain words', async () => {
  open(await textPdf('WM', 1));
  assert.throws(() => watermark('a', { ...RED, text: '   ' }), /Type the words/);
  assert.throws(() => watermark('a', { ...RED, text: '機密' }), /could not be drawn/);
});

/** A picture 400 by 80: its left half dark green, its right half light green. Stands for the picture of words the screen draws. */
function twoHalves(): Uint8Array {
  const [width, height] = [400, 80];
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(x < width / 2 ? [0, 90, 0] : [150, 230, 150], y * (1 + width * 3) + 1 + x * 3);
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

test('a picture of words lies the right way round: its left end on the left, on a page stored any way round', async () => {
  for (const turn of [0, 90, 180, 270] as const) {
    open(await textPdf('WM', 1, { turn }));
    const out = watermark('a', { ...RED, text: '機密', picture: twoHalves(), strength: 'strong', angle: 'flat' });
    const doc = m.Document.openDocument(out.bytes, 'application/pdf');
    const page = doc.loadPage(0);
    const pix = page.toPixmap(m.Matrix.identity, m.ColorSpace.DeviceRGB, false, true);
    const [w, h, data] = [pix.getWidth(), pix.getHeight(), pix.getPixels()];
    const n = data.length / (w * h);
    // Green dots: the darker ones are the picture's left half, the lighter ones its right half.
    const halves = { dark: { x: 0, y: 0, count: 0 }, light: { x: 0, y: 0, count: 0 } };
    let [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * n;
        if (data[i + 1] - Math.max(data[i], data[i + 2]) < 8) continue;
        const half = data[i] < 180 ? halves.dark : halves.light;
        half.x += x; half.y += y; half.count++;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
    pix.destroy();
    page.destroy();
    doc.destroy();
    assert.ok(halves.dark.count > 1000 && halves.light.count > 1000, `turn ${turn}: ${halves.dark.count} dark and ${halves.light.count} light dots`);
    const [dark, light] = [halves.dark, halves.light].map((half) => [half.x / half.count / w, half.y / half.count / h]);
    assert.ok(dark[0] < light[0] - 0.1, `turn ${turn}: the dark half at ${dark} is left of the light half at ${light}`);
    assert.ok(Math.abs(dark[1] - light[1]) < 0.01, `turn ${turn}: both halves at the same height`);
    // Five times as wide as high, as the picture is, and in the middle of the page.
    const shape = (x1 + 1 - x0) / (y1 + 1 - y0);
    assert.ok(shape > 4.3 && shape < 5.7, `turn ${turn}: ${x1 + 1 - x0} by ${y1 + 1 - y0}`);
    assert.ok(Math.abs((x0 + x1) / 2 / w - 0.5) < 0.02 && Math.abs((y0 + y1) / 2 / h - 0.5) < 0.02, `turn ${turn}: in the middle`);
  }
});

test('words in another writing system go on as a picture of them, placed and turned like text', async () => {
  for (const turn of [0, 90] as const) {
    open(await textPdf('WM', 1, { turn }));
    const out = watermark('a', { ...RED, text: '機密', picture: twoHalves(), strength: 'strong', angle: 'up' });
    assert.equal(out.asPicture, true);
    const doc = m.Document.openDocument(out.bytes, 'application/pdf');
    const page = doc.loadPage(0);
    const pix = page.toPixmap(m.Matrix.identity, m.ColorSpace.DeviceRGB, false, true);
    const [w, h, data] = [pix.getWidth(), pix.getHeight(), pix.getPixels()];
    const n = data.length / (w * h);
    let [x0, y0, x1, y1, sx, sy, sxy, count] = [w, h, -1, -1, 0, 0, 0, 0];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * n;
        // The green dots of the picture.
        if (data[i + 1] - Math.max(data[i], data[i + 2]) < 8) continue;
        count++;
        sx += x; sy += y; sxy += x * y;
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }
    pix.destroy();
    page.destroy();
    doc.destroy();
    assert.ok(count > 500, `turn ${turn}: ${count} dots of the picture`);
    assert.ok(Math.abs((x0 + x1) / 2 / w - 0.5) < 0.03 && Math.abs((y0 + y1) / 2 / h - 0.5) < 0.03, `turn ${turn}: in the middle`);
    assert.ok(sxy / count - (sx / count) * (sy / count) < -100, `turn ${turn}: rising to the right`);
  }
});
