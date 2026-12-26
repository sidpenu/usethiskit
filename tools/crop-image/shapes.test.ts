// SPDX-License-Identifier: AGPL-3.0-or-later
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { croppedName, isWhole, kindOf, roomFor, SHAPES, sourcePart } from './shapes.ts';
import { cropInside, dragCorner, startFrame } from '@usethiskit/tool-sdk/cropmath';

test('the shapes: free first, each one once, upright and wide', () => {
  assert.equal(SHAPES[0].ratio, null);
  assert.equal(new Set(SHAPES.map((s) => s.id)).size, SHAPES.length);
  for (const s of SHAPES.slice(1)) {
    const [w, h] = s.label.split(':').map(Number);
    assert.equal(s.ratio, w / h, s.label);
  }
  assert.ok(SHAPES.some((s) => s.ratio !== null && s.ratio < 1));
  assert.ok(SHAPES.some((s) => s.ratio !== null && s.ratio > 1));
});

test('a picture is saved as its own kind, and anything else as a JPG', () => {
  assert.equal(kindOf('a.png', ''), 'image/png');
  assert.equal(kindOf('a.PNG', 'application/octet-stream'), 'image/png');
  assert.equal(kindOf('photo', 'image/webp'), 'image/webp');
  assert.equal(kindOf('a.jpeg', 'image/jpeg'), 'image/jpeg');
  assert.equal(kindOf('a.bmp', 'image/bmp'), 'image/jpeg');
});

test('the saved name keeps the old one and says it was cropped', () => {
  assert.equal(croppedName('holiday.jpeg', 'image/jpeg'), 'holiday-cropped.jpg');
  assert.equal(croppedName('my.logo.webp', 'image/png'), 'my.logo-cropped.png');
  assert.equal(croppedName('.hidden', 'image/webp'), '.hidden-cropped.webp');
  assert.equal(croppedName('', 'image/png'), 'picture-cropped.png');
});

test('a frame around the whole picture changes nothing', () => {
  const size = { width: 800, height: 600 };
  assert.equal(isWhole(cropInside(startFrame(size, null), size), size), true);
  assert.equal(isWhole(cropInside(startFrame(size, 4 / 3), size), size), true);
  assert.equal(isWhole(cropInside(startFrame(size, 1), size), size), false);
  assert.equal(isWhole({ x: 0, y: 0, width: 799, height: 600 }, size), false);
});

test('each shape starts as the largest frame of that shape, in the middle', () => {
  const size = { width: 1600, height: 1200 };
  for (const s of SHAPES.slice(1)) {
    const r = cropInside(startFrame(size, s.ratio), size);
    assert.ok(Math.abs(r.width / r.height - s.ratio!) < 0.002, s.label);
    assert.ok(r.width === size.width || r.height === size.height, s.label);
    assert.ok(Math.abs(r.x * 2 + r.width - size.width) <= 1 && Math.abs(r.y * 2 + r.height - size.height) <= 1, s.label);
  }
});

test('the frame is the same dots of a picture that was not made smaller', () => {
  const size = { width: 4000, height: 3000 };
  assert.deepEqual(sourcePart({ x: 120, y: 80, width: 1000, height: 700 }, size, size), { x: 120, y: 80, width: 1000, height: 700 });
});

test('on a very large picture the frame stands for the same part, inside the picture', () => {
  const opened = { width: 8000, height: 6000 };
  const shown = { width: 4000, height: 3000 };
  assert.deepEqual(sourcePart({ x: 100, y: 50, width: 2000, height: 1500 }, shown, opened), { x: 200, y: 100, width: 4000, height: 3000 });
  const edge = sourcePart({ x: 3000, y: 2000, width: 1000, height: 1000 }, shown, opened);
  assert.equal(edge.x + edge.width, 8000);
  assert.equal(edge.y + edge.height, 6000);
});

test('a dragged corner moves only that corner, free or at a fixed shape', () => {
  const size = { width: 600, height: 400 };
  const free = cropInside(dragCorner(startFrame(size, null), 'nw', 200, 100, size, null), size);
  assert.deepEqual(free, { x: 200, y: 100, width: 400, height: 300 });
  const square = cropInside(dragCorner(startFrame(size, 1), 'se', 350, 250, size, 1), size);
  assert.deepEqual(square, { x: 100, y: 0, width: 250, height: 250 });
});

test('the picture is drawn tall on a phone and beside its choices on a computer', () => {
  assert.equal(roomFor(true, 1200, 900), 460);
  assert.equal(roomFor(false, 390, 844), 464);
  // A screen height that does not fit the width is not believed.
  assert.equal(roomFor(false, 390, 1080), 468);
  assert.equal(roomFor(false, 200, 300), 280);
});
