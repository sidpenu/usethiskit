// SPDX-License-Identifier: AGPL-3.0-or-later
// Covers parts of a picture so that what was there cannot be brought back.
//
// The picture arrives as plain pixels (red, green, blue, opacity for each dot)
// and the covered parts are overwritten in those pixels. Nothing is laid on
// top of the picture: the old dots are gone from the result.
//
// Three ways to cover a part:
//   black     every dot becomes black.
//   pixelate  the part is cut into large squares and each square gets its average colour.
//   blur      the same averages, blended smoothly into each other.
// Pixelate and blur are both made from the square averages alone. Whatever was
// finer than a square does not reach the result.
//
// A part is a rectangle, or an oval: the ellipse that just fits its box. For an
// oval only the dots that the ellipse touches are overwritten. The dots in the
// box's corners, outside the ellipse, stay exactly as they were. The square
// averages are still taken over the whole box, so the rule above holds.
//
// No library.

import { ToolError } from '@usethiskit/tool-sdk/protocol';
import { t } from '@usethiskit/tool-sdk/i18n';

export type Style = 'black' | 'blur' | 'pixelate';

/** A part to cover, in dots of the picture. Fractions are allowed and are rounded outward. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 'oval' covers only the ellipse that just fits the box. Left out, or 'box', covers the whole rectangle. */
  shape?: 'box' | 'oval';
}

/** For each row of a part, the first dot to cover and the dot after the last one, counted from the part's left edge. */
type Rows = { from: Int32Array; to: Int32Array };

export interface HideOptions {
  style: Style;
  /** The smallest square used by blur and pixelate, in dots. Default 16. A preview at a smaller size passes a smaller number. */
  minCell?: number;
}

