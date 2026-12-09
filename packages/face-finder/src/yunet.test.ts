// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INPUT, STRIDES, coverFor, decode, fitScale, isCovered, merge, planTiles, toInput, toPicture, type Face, type Tables } from './yunet.ts';

/** Empty tables of the right sizes, as the model gives them for a picture with no face. */
function emptyTables(size = INPUT): Record<string, Float32Array> {
  const out: Record<string, Float32Array> = {};
  for (const s of STRIDES) {
    const cells = (size / s) * (size / s);
    out[`cls_${s}`] = new Float32Array(cells);
    out[`obj_${s}`] = new Float32Array(cells);
    out[`bbox_${s}`] = new Float32Array(cells * 4);
    out[`kps_${s}`] = new Float32Array(cells * 10);
  }
  return out;
}

/** Puts one answer into a cell of one grid. */
function put(t: Record<string, Float32Array>, stride: number, row: number, col: number, cls: number, obj: number, box: [number, number, number, number], size = INPUT) {
  const i = row * (size / stride) + col;
  t[`cls_${stride}`][i] = cls;
  t[`obj_${stride}`][i] = obj;
  t[`bbox_${stride}`].set(box, i * 4);
}

const near = (a: number, b: number, d = 1e-4) => assert.ok(Math.abs(a - b) <= d, `${a} is not near ${b}`);

test('decode: a cell with no face gives nothing', () => {
  assert.deepEqual(decode(emptyTables(), 0.5), []);
});

test('decode: the score is the square root of class times object, and the threshold is inclusive', () => {
  const t = emptyTables();
  put(t, 8, 0, 0, 0.5625, 1, [0, 0, 0, 0]); // sqrt(0.5625) = 0.75, exact in the model's number format
  put(t, 8, 0, 1, 0.25, 1, [0, 0, 0, 0]); // sqrt(0.25) = 0.5
  const found = decode(t, 0.75);
  assert.equal(found.length, 1);
  near(found[0].score, 0.75);
});

test('decode: scores outside 0 to 1 are held to it, as OpenCV does', () => {
  const t = emptyTables();
  put(t, 32, 1, 1, 1.7, 2, [0, 0, 0, 0]);
  put(t, 32, 2, 2, -3, 0.9, [0, 0, 0, 0]);
  const found = decode(t, 0.1);
  assert.equal(found.length, 1);
  near(found[0].score, 1);
});

test('decode: the box is the cell plus the offset, its size e to the value, all times the cell size', () => {
  const t = emptyTables();
  // Grid of 16: row 10, column 20. Centre (20 + 0.5) × 16 = 328, (10 + 0.25) × 16 = 164.
  put(t, 16, 10, 20, 1, 1, [0.5, 0.25, Math.log(4), Math.log(5)]);
  const [face] = decode(t, 0.5);
  near(face.w, 64);
  near(face.h, 80);
  near(face.x, 328 - 32);
  near(face.y, 164 - 40);
});

test('decode: each of the three grids is read with its own cell size', () => {
  const t = emptyTables();
  put(t, 8, 79, 79, 1, 1, [0, 0, 0, 0]);
  put(t, 16, 39, 39, 1, 1, [0, 0, 0, 0]);
  put(t, 32, 19, 19, 1, 1, [0, 0, 0, 0]);
  const sizes = decode(t, 0.5).map((f) => [f.x + f.w / 2, f.w]);
  assert.deepEqual(sizes, [[632, 8], [624, 16], [608, 32]]);
});

test('decode: tables of the wrong size are refused, not misread', () => {
  const t: Tables = emptyTables();
  t.cls_16 = new Float32Array(10);
  assert.throws(() => decode(t, 0.5), /unexpected size/);
  const missing: Tables = emptyTables();
  delete missing.obj_32;
  assert.throws(() => decode(missing, 0.5), /no tables/);
});

test('decode: a broken value is skipped, not turned into a box', () => {
  const t = emptyTables();
  put(t, 8, 3, 3, 1, 1, [Number.NaN, 0, 0, 0]);
  put(t, 8, 4, 4, 1, 1, [0, 0, 1000, 0]);
  assert.deepEqual(decode(t, 0.5), []);
});

test('fitScale: a large part is shrunk to fit 640 on its longer side; a small one is never enlarged', () => {
  near(fitScale(4000, 3000), 0.16);
  near(fitScale(1000, 2000), 0.32);
  assert.equal(fitScale(300, 200), 1);
  assert.equal(fitScale(640, 640), 1);
});

test('toPicture: a box in the square goes back to dots of the picture', () => {
  const tile = { x: 1000, y: 500, w: 1280, h: 1280, scale: 0.5 };
  assert.deepEqual(toPicture({ x: 10, y: 20, w: 30, h: 40, score: 0.9 }, tile), { x: 1020, y: 540, w: 60, h: 80, score: 0.9 });
});

test('planTiles: a picture up to 960 dots is searched whole, once', () => {
  assert.deepEqual(planTiles(960, 700), [{ x: 0, y: 0, w: 960, h: 700, scale: fitScale(960, 700) }]);
  assert.equal(planTiles(400, 300).length, 1);
});

