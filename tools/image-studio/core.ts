// SPDX-License-Identifier: AGPL-3.0-or-later
// Image Studio's pixel work. Runs in the tool's worker. The picture arrives as plain dots (red, green, blue,
// opacity) and the steps of steps.ts are applied one after another, each to the result of the one before.
// The same steps make the preview, from a smaller copy, and the saved picture, once, from the full one.
//
// Everything here is written for UseThisKit, with no library (docs/ARCHITECTURE.md#the-two-studios). Hiding a part is Blur Image's
// own code, so the covered dots are really overwritten.

import { ToolError } from '@usethiskit/tool-sdk/protocol';
import { t } from '@usethiskit/tool-sdk/i18n';
import type { Size } from '@usethiskit/tool-sdk/imagemath';
import { hideRegions } from '../blur-image/core.ts';
import { cropInside, resizedSize, sizeAfterStep, straightenedSize, type Adjust, type HideStyle, type Step } from './steps.ts';

export interface Picture {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const blank = (width: number, height: number): Picture => ({ data: new Uint8ClampedArray(width * height * 4), width, height });

function check(p: Picture): void {
  if (!Number.isInteger(p.width) || !Number.isInteger(p.height) || p.width < 1 || p.height < 1 || p.data.length !== p.width * p.height * 4) {
    throw new ToolError('bad-picture', t('This picture could not be read. Try another file.'));
  }
}

// ---------- turn, flip, crop ----------

/** A quarter turn. 1 is to the right (clockwise), 3 to the left. Every dot moves; none is changed. */
export function turn(p: Picture, quarters: 1 | 3): Picture {
  const { width: W, height: H } = p;
  const out = blank(H, W);
  const src = new Uint32Array(p.data.buffer, p.data.byteOffset, W * H);
  const dst = new Uint32Array(out.data.buffer);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < H; x++) {
      // Right: the dot at (sx, sy) goes to (H - 1 - sy, sx). Left: to (sy, W - 1 - sx).
      dst[y * H + x] = quarters === 1 ? src[(H - 1 - x) * W + y] : src[x * W + (W - 1 - y)];
    }
  }
  return out;
}

/** A mirror image. 'h' swaps left and right, 'v' swaps top and bottom. */
export function flip(p: Picture, axis: 'h' | 'v'): Picture {
  const { width: W, height: H } = p;
  const out = blank(W, H);
  const src = new Uint32Array(p.data.buffer, p.data.byteOffset, W * H);
  const dst = new Uint32Array(out.data.buffer);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) dst[y * W + x] = axis === 'h' ? src[y * W + (W - 1 - x)] : src[(H - 1 - y) * W + x];
  }
  return out;
}

/** The part inside a rectangle, in whole dots. */
export function crop(p: Picture, rect: { x: number; y: number; width: number; height: number }): Picture {
  const r = cropInside(rect, p);
  const out = blank(r.width, r.height);
  for (let y = 0; y < r.height; y++) {
    const from = ((r.y + y) * p.width + r.x) * 4;
    out.data.set(p.data.subarray(from, from + r.width * 4), y * r.width * 4);
  }
  return out;
}

// ---------- straighten ----------

/**
 * Turns the picture by a few degrees (clockwise above 0) and keeps the largest part of the same shape with
 * no empty corners. Each new dot is blended from the four old dots nearest to where it came from.
 */
export function straighten(p: Picture, degrees: number): Picture {
  if (!degrees) return { data: new Uint8ClampedArray(p.data), width: p.width, height: p.height };
  const size = straightenedSize(p, degrees);
  const out = blank(size.width, size.height);
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const { width: W, height: H, data } = p;
  const o = out.data;
  let i = 0;
  for (let y = 0; y < size.height; y++) {
    const dy = y + 0.5 - size.height / 2;
    for (let x = 0; x < size.width; x++, i += 4) {
      const dx = x + 0.5 - size.width / 2;
      // Where this dot was before the turn, in dot centres.
      const sx = Math.min(W - 1, Math.max(0, W / 2 + c * dx + s * dy - 0.5));
      const sy = Math.min(H - 1, Math.max(0, H / 2 - s * dx + c * dy - 0.5));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(W - 1, x0 + 1);
      const y1 = Math.min(H - 1, y0 + 1);
      const tx = sx - x0;
      const ty = sy - y0;
      const i00 = (y0 * W + x0) * 4;
      const i10 = (y0 * W + x1) * 4;
      const i01 = (y1 * W + x0) * 4;
      const i11 = (y1 * W + x1) * 4;
      for (let k = 0; k < 4; k++) {
        const top = data[i00 + k] * (1 - tx) + data[i10 + k] * tx;
        const bottom = data[i01 + k] * (1 - tx) + data[i11 + k] * tx;
        o[i + k] = Math.round(top * (1 - ty) + bottom * ty);
      }
    }
  }
  return out;
}

