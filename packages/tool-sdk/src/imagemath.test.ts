// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_DOTS, drawable, fitLongest, qualityAt, qualityWords, savedPercent, scaleBy } from './imagemath.ts';

test('fits the longest side and keeps the shape', () => {
  assert.deepEqual(fitLongest({ width: 4000, height: 3000 }, 1000), { width: 1000, height: 750 });
  assert.deepEqual(fitLongest({ width: 3000, height: 4000 }, 1000), { width: 750, height: 1000 });
  assert.deepEqual(fitLongest({ width: 640, height: 400 }, 320), { width: 320, height: 200 });
  assert.deepEqual(fitLongest({ width: 1000, height: 3 }, 100), { width: 100, height: 1 }, 'never less than one dot');
});

test('never makes a picture larger', () => {
  assert.deepEqual(fitLongest({ width: 640, height: 400 }, 1920), { width: 640, height: 400 });
  assert.deepEqual(fitLongest({ width: 640, height: 400 }, 640), { width: 640, height: 400 });
  assert.deepEqual(fitLongest({ width: 640, height: 400 }, 0), { width: 640, height: 400 });
  assert.deepEqual(scaleBy({ width: 640, height: 400 }, 250), { width: 640, height: 400 });
});

test('scales by percent', () => {
  assert.deepEqual(scaleBy({ width: 640, height: 400 }, 50), { width: 320, height: 200 });
  assert.deepEqual(scaleBy({ width: 640, height: 400 }, 25), { width: 160, height: 100 });
  assert.deepEqual(scaleBy({ width: 3, height: 3 }, 1), { width: 1, height: 1 });
});

test('a picture too large for a phone to draw is brought under the limit', () => {
  const big = drawable({ width: 8000, height: 6000 });
  assert.ok(big.width * big.height <= MAX_DOTS);
  assert.ok(Math.abs(big.width / big.height - 8000 / 6000) < 0.01);
  assert.deepEqual(drawable({ width: 4000, height: 3000 }), { width: 4000, height: 3000 });
});

test('the slider maps evenly from best quality to smallest file', () => {
  assert.equal(qualityAt(0), 0.95);
  assert.equal(qualityAt(50), 0.65);
  assert.equal(qualityAt(100), 0.35);
  assert.equal(qualityAt(-5), 0.95);
  assert.equal(qualityAt(400), 0.35);
  for (let v = 1; v <= 100; v++) assert.ok(qualityAt(v) <= qualityAt(v - 1), `quality rises at ${v}`);
  assert.match(qualityWords(0), /Best quality/);
  assert.match(qualityWords(50), /Good quality/);
  assert.match(qualityWords(100), /Smallest file/);
});

test('the saving is a whole percent, and never negative', () => {
  assert.equal(savedPercent(1000, 250), 75);
  assert.equal(savedPercent(1000, 1000), 0);
  assert.equal(savedPercent(1000, 1200), 0);
  assert.equal(savedPercent(0, 10), 0);
});
