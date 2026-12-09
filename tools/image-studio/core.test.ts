// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adjust, adjustDot, applySteps, crop, flip, resize, straighten, turn, api, type Picture } from './core.ts';
import { currentAdjust, dragCorner, History, putLast, withAdjust, sizeAfter, startFrame, straightenedSize, type Step } from './steps.ts';

/** A picture whose dot at (x, y) has red x, green y, blue 7, fully opaque. Every dot can be told apart. */
function grid(width: number, height: number): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([x, y, 7, 255], (y * width + x) * 4);
  return { data, width, height };
}
const dot = (p: Picture, x: number, y: number) => [...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)];
const plain = (width: number, height: number, rgba: number[]): Picture => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { data, width, height };
};

test('a turn to the right puts the top left dot at the top right, and swaps width and height', () => {
  const p = grid(3, 2);
  const r = turn(p, 1);
  assert.deepEqual([r.width, r.height], [2, 3]);
  // Old row 0 (y = 0) becomes the right column, read from top to bottom.
  assert.deepEqual(dot(r, 1, 0), [0, 0, 7, 255]);
  assert.deepEqual(dot(r, 1, 2), [2, 0, 7, 255]);
  // Old bottom left becomes the top left.
  assert.deepEqual(dot(r, 0, 0), [0, 1, 7, 255]);
});

test('a turn to the left puts the top right dot at the top left', () => {
  const r = turn(grid(3, 2), 3);
  assert.deepEqual([r.width, r.height], [2, 3]);
  assert.deepEqual(dot(r, 0, 0), [2, 0, 7, 255]);
  assert.deepEqual(dot(r, 0, 2), [0, 0, 7, 255]);
  assert.deepEqual(dot(r, 1, 2), [0, 1, 7, 255]);
});

test('four turns, or a right and a left, give back the very same dots', () => {
  const p = grid(5, 3);
  assert.deepEqual(turn(turn(turn(turn(p, 1), 1), 1), 1).data, p.data);
  assert.deepEqual(turn(turn(p, 1), 3).data, p.data);
});

test('flips mirror the picture and twice gives it back', () => {
  const p = grid(4, 3);
  assert.deepEqual(dot(flip(p, 'h'), 0, 1), [3, 1, 7, 255]);
  assert.deepEqual(dot(flip(p, 'v'), 2, 0), [2, 2, 7, 255]);
  assert.deepEqual(flip(flip(p, 'h'), 'h').data, p.data);
});

test('a crop keeps exactly the dots inside it, cut to the picture', () => {
  const c = crop(grid(10, 8), { x: 2, y: 3, width: 4, height: 2 });
  assert.deepEqual([c.width, c.height], [4, 2]);
  assert.deepEqual(dot(c, 0, 0), [2, 3, 7, 255]);
  assert.deepEqual(dot(c, 3, 1), [5, 4, 7, 255]);
  const edge = crop(grid(10, 8), { x: 8, y: 6, width: 50, height: 50 });
  assert.deepEqual([edge.width, edge.height], [2, 2]);
});

test('straighten keeps the largest part with no empty corners, and the middle dot stays in the middle', () => {
  // 1000 by 1000 turned 10 degrees: the square that fits is 1000 / (cos 10° + sin 10°) = 863.3 dots wide.
  assert.deepEqual(straightenedSize({ width: 1000, height: 1000 }, 10), { width: 863, height: 863 });
  assert.deepEqual(straightenedSize({ width: 1000, height: 1000 }, -10), { width: 863, height: 863 });
  const p = plain(41, 41, [10, 20, 30, 255]);
  p.data.set([200, 100, 50, 255], (20 * 41 + 20) * 4);
  const s = straighten(p, 5);
  // An even picture stays even: no dot outside it was pulled in.
  assert.deepEqual(dot(s, 0, 0), [10, 20, 30, 255]);
  assert.deepEqual(dot(s, s.width - 1, s.height - 1), [10, 20, 30, 255]);
  assert.equal(s.width % 2, 1);
  assert.deepEqual(dot(s, (s.width - 1) / 2, (s.height - 1) / 2), [200, 100, 50, 255]);
  assert.deepEqual(straighten(p, 0).data, p.data);
});

