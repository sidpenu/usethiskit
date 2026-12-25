// SPDX-License-Identifier: AGPL-3.0-or-later
// Where a watermark goes on a page and how large it is. Plain sums with no PDF engine, so the
// screen can show a count and the engine can place the words, and both are tested in
// watermark-place.test.ts. Lengths are in points; a place is measured from the page's top left
// corner as a reader sees the page, across and down.

export type WatermarkSize = 'small' | 'medium' | 'large';
export type WatermarkAngle = 'flat' | 'up' | 'down';
export type WatermarkPosition = 'middle' | 'top' | 'bottom' | 'all';
export type WatermarkStrength = 'light' | 'medium' | 'strong';
export type WatermarkColour = 'grey' | 'red' | 'blue';

export interface WatermarkLook {
  size: WatermarkSize;
  angle: WatermarkAngle;
  position: WatermarkPosition;
}

/** The height of the letters as a part of the page's shorter side. */
export const SIZE_SHARE: Record<WatermarkSize, number> = { small: 0.04, medium: 0.075, large: 0.13 };
/** The turn, in degrees against the clock as the reader sees it: "up" rises from left to right. */
export const ANGLE_DEGREES: Record<WatermarkAngle, number> = { flat: 0, up: 45, down: -45 };
/** How much of what is under the watermark it hides: 0 would be nothing, 1 everything. */
export const STRENGTH: Record<WatermarkStrength, number> = { light: 0.14, medium: 0.28, strong: 0.5 };
export const COLOUR: Record<WatermarkColour, [number, number, number]> = { grey: [0.35, 0.35, 0.38], red: [0.78, 0.1, 0.1], blue: [0.1, 0.25, 0.75] };
/** No page gets more copies than this, however small the words. */
export const MOST_COPIES = 60;

export interface WatermarkPlan {
  /** The height of the letters. */
  size: number;
  /** The box around the words before it is turned. */
  boxWidth: number;
  boxHeight: number;
  degrees: number;
  /** The middle of each copy. */
  centres: [number, number][];
}

/**
 * Works out the watermark for one page. `wordsWidth` is how wide the words are when the letters are
 * 1 point high (for a picture of the words: its width divided by its height).
 * The words are made smaller when they would not fit: across the page when flat, along the slope when
 * turned, and to under half the page's width when they are repeated all over.
 */
export function planWatermark(page: { width: number; height: number }, wordsWidth: number, look: WatermarkLook): WatermarkPlan {
  const degrees = ANGLE_DEGREES[look.angle];
  const turn = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const width = Math.max(1, page.width);
  const height = Math.max(1, page.height);
  const along = Math.max(0.05, wordsWidth) + 0.2;
  let size = Math.min(width, height) * SIZE_SHARE[look.size];
  // The longest line of words the page has room for, in the direction they run.
  const room = 0.9 * Math.min(cos > 1e-6 ? width / cos : Infinity, sin > 1e-6 ? height / sin : Infinity);
  const most = look.position === 'all' ? Math.min(room, width * 0.5) : room;
  if (along * size > most) size = most / along;
  const boxWidth = along * size;
  const boxHeight = 1.15 * size;
  // How much room a turned copy takes across and down.
  const across = boxWidth * cos + boxHeight * sin;
  const down = boxWidth * sin + boxHeight * cos;
  const edge = height * 0.04;
  let centres: [number, number][];
  if (look.position === 'middle') centres = [[width / 2, height / 2]];
  else if (look.position === 'top') centres = [[width / 2, Math.min(height / 2, edge + down / 2)]];
  else if (look.position === 'bottom') centres = [[width / 2, Math.max(height / 2, height - edge - down / 2)]];
  else {
    const gap = size * 1.6;
    let columns = Math.max(1, Math.floor(width / (across + gap)));
    let rows = Math.max(2, Math.floor(height / (down + gap)));
    while (columns * rows > MOST_COPIES) {
      if (rows > columns && rows > 2) rows--;
      else if (columns > 1) columns--;
      else rows--;
    }
    centres = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) centres.push([(width * (c + 0.5)) / columns, (height * (r + 0.5)) / rows]);
  }
  return { size, boxWidth, boxHeight, degrees, centres };
}

/**
 * The six numbers that turn a drawing about its own middle (`from`) and put that middle at `to`.
 * Both are in the page's own measure, where a turn against the clock is a turn against the clock on screen.
 */
export function turnAbout(from: [number, number], to: [number, number], degrees: number): [number, number, number, number, number, number] {
  const turn = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  return [cos, sin, -sin, cos, to[0] - (cos * from[0] - sin * from[1]), to[1] - (sin * from[0] + cos * from[1])];
}
