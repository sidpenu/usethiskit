// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a signature sits on a page, kept as parts of the page so that the same spot can be
// used on pages of other sizes. No screen and no PDF engine here: plain sums, tested in place.test.ts.

/** A placed signature: its left and top edge and its width, each as a part (0 to 1) of the page. */
export interface Spot {
  x: number;
  y: number;
  w: number;
}

/** A box in the dots of the page's picture, as the box layer keeps it. */
export interface Dots {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * The largest box of the signature's shape that fits inside the one the person dragged, at its
 * top left corner. `ratio` is the signature's height divided by its width.
 */
export function fitToShape(box: Dots, ratio: number): Dots {
  const w = Math.max(1, Math.min(Math.abs(box.w), Math.abs(box.h) / ratio));
  return { x: box.x, y: box.y, w, h: w * ratio };
}

/** The box for a tap: the signature a quarter of the page wide, its middle where the finger was, wholly on the page. */
export function tapBox(x: number, y: number, page: { width: number; height: number }, ratio: number): Dots {
  let w = page.width * 0.28;
  if (w * ratio > page.height * 0.5) w = (page.height * 0.5) / ratio;
  const h = w * ratio;
  return { x: clamp(x - w / 2, 0, page.width - w), y: clamp(y - h / 2, 0, page.height - h), w, h };
}

export const toSpot = (box: Dots, page: { width: number; height: number }): Spot => ({ x: box.x / page.width, y: box.y / page.height, w: box.w / page.width });

export const toDots = (spot: Spot, page: { width: number; height: number }, ratio: number): Dots => ({ x: spot.x * page.width, y: spot.y * page.height, w: spot.w * page.width, h: spot.w * page.width * ratio });

/**
 * The spot as the PDF engine wants it: left, top, width and height as parts of this page, with the
 * signature's own shape kept and nothing hanging over an edge. `page` may be any size, in any unit.
 */
export function onPage(spot: Spot, page: { width: number; height: number }, ratio: number): { x: number; y: number; w: number; h: number } {
  const shape = (ratio * page.width) / page.height;
  let w = clamp(spot.w, 0.01, 1);
  if (w * shape > 1) w = 1 / shape;
  const h = w * shape;
  return { x: clamp(spot.x, 0, 1 - w), y: clamp(spot.y, 0, 1 - h), w, h };
}

/** The smallest box around the drawn lines, with room for the pen's width. Null when nothing was drawn. */
export function inkBounds(strokes: { x: number; y: number }[][], pad: number): Dots | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const stroke of strokes) {
    for (const p of stroke) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  }
  if (!Number.isFinite(x0)) return null;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}