// ---------- resize ----------

/** For each new column (or row), the old ones it covers and how much of each. */
function spans(from: number, to: number): { start: Int32Array; weights: Float64Array[] } {
  const scale = from / to;
  const start = new Int32Array(to);
  const weights: Float64Array[] = [];
  for (let n = 0; n < to; n++) {
    const a = n * scale;
    const b = Math.min(from, (n + 1) * scale);
    const first = Math.floor(a);
    const last = Math.min(from - 1, Math.ceil(b) - 1);
    const w = new Float64Array(last - first + 1);
    for (let k = first; k <= last; k++) w[k - first] = Math.min(b, k + 1) - Math.max(a, k);
    start[n] = first;
    weights.push(w);
  }
  return { start, weights };
}

/**
 * A smaller picture. Each new dot is the average of the old dots it covers, in proportion to how much of each
 * it covers. See-through dots do not darken their neighbours: colours are weighted by how opaque they are.
 */
export function resize(p: Picture, wanted: Size): Picture {
  const size = resizedSize(p, wanted);
  if (size.width === p.width && size.height === p.height) return { data: new Uint8ClampedArray(p.data), width: p.width, height: p.height };
  const { width: W, height: H, data } = p;
  const cols = spans(W, size.width);
  const rows = spans(H, size.height);
  // Across first: each row becomes narrower. Colours are kept multiplied by opacity.
  const mid = new Float64Array(size.width * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < size.width; x++) {
      const w = cols.weights[x];
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < w.length; k++) {
        const i = (y * W + cols.start[x] + k) * 4;
        const alpha = data[i + 3] * w[k];
        r += data[i] * alpha;
        g += data[i + 1] * alpha;
        b += data[i + 2] * alpha;
        a += alpha;
      }
      const o = (y * size.width + x) * 4;
      mid[o] = r;
      mid[o + 1] = g;
      mid[o + 2] = b;
      mid[o + 3] = a;
    }
  }
  const out = blank(size.width, size.height);
  const scaleArea = (W / size.width) * (H / size.height);
  for (let y = 0; y < size.height; y++) {
    const w = rows.weights[y];
    for (let x = 0; x < size.width; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < w.length; k++) {
        const i = ((rows.start[y] + k) * size.width + x) * 4;
        r += mid[i] * w[k];
        g += mid[i + 1] * w[k];
        b += mid[i + 2] * w[k];
        a += mid[i + 3] * w[k];
      }
      const o = (y * size.width + x) * 4;
      if (a > 0) {
        out.data[o] = Math.round(r / a);
        out.data[o + 1] = Math.round(g / a);
        out.data[o + 2] = Math.round(b / a);
      }
      out.data[o + 3] = Math.round(a / scaleArea);
    }
  }
  return out;
}

// ---------- adjust ----------

/**
 * One dot's colour after an adjustment, worked out in this order, rounded once at the end:
 *   brightness  each colour + 255 × brightness / 200      (+100 adds 127.5)
 *   contrast    (each colour − 128) × (1 + contrast / 100) + 128
 *   colour      grey + (each colour − grey) × (1 + colour / 100), grey = 0.299 red + 0.587 green + 0.114 blue
 *   warmth      red + 0.51 × warmth, blue − 0.51 × warmth  (+100 adds 51 to red and takes 51 from blue)
 */
export function adjustDot(red: number, green: number, blue: number, a: Adjust): [number, number, number] {
  const lift = (255 * a.brightness) / 200;
  const stretch = 1 + a.contrast / 100;
  let r = (red + lift - 128) * stretch + 128;
  let g = (green + lift - 128) * stretch + 128;
  let b = (blue + lift - 128) * stretch + 128;
  if (a.colour) {
    const grey = 0.299 * r + 0.587 * g + 0.114 * b;
    const k = 1 + a.colour / 100;
    r = grey + (r - grey) * k;
    g = grey + (g - grey) * k;
    b = grey + (b - grey) * k;
  }
  r += 0.51 * a.warmth;
  b -= 0.51 * a.warmth;
  const fit = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
  return [fit(r), fit(g), fit(b)];
}

