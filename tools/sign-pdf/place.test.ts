// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitToShape, inkBounds, onPage, tapBox, toDots, toSpot } from './place.ts';

const A4 = { width: 1100, height: 1556 };
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} is not ${b}`);

test('a dragged box becomes the signature\'s own shape, never larger than what was dragged', () => {
  for (const ratio of [0.2, 0.5, 1, 2]) {
    for (const [w, h] of [[400, 80], [80, 400], [300, 300], [3, 900]]) {
      const fit = fitToShape({ x: 10, y: 20, w, h }, ratio);
      near(fit.h / fit.w, ratio, 'shape');
      assert.ok(fit.w <= Math.max(1, w) + 1e-9 && fit.h <= Math.max(ratio, h) + 1e-9, `${w}x${h} at ${ratio}`);
      assert.deepEqual([fit.x, fit.y], [10, 20]);
    }
  }
});

test('a tap puts the middle of the signature under the finger, and keeps all of it on the page', () => {
  const middle = tapBox(550, 700, A4, 0.4);
  near(middle.x + middle.w / 2, 550, 'middle across');
  near(middle.y + middle.h / 2, 700, 'middle down');
  for (const [x, y] of [[0, 0], [1100, 1556], [1100, 0], [0, 1556], [5, 1550]]) {
    const box = tapBox(x, y, A4, 0.4);
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= A4.width + 1e-9 && box.y + box.h <= A4.height + 1e-9, `${x},${y}`);
    near(box.h / box.w, 0.4, 'shape');
  }
  // A tall signature is made narrower, so it never covers more than half the page's height.
  const tall = tapBox(550, 700, A4, 6);
  assert.ok(tall.h <= A4.height * 0.5 + 1e-9);
});

test('a spot survives the trip to parts of the page and back', () => {
  const box = { x: 123, y: 456, w: 300, h: 120 };
  const back = toDots(toSpot(box, A4), A4, 0.4);
  for (const key of ['x', 'y', 'w', 'h'] as const) near(back[key], box[key], key);
});

test('the same spot on a page of another shape keeps the signature\'s shape and stays on the page', () => {
  const spot = { x: 0.6, y: 0.85, w: 0.3 };
  for (const page of [{ width: 595, height: 842 }, { width: 842, height: 595 }, { width: 200, height: 2000 }, { width: 2000, height: 200 }]) {
    for (const ratio of [0.3, 1, 2.5]) {
      const at = onPage(spot, page, ratio);
      near((at.h * page.height) / (at.w * page.width), ratio, 'shape in real units');
      assert.ok(at.x >= 0 && at.y >= 0 && at.x + at.w <= 1 + 1e-9 && at.y + at.h <= 1 + 1e-9, JSON.stringify({ page, ratio, at }));
    }
  }
  // On the page it was placed on, and with room around it, nothing moves.
  assert.deepEqual(onPage({ x: 0.1, y: 0.1, w: 0.3 }, { width: 595, height: 842 }, 0.5), { x: 0.1, y: 0.1, w: 0.3, h: (0.3 * 0.5 * 595) / 842 });
});

test('the box around the drawn lines holds every point, and nothing drawn gives no box', () => {
  assert.equal(inkBounds([], 4), null);
  assert.equal(inkBounds([[]], 4), null);
  assert.deepEqual(inkBounds([[{ x: 10, y: 20 }, { x: 50, y: 5 }], [{ x: 30, y: 60 }]], 4), { x: 6, y: 1, w: 48, h: 63 });
  assert.deepEqual(inkBounds([[{ x: 7, y: 7 }]], 3), { x: 4, y: 4, w: 6, h: 6 });
});