test('planTiles: a large photo gets the whole picture plus an overlapping grid that covers every dot', () => {
  for (const [W, H] of [[4000, 3000], [3000, 4000], [1200, 900], [6000, 1000], [16000, 1000]]) {
    const tiles = planTiles(W, H);
    assert.deepEqual(tiles[0], { x: 0, y: 0, w: W, h: H, scale: fitScale(W, H) }, `${W}×${H} starts with the whole picture`);
    const grid = tiles.slice(1);
    assert.ok(grid.length >= 2 && grid.length <= 16, `${W}×${H}: ${grid.length} parts`);
    for (const t of grid) {
      assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.w <= W && t.y + t.h <= H, `${W}×${H}: a part stays inside the picture`);
      assert.ok(t.scale > tiles[0].scale, `${W}×${H}: a part is seen larger than in the whole picture`);
    }
    // Every dot is in some part, and neighbouring parts overlap.
    for (let y = 0; y < H; y += 97) for (let x = 0; x < W; x += 97) assert.ok(grid.some((t) => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h), `${W}×${H}: dot ${x},${y} is in a part`);
  }
  // A 12-megapixel phone photo: the whole picture and a grid of three by three.
  assert.equal(planTiles(4000, 3000).length, 10);
});

test('planTiles: a face of 40 dots in a 4000 by 3000 photo is seen at 16 dots or more in a part, not 6 as in the whole', () => {
  const [whole, ...grid] = planTiles(4000, 3000);
  near(40 * whole.scale, 6.4);
  for (const t of grid) assert.ok(40 * t.scale >= 15, `scale ${t.scale}`);
});

const face = (x: number, y: number, w: number, h: number, score = 0.9): Face => ({ x, y, w, h, score });

test('merge: faces far apart stay apart, most certain first', () => {
  const out = merge([face(0, 0, 10, 10, 0.7), face(100, 100, 10, 10, 0.95)]);
  assert.deepEqual(out.map((f) => f.score), [0.95, 0.7]);
});

test('merge: the same face found twice becomes one box that covers both', () => {
  const out = merge([face(100, 100, 50, 60, 0.8), face(104, 98, 50, 60, 0.9)]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { x: 100, y: 98, w: 54, h: 62, score: 0.9 });
});

test('merge: a face cut off by the border of a part joins the whole face', () => {
  // The part saw only the left half, with a fairly high score of its own.
  const out = merge([face(200, 200, 80, 100, 0.85), face(200, 205, 38, 90, 0.88)]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0], { x: 200, y: 200, w: 80, h: 100, score: 0.88 });
});

test('merge: two faces that only touch stay two', () => {
  const out = merge([face(0, 0, 100, 100), face(90, 0, 100, 100)]);
  assert.equal(out.length, 2);
});

test('merge: the input list is not changed', () => {
  const list = [face(100, 100, 50, 60, 0.8), face(104, 98, 50, 60, 0.9)];
  const copy = structuredClone(list);
  merge(list);
  assert.deepEqual(list, copy);
});

test('coverFor: an oval a little larger than the face, centred on it, covers the corners of the face box', () => {
  const f = face(400, 300, 100, 120);
  const c = coverFor(f, 2000, 1500);
  assert.equal(c.shape, 'oval');
  near(c.x + c.w / 2, 450);
  near(c.y + c.h / 2, 360);
  near(c.w, 145);
  near(c.h, 180);
  // Each corner of the face box lies inside the ellipse that just fits the oval's box.
  for (const [x, y] of [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]]) {
    const dx = (x - (c.x + c.w / 2)) / (c.w / 2);
    const dy = (y - (c.y + c.h / 2)) / (c.h / 2);
    assert.ok(dx * dx + dy * dy <= 1, `corner ${x},${y} is inside the oval`);
  }
});

test('coverFor: a face at the edge gets a rectangle cut to the picture, which still covers the whole face box', () => {
  const f = face(-10, 50, 100, 120);
  const c = coverFor(f, 800, 600);
  assert.equal(c.shape, undefined);
  assert.equal(c.x, 0);
  assert.ok(c.x + c.w >= f.x + f.w && c.y <= f.y && c.y + c.h >= f.y + f.h, 'the visible part of the face is covered');
  const corner = coverFor(face(750, 560, 80, 80), 800, 600);
  assert.ok(corner.x + corner.w <= 800 && corner.y + corner.h <= 600 && corner.w >= 1 && corner.h >= 1);
});

test('toInput: blue, green and red planes, values kept from 0 to 255, opacity dropped', () => {
  const size = 2;
  const rgba = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 0, 255, 0, 1, 128]);
  assert.deepEqual([...toInput(rgba, size)], [30, 60, 90, 1, 20, 50, 80, 0, 10, 40, 70, 255]);
  assert.throws(() => toInput(new Uint8ClampedArray(12), size), /Expected 16 values/);
});

test('isCovered: a face already under a box is not covered twice; one beside it is', () => {
  const cover = { x: 100, y: 100, w: 50, h: 60 };
  assert.equal(isCovered(cover, [{ x: 90, y: 90, w: 70, h: 80 }]), true);
  assert.equal(isCovered(cover, [{ x: 140, y: 100, w: 50, h: 60 }]), false);
  assert.equal(isCovered(cover, []), false);
  // A box drawn from right to left counts the same.
  assert.equal(isCovered(cover, [{ x: 160, y: 170, w: -70, h: -80 }]), true);
});
