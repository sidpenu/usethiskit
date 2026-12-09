// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampBox, hideRegions, type Box, type Style } from './core.ts';

const W = 120;
const H = 90;

/** A picture where every dot is different, so any dot that survives is recognisable. */
function picture(seed = 1): Uint8ClampedArray {
  const data = new Uint8ClampedArray(W * H * 4);
  let s = (seed * 2654435761) >>> 0;
  for (let i = 0; i < data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    data[i] = s >>> 24;
    data[i + 1] = (s >>> 16) & 255;
    data[i + 2] = (s >>> 8) & 255;
    data[i + 3] = 200;
  }
  return data;
}
const dot = (data: Uint8ClampedArray, x: number, y: number) => Array.from(data.subarray((y * W + x) * 4, (y * W + x) * 4 + 4));
const inside = (b: Box, x: number, y: number) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
const BOX: Box = { x: 20, y: 10, w: 60, h: 40 };

for (const style of ['black', 'blur', 'pixelate'] as Style[]) {
  test(`${style}: every dot inside the box is replaced and every dot outside is untouched`, () => {
    const before = picture();
    const after = before.slice();
    const covered = hideRegions(after, W, H, [BOX], { style });
    assert.equal(covered, 60 * 40);
    let same = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (inside(BOX, x, y)) {
          assert.equal(dot(after, x, y)[3], 255, 'covered dots are fully solid');
          if (dot(after, x, y).slice(0, 3).join() === dot(before, x, y).slice(0, 3).join()) same++;
        } else assert.deepEqual(dot(after, x, y), dot(before, x, y), `dot ${x},${y} outside the box changed`);
      }
    }
    // With random colours a handful of dots can land on their old colour by chance. Not more.
    assert.ok(same < 5, `${same} covered dots kept their old colour`);
  });
}

test('black out leaves pure black', () => {
  const data = picture();
  hideRegions(data, W, H, [BOX], { style: 'black' });
  for (let y = BOX.y; y < BOX.y + BOX.h; y++) for (let x = BOX.x; x < BOX.x + BOX.w; x++) assert.deepEqual(dot(data, x, y), [0, 0, 0, 255]);
});

test('pixelate gives each square one colour, the average of what was there', () => {
  const before = picture();
  const after = before.slice();
  hideRegions(after, W, H, [BOX], { style: 'pixelate' });
  // The box is 60 by 40, so its squares are 16 wide (the smallest allowed, since 40 / 3 is less).
  let red = 0;
  for (let y = 10; y < 26; y++) for (let x = 20; x < 36; x++) red += before[(y * W + x) * 4];
  const expected = Math.round(red / 256);
  for (let y = 10; y < 26; y++) for (let x = 20; x < 36; x++) assert.equal(after[(y * W + x) * 4], expected);
});

for (const style of ['blur', 'pixelate'] as Style[]) {
  test(`${style}: the result depends only on the average of each square, not on the detail inside it`, () => {
    const a = picture();
    const b = a.slice();
    // Swap two dots that sit in the same square. The detail changes, the average does not.
    const p = (12 * W + 22) * 4;
    const q = (20 * W + 30) * 4;
    for (let k = 0; k < 4; k++) [b[p + k], b[q + k]] = [b[q + k], b[p + k]];
    assert.notDeepEqual(a, b);
    hideRegions(a, W, H, [BOX], { style });
    hideRegions(b, W, H, [BOX], { style });
    assert.deepEqual(a, b);
  });
}

test('a larger box uses larger squares', () => {
  const data = picture();
  hideRegions(data, W, H, [{ x: 0, y: 0, w: 120, h: 90 }], { style: 'pixelate' });
  // Squares are 30 wide (90 / 3): the first 30 dots of a row share one colour, the 31st starts the next.
  assert.deepEqual(dot(data, 0, 0), dot(data, 29, 29));
  assert.notDeepEqual(dot(data, 29, 0), dot(data, 30, 0));
});

test('boxes that reach past the edge are cut to the picture, and ones outside it are ignored', () => {
  assert.deepEqual(clampBox({ x: -10, y: -10, w: 30, h: 30 }, W, H), { x: 0, y: 0, w: 20, h: 20 });
  assert.deepEqual(clampBox({ x: 100, y: 80, w: 50, h: 50 }, W, H), { x: 100, y: 80, w: 20, h: 10 });
  assert.deepEqual(clampBox({ x: 50, y: 50, w: -20, h: -10 }, W, H), { x: 30, y: 40, w: 20, h: 10 }, 'a box drawn backwards');
  assert.deepEqual(clampBox({ x: 10.4, y: 10.6, w: 5.2, h: 5.2 }, W, H), { x: 10, y: 10, w: 6, h: 6 }, 'fractions are rounded outward, never inward');
  assert.equal(clampBox({ x: 500, y: 0, w: 10, h: 10 }, W, H), null);
  assert.equal(clampBox({ x: 0, y: 0, w: 0, h: 10 }, W, H), null);
  assert.equal(clampBox({ x: Number.NaN, y: 0, w: 10, h: 10 }, W, H), null);
  const before = picture();
  const after = before.slice();
  assert.equal(hideRegions(after, W, H, [{ x: 500, y: 500, w: 10, h: 10 }], { style: 'black' }), 0);
  assert.deepEqual(after, before);
});