/** Adjusts every dot, in place. Opacity is left alone. */
export function adjust(p: Picture, a: Adjust): Picture {
  const d = p.data;
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = adjustDot(d[i], d[i + 1], d[i + 2], a);
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }
  return p;
}

// ---------- all the steps ----------

/**
 * Applies the steps to a picture. `full` is the size of the full picture this one stands for: the preview is a
 * smaller copy, and the steps are written in dots of the full picture, so they are scaled to it here.
 * Without `full`, the picture is the full one. Returns the result and the full size it stands for.
 */
export function applySteps(input: Picture, steps: readonly Step[], full: Size = input): { picture: Picture; full: Size } {
  check(input);
  let p = input;
  let f: Size = { width: full.width, height: full.height };
  for (const step of steps) {
    const sx = p.width / f.width;
    const sy = p.height / f.height;
    switch (step.kind) {
      case 'turn':
        p = turn(p, step.quarters);
        break;
      case 'flip':
        p = flip(p, step.axis);
        break;
      case 'straighten':
        p = straighten(p, step.degrees);
        break;
      case 'crop': {
        const r = cropInside(step, f);
        p = crop(p, { x: r.x * sx, y: r.y * sy, width: r.width * sx, height: r.height * sy });
        break;
      }
      case 'resize': {
        // The preview is made smaller only when the new size is smaller than the preview itself.
        const next = sizeAfterStep(f, step);
        if (next.width < p.width || next.height < p.height) p = resize(p, { width: Math.min(p.width, next.width), height: Math.min(p.height, next.height) });
        break;
      }
      case 'adjust':
        p = adjust(p === input ? { ...p, data: new Uint8ClampedArray(p.data) } : p, step);
        break;
      case 'hide': {
        if (step.style !== 'black' && step.style !== 'blur' && step.style !== 'pixelate') throw new ToolError('bad-style', t('Choose Black out, Blur or Pixelate.'));
        if (p === input) p = { ...p, data: new Uint8ClampedArray(p.data) };
        const boxes = step.boxes.map((b) => ({ x: b.x * sx, y: b.y * sy, w: b.w * sx, h: b.h * sy, shape: b.shape }));
        hideRegions(p.data, p.width, p.height, boxes, { style: step.style as HideStyle, minCell: Math.max(2, 16 * sx) });
        break;
      }
    }
    f = sizeAfterStep(f, step);
  }
  if (p === input) p = { ...p, data: new Uint8ClampedArray(p.data) };
  return { picture: p, full: f };
}

// ---------- the worker ----------

// The preview's starting picture is kept here, so each change sends only the steps. The result before the
// last step is kept too, because moving a slider changes only the last step.
let base: { id: number; picture: Picture; full: Size } | null = null;
let before: { key: string; picture: Picture; full: Size } | null = null;

export const api = {
  /** Keeps the preview copy of the picture being edited. */
  setBase: (args: { id: number; data: Uint8ClampedArray; width: number; height: number; full: Size }) => {
    base = { id: args.id, picture: { data: args.data, width: args.width, height: args.height }, full: args.full };
    before = null;
    return { ok: true };
  },
  /** The preview after the steps. */
  preview: (args: { id: number; steps: Step[] }) => {
    if (!base || base.id !== args.id) throw new ToolError('no-picture', t('This picture could not be read. Try another file.'));
    const head = args.steps.slice(0, -1);
    const key = `${base.id}:${JSON.stringify(head)}`;
    if (!before || before.key !== key) {
      const made = applySteps(base.picture, head, base.full);
      before = { key, picture: made.picture, full: made.full };
    }
    const last = args.steps.slice(-1);
    const copy = { ...before.picture, data: new Uint8ClampedArray(before.picture.data) };
    const { picture, full } = applySteps(copy, last, before.full);
    return { data: picture.data, width: picture.width, height: picture.height, full };
  },
  /** The full picture after the steps, for saving. */
  render: (args: { data: Uint8ClampedArray; width: number; height: number; steps: Step[] }) => {
    const { picture } = applySteps({ data: args.data, width: args.width, height: args.height }, args.steps);
    return { data: picture.data, width: picture.width, height: picture.height };
  },
};
