// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cropRect, frameAtShare, keepInside, largestFrame, moveFrame, outputSize, resizeToward, shareOf, SMALLEST_SHARE } from './cropmath.ts';

const wide = { width: 1600, height: 900 };
const tall = { width: 900, height: 1600 };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('the largest frame of a shape fits the picture and sits in its middle', () => {
  assert.deepEqual(largestFrame(wide, 1), { x: 350, y: 0, width: 900, height: 900 });
  assert.deepEqual(largestFrame(tall, 1), { x: 0, y: 350, width: 900, height: 900 });
  assert.deepEqual(largestFrame(wide, 16 / 9), { x: 0, y: 0, width: 1600, height: 900 });
  const portrait = largestFrame(wide, 35 / 45);
  near(portrait.height, 900);
  near(portrait.width, 700);
  near(portrait.x, 450);
  const story = largestFrame({ width: 3000, height: 3000 }, 9 / 16);
  near(story.width / story.height, 9 / 16);
  near(story.height, 3000);
  assert.deepEqual(largestFrame(wide, 0), largestFrame(wide, 1), 'a nonsense shape becomes a square');
});

test('a frame is kept inside the picture when moved', () => {
  const frame = { x: 100, y: 100, width: 400, height: 400 };
  assert.deepEqual(moveFrame(frame, 50, -20, wide), { x: 150, y: 80, width: 400, height: 400 });
  assert.deepEqual(moveFrame(frame, -5000, -5000, wide), { x: 0, y: 0, width: 400, height: 400 });
  assert.deepEqual(moveFrame(frame, 5000, 5000, wide), { x: 1200, y: 500, width: 400, height: 400 });
  assert.deepEqual(keepInside({ x: -3, y: 700, width: 400, height: 400 }, wide), { x: 0, y: 500, width: 400, height: 400 });
});

test('a frame changes size around its middle, keeps its shape and stays inside', () => {
  const full = largestFrame(wide, 1);
  const half = frameAtShare(full, 0.5, wide, 1);
  assert.deepEqual(half, { x: 575, y: 225, width: 450, height: 450 });
  assert.equal(shareOf(half, wide, 1), 0.5);
  // Near an edge, growing pushes it back inside instead of leaving the picture.
  const corner = frameAtShare({ x: 0, y: 0, width: 100, height: 100 }, 0.8, wide, 1);
  assert.deepEqual(corner, { x: 0, y: 0, width: 720, height: 720 });
  // Never smaller than the smallest share, never larger than the largest frame.
  assert.equal(frameAtShare(full, 0, wide, 1).width, 900 * SMALLEST_SHARE);
  assert.equal(frameAtShare(full, 7, wide, 1).width, 900);
  const shaped = frameAtShare(largestFrame(wide, 16 / 9), 0.3, wide, 16 / 9);
  near(shaped.width / shaped.height, 16 / 9);
});

test('dragging the corner resizes from the top left corner and keeps the shape', () => {
  const frame = { x: 100, y: 100, width: 400, height: 400 };
  assert.deepEqual(resizeToward(frame, 700, 300, wide, 1), { x: 100, y: 100, width: 600, height: 600 });
  // It stops at the bottom of the picture.
  assert.deepEqual(resizeToward(frame, 5000, 5000, wide, 1), { x: 100, y: 100, width: 800, height: 800 });
  // And never shrinks below the smallest share.
  assert.equal(resizeToward(frame, 0, 0, wide, 1).width, 90);
  const portrait = resizeToward({ x: 0, y: 0, width: 35, height: 45 }, 350, 450, wide, 35 / 45);
  near(portrait.width / portrait.height, 35 / 45);
  near(portrait.height, 450);
});

test('the part cut out is in whole dots and inside the picture', () => {
  assert.deepEqual(cropRect({ x: 349.6, y: 0.4, width: 900.2, height: 899.7 }, wide), { x: 350, y: 0, width: 900, height: 900 });
  assert.deepEqual(cropRect({ x: 1599.9, y: 899.9, width: 10, height: 10 }, wide), { x: 1599, y: 899, width: 1, height: 1 });
});

test('a part is saved at the wanted size, and never made larger', () => {
  assert.deepEqual(outputSize({ width: 2000, height: 2000 }, { width: 1080, height: 1080 }), { size: { width: 1080, height: 1080 }, smaller: false });
  assert.deepEqual(outputSize({ width: 1080, height: 1080 }, { width: 1080, height: 1080 }), { size: { width: 1080, height: 1080 }, smaller: false });
  assert.deepEqual(outputSize({ width: 600, height: 600 }, { width: 1080, height: 1080 }), { size: { width: 600, height: 600 }, smaller: true });
  assert.deepEqual(outputSize({ width: 960, height: 540 }, { width: 1920, height: 1080 }), { size: { width: 960, height: 540 }, smaller: true });
  // A part one dot off the shape is still saved in the wanted shape.
  assert.deepEqual(outputSize({ width: 961, height: 540 }, { width: 1920, height: 1080 }), { size: { width: 960, height: 540 }, smaller: true });
});