test('several boxes, also overlapping ones, are all covered', () => {
  const data = picture();
  hideRegions(data, W, H, [BOX, { x: 70, y: 40, w: 40, h: 40 }], { style: 'black' });
  assert.deepEqual(dot(data, 25, 15), [0, 0, 0, 255]);
  assert.deepEqual(dot(data, 75, 45), [0, 0, 0, 255]);
  assert.deepEqual(dot(data, 105, 75), [0, 0, 0, 255]);
  assert.notDeepEqual(dot(data, 5, 5), [0, 0, 0, 255]);
});

test('pixels of the wrong length and unknown styles are refused', () => {
  assert.throws(() => hideRegions(new Uint8ClampedArray(10), W, H, [BOX], { style: 'black' }), /could not be read/);
  assert.throws(() => hideRegions(picture(), W, H, [BOX], { style: 'hide' as Style }), /Choose Black out/);
});

// ---------- ovals ----------

const OVAL: Box = { ...BOX, shape: 'oval' };
const CX = BOX.x + BOX.w / 2;
const CY = BOX.y + BOX.h / 2;
/** The middle of the dot is inside the ellipse: it must be covered. */
const centreIn = (x: number, y: number) => ((x + 0.5 - CX) / (BOX.w / 2)) ** 2 + ((y + 0.5 - CY) / (BOX.h / 2)) ** 2 < 1;
/** Not even the corner of the dot nearest the middle reaches the ellipse: it must be left alone. */
const wholeOut = (x: number, y: number) => {
  const nx = Math.min(x + 1, Math.max(x, CX));
  const ny = Math.min(y + 1, Math.max(y, CY));
  return ((nx - CX) / (BOX.w / 2)) ** 2 + ((ny - CY) / (BOX.h / 2)) ** 2 >= 1;
};

for (const style of ['black', 'blur', 'pixelate'] as Style[]) {
  test(`${style} in an oval: dots inside the ellipse are replaced, the box's corners and everything outside are untouched`, () => {
    const before = picture(3);
    const after = before.slice();
    const covered = hideRegions(after, W, H, [OVAL], { style });
    let inCount = 0;
    let outInBox = 0;
    let same = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (inside(BOX, x, y) && centreIn(x, y)) {
          inCount++;
          assert.equal(dot(after, x, y)[3], 255, `dot ${x},${y} in the ellipse is solid`);
          if (style === 'black') assert.deepEqual(dot(after, x, y), [0, 0, 0, 255]);
          if (dot(after, x, y).slice(0, 3).join() === dot(before, x, y).slice(0, 3).join()) same++;
        } else if (!inside(BOX, x, y) || wholeOut(x, y)) {
          if (inside(BOX, x, y)) outInBox++;
          assert.deepEqual(dot(after, x, y), dot(before, x, y), `dot ${x},${y} outside the ellipse changed`);
        }
      }
    }
    assert.ok(same < 5, `${same} covered dots kept their old colour`);
    // The corners of a box hold about a fifth of it. They were checked, and the count matches the ellipse.
    assert.ok(outInBox > 400, `only ${outInBox} corner dots were checked`);
    for (const [x, y] of [[20, 10], [79, 10], [20, 49], [79, 49]]) assert.deepEqual(dot(after, x, y), dot(before, x, y), `corner ${x},${y}`);
    assert.ok(covered >= inCount && covered < 60 * 40 - 400, `covered ${covered}, ellipse ${inCount}`);
  });
}

for (const style of ['blur', 'pixelate'] as Style[]) {
  test(`${style} in an oval still depends only on the average of each square`, () => {
    const a = picture(4);
    const b = a.slice();
    // Two dots of the first square: one inside the ellipse, one in the corner outside it. Swapping them keeps the average.
    const p = (25 * W + 30) * 4;
    const q = (10 * W + 20) * 4;
    assert.ok(centreIn(30, 25) && wholeOut(20, 10));
    for (let k = 0; k < 4; k++) [b[p + k], b[q + k]] = [b[q + k], b[p + k]];
    hideRegions(a, W, H, [OVAL], { style });
    hideRegions(b, W, H, [OVAL], { style });
    // Inside the ellipse the two results are identical. Only the corner dot, which is not covered, differs: it shows what was swapped there.
    let differ = 0;
    for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) differ++;
    assert.equal(differ, 1);
  });
}

test('an oval that reaches past the edge is cut to the picture, and keeps its shape', () => {
  const before = picture(5);
  const after = before.slice();
  // An ellipse centred on the top-left corner: only its lower-right quarter is in the picture.
  hideRegions(after, W, H, [{ x: -40, y: -30, w: 80, h: 60, shape: 'oval' }], { style: 'black' });
  assert.deepEqual(dot(after, 0, 0), [0, 0, 0, 255]);
  assert.deepEqual(dot(after, 10, 10), [0, 0, 0, 255]);
  assert.deepEqual(dot(after, 38, 28), dot(before, 38, 28), 'outside the ellipse, inside the box');
  assert.deepEqual(dot(after, 45, 5), dot(before, 45, 5), 'outside the box');
});