test('resize averages the dots each new dot covers, exactly', () => {
  // Two by two to one dot: the average of 0, 100, 200 and 100 is 100.
  const p = plain(2, 2, [0, 0, 0, 255]);
  p.data.set([100, 0, 0, 255], 4);
  p.data.set([200, 0, 0, 255], 8);
  p.data.set([100, 0, 0, 255], 12);
  assert.deepEqual(dot(resize(p, { width: 1, height: 1 }), 0, 0), [100, 0, 0, 255]);
  // Three dots across to two: the first new dot is one old dot and half the next, (30 + 60 / 2) / 1.5 = 40.
  const row = plain(3, 1, [30, 0, 0, 255]);
  row.data.set([60, 0, 0, 255], 4);
  row.data.set([90, 0, 0, 255], 8);
  const r = resize(row, { width: 2, height: 1 });
  assert.deepEqual([dot(r, 0, 0)[0], dot(r, 1, 0)[0]], [40, 80]);
  // A see-through dot does not darken a white one: half white and half see-through black is white at half opacity.
  const half = plain(2, 1, [255, 255, 255, 255]);
  half.data.set([0, 0, 0, 0], 4);
  assert.deepEqual(dot(resize(half, { width: 1, height: 1 }), 0, 0), [255, 255, 255, 128]);
});

test('resize gives exactly the size asked for, and never makes a picture larger', () => {
  const p = grid(200, 120);
  const r = resize(p, { width: 50, height: 30 });
  assert.deepEqual([r.width, r.height], [50, 30]);
  const same = resize(p, { width: 400, height: 240 });
  assert.deepEqual([same.width, same.height], [200, 120]);
});

test('each adjustment moves a dot by the hand-worked amount', () => {
  const none = { brightness: 0, contrast: 0, colour: 0, warmth: 0 };
  assert.deepEqual(adjustDot(100, 150, 200, none), [100, 150, 200]);
  // Brightness +20 adds 255 × 20 / 200 = 25.5, rounded once at the end.
  assert.deepEqual(adjustDot(100, 150, 200, { ...none, brightness: 20 }), [126, 176, 226]);
  assert.deepEqual(adjustDot(100, 150, 200, { ...none, brightness: -100 }), [0, 23, 73]);
  // Contrast +50: (v − 128) × 1.5 + 128. 100 → 86, 150 → 161, 200 → 236.
  assert.deepEqual(adjustDot(100, 150, 200, { ...none, contrast: 50 }), [86, 161, 236]);
  // Contrast −100 makes every colour 128.
  assert.deepEqual(adjustDot(10, 150, 250, { ...none, contrast: -100 }), [128, 128, 128]);
  // Colour −100 is grey: 0.299 × 100 + 0.587 × 150 + 0.114 × 200 = 140.75 → 141.
  assert.deepEqual(adjustDot(100, 150, 200, { ...none, colour: -100 }), [141, 141, 141]);
  // Colour +50: grey + (v − grey) × 1.5. 100 → 80.375, 150 → 154.625, 200 → 229.625.
  assert.deepEqual(adjustDot(100, 150, 200, { ...none, colour: 50 }), [80, 155, 230]);
  // Warmth +40 adds 20.4 to red and takes it from blue.
  assert.deepEqual(adjustDot(100, 150, 200, { ...none, warmth: 40 }), [120, 150, 180]);
  // Nothing goes past 0 or 255.
  assert.deepEqual(adjustDot(250, 5, 128, { ...none, brightness: 100 }), [255, 133, 255]);
});

test('adjusting leaves opacity alone', () => {
  const p = plain(1, 1, [100, 150, 200, 77]);
  assert.deepEqual(dot(adjust(p, { brightness: 20, contrast: 0, colour: 0, warmth: 0 }), 0, 0), [126, 176, 226, 77]);
});

test('the order of steps matters: crop after a turn is in the turned picture', () => {
  const p = grid(6, 4);
  const steps: Step[] = [{ kind: 'turn', quarters: 1 }, { kind: 'crop', x: 0, y: 0, width: 2, height: 1 }];
  const { picture, full } = applySteps(p, steps);
  assert.deepEqual([picture.width, picture.height], [2, 1]);
  assert.deepEqual(full, { width: 2, height: 1 });
  // After the turn, the top left dot is the old bottom left (0, 3).
  assert.deepEqual(dot(picture, 0, 0), [0, 3, 7, 255]);
  const other = applySteps(p, [steps[1], steps[0]]).picture;
  assert.deepEqual([other.width, other.height], [1, 2]);
});

test('the input picture is never changed', () => {
  const p = grid(4, 4);
  const copy = new Uint8ClampedArray(p.data);
  applySteps(p, [{ kind: 'adjust', brightness: 50, contrast: 0, colour: 0, warmth: 0 }, { kind: 'hide', style: 'black', boxes: [{ x: 0, y: 0, w: 2, h: 2 }] }]);
  assert.deepEqual(p.data, copy);
});

