// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLook, levels } from './scanlook.ts';

/** A "photo of a page": greyish, slightly yellow paper with a block of dark blue ink, and one red stamp. */
function page(width = 40, height = 30): Uint8ClampedArray {
  const dots = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const ink = y >= 10 && y < 14 && x >= 5 && x < 35;
      const stamp = y >= 22 && y < 26 && x >= 28 && x < 34;
      dots.set(ink ? [40, 45, 90, 255] : stamp ? [200, 40, 40, 255] : [205, 198, 180, 255], i);
    }
  }
  return dots;
}
const at = (dots: Uint8ClampedArray, x: number, y: number, width = 40) => [...dots.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

test('"photo" changes nothing at all', () => {
  const before = page();
  const after = page();
  applyLook(after, 'photo');
  assert.deepEqual(after, before);
});

test('the paper and the ink of a page are found from how light its dots are', () => {
  const found = levels(page());
  assert.ok(found.paper > 190 && found.paper < 205, `paper ${found.paper}`);
  assert.ok(found.ink < 60, `ink ${found.ink}`);
});

test('"grey" takes the colour out, makes the paper white and the ink black, and keeps what lies between as grey', () => {
  const dots = page();
  applyLook(dots, 'grey');
  assert.deepEqual(at(dots, 2, 2), [255, 255, 255, 255], 'paper');
  assert.deepEqual(at(dots, 10, 11), [0, 0, 0, 255], 'ink');
  const stamp = at(dots, 30, 23);
  assert.ok(stamp[0] === stamp[1] && stamp[1] === stamp[2], 'the red stamp has no colour left');
  assert.ok(stamp[0] > 40 && stamp[0] < 160, `the stamp is a middle grey, got ${stamp[0]}`);
  for (let i = 0; i < dots.length; i += 4) assert.ok(dots[i] === dots[i + 1] && dots[i + 1] === dots[i + 2] && dots[i + 3] === 255);
});

test('"ink" leaves almost only black and white', () => {
  const dots = page();
  applyLook(dots, 'ink');
  assert.deepEqual(at(dots, 2, 2), [255, 255, 255, 255]);
  assert.deepEqual(at(dots, 10, 11), [0, 0, 0, 255]);
  assert.equal(at(dots, 30, 23)[0], 0, 'the stamp, darker than the middle, becomes black');
  let between = 0;
  for (let i = 0; i < dots.length; i += 4) if (dots[i] > 0 && dots[i] < 255) between++;
  assert.equal(between, 0);
});

test('a picture of one flat colour is not torn apart: it stays as light as it was, without its colour', () => {
  const flat = new Uint8ClampedArray(16 * 4);
  for (let i = 0; i < flat.length; i += 4) flat.set([120, 130, 110, 255], i);
  assert.deepEqual(levels(flat), { ink: 0, paper: 255 });
  applyLook(flat, 'grey');
  const v = Math.round((120 * 299 + 130 * 587 + 110 * 114) / 1000);
  assert.deepEqual([...flat.subarray(0, 4)], [v, v, v, 255]);
});

test('see-through dots keep how see-through they are, and a large picture is done quickly', () => {
  const dots = new Uint8ClampedArray(2000 * 1500 * 4);
  for (let i = 0; i < dots.length; i += 4) dots.set(i % 40 === 0 ? [30, 30, 30, 128] : [220, 220, 220, 255], i);
  const started = performance.now();
  applyLook(dots, 'grey');
  assert.ok(performance.now() - started < 2000, 'three million dots in under two seconds');
  assert.equal(dots[3], 128);
  assert.equal(dots[7], 255);
});
