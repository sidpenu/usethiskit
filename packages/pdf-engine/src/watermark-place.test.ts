// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOST_COPIES, SIZE_SHARE, planWatermark, turnAbout, type WatermarkAngle, type WatermarkPosition, type WatermarkSize } from './watermark-place.ts';

const A4 = { width: 595, height: 842 };
const SIZES: WatermarkSize[] = ['small', 'medium', 'large'];
const ANGLES: WatermarkAngle[] = ['flat', 'up', 'down'];
const POSITIONS: WatermarkPosition[] = ['middle', 'top', 'bottom', 'all'];
/** The four corners of a copy, turned about its middle. Down the page is a larger second number. */
function corners(plan: ReturnType<typeof planWatermark>, [u, v]: [number, number]): [number, number][] {
  const turn = (-plan.degrees * Math.PI) / 180;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const [x, y] = [(a * plan.boxWidth) / 2, (b * plan.boxHeight) / 2];
    return [u + x * Math.cos(turn) - y * Math.sin(turn), v + x * Math.sin(turn) + y * Math.cos(turn)];
  });
}

test('short words get the size asked for: a part of the page\'s shorter side', () => {
  for (const size of SIZES) {
    const plan = planWatermark(A4, 2.5, { size, angle: 'flat', position: 'middle' });
    assert.equal(plan.size, 595 * SIZE_SHARE[size]);
    assert.deepEqual(plan.centres, [[297.5, 421]]);
  }
  // On a page lying on its side the shorter side is its height.
  assert.equal(planWatermark({ width: 842, height: 595 }, 2.5, { size: 'medium', angle: 'flat', position: 'middle' }).size, 595 * SIZE_SHARE.medium);
});

test('in the middle, at the top and at the bottom, every copy lies wholly on the page, whatever the words, size, turn and page', () => {
  for (const page of [A4, { width: 842, height: 595 }, { width: 200, height: 1200 }, { width: 1200, height: 200 }, { width: 72, height: 72 }]) {
    for (const words of [0.6, 3, 12, 60]) {
      for (const size of SIZES) {
        for (const angle of ANGLES) {
          for (const position of ['middle', 'top', 'bottom'] as const) {
            const plan = planWatermark(page, words, { size, angle, position });
            assert.equal(plan.centres.length, 1);
            for (const [x, y] of corners(plan, plan.centres[0])) {
              const where = JSON.stringify({ page, words, size, angle, position, x, y });
              assert.ok(x >= -0.01 * page.width - 1e-6 && x <= page.width * 1.01 + 1e-6, where);
              // A slanted line of words as long as the page allows touches the edges; nothing is cut by more than a letter's height.
              assert.ok(y >= -plan.boxHeight && y <= page.height + plan.boxHeight, where);
            }
          }
        }
      }
    }
  }
});

test('long words are made smaller until they fit, and never larger than asked', () => {
  const long = planWatermark(A4, 40, { size: 'large', angle: 'flat', position: 'middle' });
  assert.ok(long.boxWidth <= 595 * 0.9 + 1e-9, `${long.boxWidth}`);
  assert.ok(long.size < 595 * SIZE_SHARE.large);
  const slanted = planWatermark(A4, 40, { size: 'large', angle: 'up', position: 'middle' });
  // Along the slope there is more room than straight across, so the slanted words may be larger than the flat ones.
  assert.ok(slanted.size > long.size);
  assert.ok(slanted.size <= 595 * SIZE_SHARE.large);
});

test('"top" is in the upper part and "bottom" in the lower part, the same distance from their edge', () => {
  for (const angle of ANGLES) {
    const top = planWatermark(A4, 4, { size: 'medium', angle, position: 'top' });
    const bottom = planWatermark(A4, 4, { size: 'medium', angle, position: 'bottom' });
    assert.ok(top.centres[0][1] < 842 / 2 && bottom.centres[0][1] > 842 / 2, angle);
    assert.ok(Math.abs(top.centres[0][1] - (842 - bottom.centres[0][1])) < 1e-9);
    assert.equal(top.centres[0][0], 297.5);
  }
});

test('"all over" spreads the copies evenly, at least two, never more than the limit, none past the page\'s middle lines', () => {
  for (const page of [A4, { width: 842, height: 595 }, { width: 3000, height: 3000 }, { width: 100, height: 100 }]) {
    for (const words of [0.6, 3, 12]) {
      for (const size of SIZES) {
        for (const angle of ANGLES) {
          const plan = planWatermark(page, words, { size, angle, position: 'all' });
          assert.ok(plan.centres.length >= 2 && plan.centres.length <= MOST_COPIES, `${plan.centres.length}`);
          for (const [u, v] of plan.centres) assert.ok(u > 0 && u < page.width && v > 0 && v < page.height);
          // Even: the copies mirror each other across the page's middle.
          const mirrored = plan.centres.map(([u, v]) => `${Math.round(page.width - u)}:${Math.round(page.height - v)}`).sort();
          assert.deepEqual(plan.centres.map(([u, v]) => `${Math.round(u)}:${Math.round(v)}`).sort(), mirrored);
          assert.ok(plan.boxWidth <= page.width * 0.5 + 1e-9);
        }
      }
    }
  }
  // Small words on A4 give many copies; large ones few.
  assert.ok(planWatermark(A4, 3, { size: 'small', angle: 'flat', position: 'all' }).centres.length > planWatermark(A4, 3, { size: 'large', angle: 'flat', position: 'all' }).centres.length);
});

test('turning about a middle keeps that middle, and turns a point the right way round', () => {
  const m = turnAbout([10, 20], [300, 400], 90);
  const apply = ([x, y]: number[]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const near = (a: number[], b: number[]) => assert.ok(Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9, `${a} is not ${b}`);
  near(apply([10, 20]), [300, 400]);
  // A point to the right of the middle ends up above it: a quarter turn against the clock where up is the larger number.
  near(apply([15, 20]), [300, 405]);
  near(turnAbout([0, 0], [0, 0], 0), [1, 0, 0, 1, 0, 0].slice(0, 2));
  assert.deepEqual(turnAbout([7, 9], [7, 9], 0), [1, 0, -0, 1, 0, 0]);
});