test('a covered part is overwritten: no dot of it survives, and the rest is untouched', () => {
  const p = grid(40, 30);
  const { picture } = applySteps(p, [{ kind: 'hide', style: 'black', boxes: [{ x: 10, y: 5, w: 12, h: 8 }] }]);
  for (let y = 0; y < 30; y++) {
    for (let x = 0; x < 40; x++) {
      const inside = x >= 10 && x < 22 && y >= 5 && y < 13;
      assert.deepEqual(dot(picture, x, y), inside ? [0, 0, 0, 255] : [x, y, 7, 255], `${x},${y}`);
    }
  }
  // Blur: no dot inside keeps its own colour pair, because each is made from averages of squares.
  const blurred = applySteps(p, [{ kind: 'hide', style: 'pixelate', boxes: [{ x: 0, y: 0, w: 40, h: 30 }] }]).picture;
  assert.ok(dot(blurred, 0, 0)[0] > 0 && dot(blurred, 39, 29)[0] < 39);
});

test('a black box drawn before brightening stays covered: hiding after adjusting keeps it black', () => {
  const p = grid(20, 20);
  const steps: Step[] = [{ kind: 'adjust', brightness: 60, contrast: 0, colour: 0, warmth: 0 }, { kind: 'hide', style: 'black', boxes: [{ x: 0, y: 0, w: 5, h: 5 }] }];
  assert.deepEqual(dot(applySteps(p, steps).picture, 2, 2), [0, 0, 0, 255]);
});

test('the preview is the same steps on a smaller copy, with sizes scaled', () => {
  const full = grid(200, 100);
  const small = resize(full, { width: 100, height: 50 });
  const steps: Step[] = [{ kind: 'crop', x: 20, y: 10, width: 100, height: 60 }, { kind: 'resize', width: 50, height: 30 }];
  const big = applySteps(full, steps);
  const preview = applySteps(small, steps, { width: 200, height: 100 });
  assert.deepEqual([big.picture.width, big.picture.height], [50, 30]);
  assert.deepEqual(big.full, { width: 50, height: 30 });
  assert.deepEqual(preview.full, { width: 50, height: 30 });
  assert.deepEqual([preview.picture.width, preview.picture.height], [50, 30]);
});

test('sizes are known without the dots: exact output sizes after each kind of step', () => {
  const start = { width: 4000, height: 3000 };
  assert.deepEqual(sizeAfter(start, [{ kind: 'turn', quarters: 1 }]), { width: 3000, height: 4000 });
  assert.deepEqual(sizeAfter(start, [{ kind: 'crop', x: 0, y: 0, width: 1080, height: 1080 }, { kind: 'resize', width: 500, height: 500 }]), { width: 500, height: 500 });
  assert.deepEqual(sizeAfter(start, [{ kind: 'resize', width: 8000, height: 6000 }]), start);
  assert.deepEqual(sizeAfter(start, [{ kind: 'flip', axis: 'h' }, { kind: 'adjust', brightness: 10, contrast: 0, colour: 0, warmth: 0 }]), start);
});

test('moving a slider again replaces its step; turns are always added; a step that does nothing is dropped', () => {
  let steps: Step[] = [];
  steps = putLast(steps, { kind: 'adjust', brightness: 10, contrast: 0, colour: 0, warmth: 0 });
  steps = putLast(steps, { kind: 'adjust', brightness: 30, contrast: 0, colour: 0, warmth: 0 });
  assert.equal(steps.length, 1);
  steps = putLast(steps, { kind: 'turn', quarters: 1 });
  steps = putLast(steps, { kind: 'turn', quarters: 1 });
  assert.equal(steps.length, 3);
  steps = putLast(steps, { kind: 'straighten', degrees: 3 });
  steps = putLast(steps, { kind: 'straighten', degrees: 0 });
  assert.equal(steps.length, 3);
  steps = putLast(steps, { kind: 'adjust', brightness: 0, contrast: 0, colour: 0, warmth: 0 });
  assert.equal(steps.length, 3);
});

test('the sliders keep editing one adjust step across turns, flips and crops, but not across a covered part', () => {
  const a = { brightness: 20, contrast: 0, colour: 0, warmth: 0 };
  let steps: Step[] = withAdjust([], a);
  steps = [...steps, { kind: 'turn', quarters: 1 }, { kind: 'crop', x: 0, y: 0, width: 5, height: 5 }];
  assert.deepEqual(currentAdjust(steps), a);
  steps = withAdjust(steps, { ...a, brightness: 40 });
  assert.equal(steps.length, 3);
  assert.equal(steps[0].kind === 'adjust' && steps[0].brightness, 40);
  steps = [...steps, { kind: 'hide', style: 'black', boxes: [{ x: 0, y: 0, w: 2, h: 2 }] }];
  assert.deepEqual(currentAdjust(steps), { brightness: 0, contrast: 0, colour: 0, warmth: 0 });
  steps = withAdjust(steps, { ...a, warmth: 10 });
  assert.equal(steps.length, 5);
  // Back to nothing: the step is taken out.
  assert.equal(withAdjust(withAdjust([], a), { brightness: 0, contrast: 0, colour: 0, warmth: 0 }).length, 0);
});