/** A box as whole dots inside the picture, or null when nothing of it is inside. */
export function clampBox(box: Box, width: number, height: number): Box | null {
  if (![box.x, box.y, box.w, box.h].every(Number.isFinite)) return null;
  const x0 = Math.max(0, Math.floor(Math.min(box.x, box.x + box.w)));
  const y0 = Math.max(0, Math.floor(Math.min(box.y, box.y + box.h)));
  const x1 = Math.min(width, Math.ceil(Math.max(box.x, box.x + box.w)));
  const y1 = Math.min(height, Math.ceil(Math.max(box.y, box.y + box.h)));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * Which dots of each row of `box` (already cut to the picture) an oval covers. The oval is the ellipse that fits
 * `raw`, the box as drawn. A dot is covered when any part of it is inside the ellipse, so its edge is never left
 * half done.
 */
export function ovalRows(raw: Box, box: Box): Rows {
  const left = Math.min(raw.x, raw.x + raw.w);
  const top = Math.min(raw.y, raw.y + raw.h);
  const rx = Math.abs(raw.w) / 2;
  const ry = Math.abs(raw.h) / 2;
  const cx = left + rx;
  const cy = top + ry;
  const from = new Int32Array(box.h);
  const to = new Int32Array(box.h);
  for (let r = 0; r < box.h; r++) {
    const y = box.y + r;
    // The point of this row of dots nearest the centre.
    const dy = (Math.min(y + 1, Math.max(y, cy)) - cy) / ry;
    const left2 = 1 - dy * dy;
    if (!(left2 > 0)) continue;
    const half = rx * Math.sqrt(left2);
    // Dots whose span (x to x + 1) overlaps the open stretch from cx - half to cx + half.
    const x0 = Math.max(box.x, Math.floor(cx - half - 1) + 1);
    const x1 = Math.min(box.x + box.w, Math.ceil(cx + half));
    if (x1 > x0) {
      from[r] = x0 - box.x;
      to[r] = x1 - box.x;
    }
  }
  return { from, to };
}

/** The side of the squares for one box: a third of its shorter side, and never smaller than `minCell`. */
export const cellSize = (box: Box, minCell: number) => Math.max(1, Math.round(minCell), Math.ceil(Math.min(box.w, box.h) / 3));

function cover(data: Uint8ClampedArray, width: number, box: Box, span: Rows | null, style: Style, minCell: number): void {
  const start = (y: number) => (span ? span.from[y] : 0);
  const end = (y: number) => (span ? span.to[y] : box.w);
  if (style === 'black') {
    for (let y = 0; y < box.h; y++) {
      let i = ((box.y + y) * width + box.x + start(y)) * 4;
      for (let x = start(y); x < end(y); x++, i += 4) {
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
    return;
  }
  const cell = cellSize(box, minCell);
  const cols = Math.ceil(box.w / cell);
  const rows = Math.ceil(box.h / cell);
  // The average colour of each square.
  const mean = new Float64Array(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = box.x + c * cell;
      const y0 = box.y + r * cell;
      const x1 = Math.min(box.x + box.w, x0 + cell);
      const y1 = Math.min(box.y + box.h, y0 + cell);
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let y = y0; y < y1; y++) {
        let i = (y * width + x0) * 4;
        for (let x = x0; x < x1; x++, i += 4) {
          red += data[i];
          green += data[i + 1];
          blue += data[i + 2];
        }
      }
      const count = (x1 - x0) * (y1 - y0);
      const m = (r * cols + c) * 3;
      mean[m] = red / count;
      mean[m + 1] = green / count;
      mean[m + 2] = blue / count;
    }
  }
  // From here on only `mean` is read. The old dots are overwritten.
  for (let y = 0; y < box.h; y++) {
    let i = ((box.y + y) * width + box.x + start(y)) * 4;
    for (let x = start(y); x < end(y); x++, i += 4) {
      if (style === 'pixelate') {
        const m = (Math.floor(y / cell) * cols + Math.floor(x / cell)) * 3;
        data[i] = mean[m];
        data[i + 1] = mean[m + 1];
        data[i + 2] = mean[m + 2];
      } else {
        // Blend the four nearest squares, measured from their centres.
        const fx = Math.min(cols - 1, Math.max(0, (x + 0.5) / cell - 0.5));
        const fy = Math.min(rows - 1, Math.max(0, (y + 0.5) / cell - 0.5));
        const c0 = Math.floor(fx);
        const r0 = Math.floor(fy);
        const c1 = Math.min(cols - 1, c0 + 1);
        const r1 = Math.min(rows - 1, r0 + 1);
        const tx = fx - c0;
        const ty = fy - r0;
        for (let k = 0; k < 3; k++) {
          const top = mean[(r0 * cols + c0) * 3 + k] * (1 - tx) + mean[(r0 * cols + c1) * 3 + k] * tx;
          const bottom = mean[(r1 * cols + c0) * 3 + k] * (1 - tx) + mean[(r1 * cols + c1) * 3 + k] * tx;
          data[i + k] = top * (1 - ty) + bottom * ty;
        }
      }
      data[i + 3] = 255;
    }
  }
}

/** Covers the boxes in the pixels given, in place. Returns how many dots were overwritten (a dot under two boxes counts twice). */
export function hideRegions(data: Uint8ClampedArray, width: number, height: number, boxes: Box[], options: HideOptions): number {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4) throw new ToolError('bad-picture', t('The picture could not be read. Try another file.'));
  if (options.style !== 'black' && options.style !== 'blur' && options.style !== 'pixelate') throw new ToolError('bad-style', t('Choose Black out, Blur or Pixelate.'));
  let covered = 0;
  for (const raw of boxes) {
    const box = clampBox(raw, width, height);
    if (!box) continue;
    const rows = raw.shape === 'oval' ? ovalRows(raw, box) : null;
    cover(data, width, box, rows, options.style, options.minCell ?? 16);
    if (!rows) covered += box.w * box.h;
    else for (let y = 0; y < box.h; y++) covered += rows.to[y] - rows.from[y];
  }
  return covered;
}

export const api = {
  hide: (args: { data: Uint8ClampedArray; width: number; height: number; boxes: Box[]; style: Style; minCell?: number }) => {
    const covered = hideRegions(args.data, args.width, args.height, args.boxes, { style: args.style, minCell: args.minCell });
    return { data: args.data, covered };
  },
};