test('undo and redo step back and forth exactly, and a new change drops what could be redone', () => {
  const h = new History();
  assert.equal(h.canUndo, false);
  h.push([{ kind: 'turn', quarters: 1 }]);
  h.push([{ kind: 'turn', quarters: 1 }, { kind: 'flip', axis: 'h' }]);
  assert.equal(h.push([{ kind: 'turn', quarters: 1 }, { kind: 'flip', axis: 'h' }]), false, 'the same list is not a new step');
  assert.equal(h.steps.length, 2);
  h.undo();
  assert.deepEqual(h.steps, [{ kind: 'turn', quarters: 1 }]);
  h.redo();
  assert.equal(h.steps.length, 2);
  h.undo();
  h.undo();
  assert.deepEqual(h.steps, []);
  assert.equal(h.canUndo, false);
  h.push([{ kind: 'flip', axis: 'v' }]);
  assert.equal(h.canRedo, false);
  h.startOver();
  assert.deepEqual(h.steps, []);
  h.undo();
  assert.deepEqual(h.steps, [{ kind: 'flip', axis: 'v' }], 'starting over can be undone');
});

test('a list kept in the history cannot be changed from outside', () => {
  const h = new History();
  const steps: Step[] = [{ kind: 'crop', x: 1, y: 1, width: 5, height: 5 }];
  h.push(steps);
  (steps[0] as { x: number }).x = 99;
  assert.equal((h.steps[0] as { x: number }).x, 1);
});

test('the crop frame starts as the whole picture, or the largest of its shape', () => {
  assert.deepEqual(startFrame({ width: 400, height: 300 }, null), { x: 0, y: 0, width: 400, height: 300 });
  assert.deepEqual(startFrame({ width: 400, height: 300 }, 1), { x: 50, y: 0, width: 300, height: 300 });
});

test('dragging a corner keeps the opposite corner, the shape and the picture edges', () => {
  const size = { width: 400, height: 300 };
  const frame = { x: 100, y: 100, width: 100, height: 100 };
  // Free: the bottom right corner goes where the finger is.
  assert.deepEqual(dragCorner(frame, 'se', 250, 180, size, null), { x: 100, y: 100, width: 150, height: 80 });
  // Free, past the edge: stops at the edge.
  assert.deepEqual(dragCorner(frame, 'se', 900, 900, size, null), { x: 100, y: 100, width: 300, height: 200 });
  // Top left corner: the bottom right stays at (200, 200).
  assert.deepEqual(dragCorner(frame, 'nw', 50, 120, size, null), { x: 50, y: 120, width: 150, height: 80 });
  // 1:1: the larger ask wins, 150, and the frame stays square.
  assert.deepEqual(dragCorner(frame, 'se', 250, 180, size, 1), { x: 100, y: 100, width: 150, height: 150 });
  // 1:1 near the bottom: only 200 dots of room below, so 200 by 200.
  assert.deepEqual(dragCorner(frame, 'se', 900, 900, size, 1), { x: 100, y: 100, width: 200, height: 200 });
  // Never smaller than 8 dots, even dragged across the opposite corner.
  assert.deepEqual(dragCorner(frame, 'se', 0, 0, size, null), { x: 100, y: 100, width: 8, height: 8 });
});

test('the worker keeps the preview copy and gives the same answer as working from scratch', () => {
  const p = grid(30, 20);
  api.setBase({ id: 1, data: new Uint8ClampedArray(p.data), width: 30, height: 20, full: { width: 60, height: 40 } });
  const steps: Step[] = [{ kind: 'flip', axis: 'h' }, { kind: 'adjust', brightness: 20, contrast: 0, colour: 0, warmth: 0 }];
  const a = api.preview({ id: 1, steps });
  const again = api.preview({ id: 1, steps: [steps[0], { ...steps[1], brightness: 40 } as Step] });
  const direct = applySteps(p, [steps[0], { ...steps[1], brightness: 40 } as Step], { width: 60, height: 40 });
  assert.deepEqual(again.data, direct.picture.data);
  assert.deepEqual(a.full, { width: 60, height: 40 });
  assert.throws(() => api.preview({ id: 2, steps }));
});
