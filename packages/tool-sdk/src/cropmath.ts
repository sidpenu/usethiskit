// SPDX-License-Identifier: AGPL-3.0-or-later
// The arithmetic behind the crop frame (cropframe.ts): a frame of a fixed shape over a picture.
// Plain functions, kept apart from the screen so they can be tested. All sizes are in dots of the picture.

import type { Size } from './imagemath.ts';

/** A part of a picture. `x` and `y` are its top left corner. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The largest frame of this shape (width divided by height) that fits the picture, in its middle. */
export function largestFrame(picture: Size, ratio: number): Rect {
  const r = ratio > 0 && Number.isFinite(ratio) ? ratio : 1;
  let width = picture.width;
  let height = width / r;
  if (height > picture.height) {
    height = picture.height;
    width = height * r;
  }
  return { x: (picture.width - width) / 2, y: (picture.height - height) / 2, width, height };
}

/** Puts a frame back inside the picture without changing its size or shape. */
export function keepInside(frame: Rect, picture: Size): Rect {
  return { ...frame, x: clamp(frame.x, 0, Math.max(0, picture.width - frame.width)), y: clamp(frame.y, 0, Math.max(0, picture.height - frame.height)) };
}

/** Moves a frame by some dots, stopping at the edges of the picture. */
export function moveFrame(frame: Rect, dx: number, dy: number, picture: Size): Rect {
  return keepInside({ ...frame, x: frame.x + dx, y: frame.y + dy }, picture);
}

/** The smallest a frame may be, as a share of the largest. */
export const SMALLEST_SHARE = 0.1;

/**
 * A frame of the given share of the largest (0.1 to 1), with the same middle as `frame` where it fits.
 * The shape is kept and the frame stays inside the picture.
 */
export function frameAtShare(frame: Rect, share: number, picture: Size, ratio: number): Rect {
  const largest = largestFrame(picture, ratio);
  const s = clamp(Number.isFinite(share) ? share : 1, SMALLEST_SHARE, 1);
  const width = largest.width * s;
  const height = largest.height * s;
  const cx = frame.x + frame.width / 2;
  const cy = frame.y + frame.height / 2;
  return keepInside({ x: cx - width / 2, y: cy - height / 2, width, height }, picture);
}

/** How large a frame is, as a share of the largest frame of its shape (0.1 to 1). */
export function shareOf(frame: Rect, picture: Size, ratio: number): number {
  const largest = largestFrame(picture, ratio);
  return clamp(largest.width > 0 ? frame.width / largest.width : 1, SMALLEST_SHARE, 1);
}

/**
 * A frame resized from its top left corner so that its bottom right corner follows a point,
 * as when a person drags the corner handle. The shape is kept and it stays inside the picture.
 */
export function resizeToward(frame: Rect, toX: number, toY: number, picture: Size, ratio: number): Rect {
  const largest = largestFrame(picture, ratio);
  // The width asked for by the point, either across or down, whichever is larger.
  const wanted = Math.max(toX - frame.x, (toY - frame.y) * ratio);
  const room = Math.min(picture.width - frame.x, (picture.height - frame.y) * ratio);
  const width = clamp(wanted, largest.width * SMALLEST_SHARE, Math.max(largest.width * SMALLEST_SHARE, room));
  return keepInside({ x: frame.x, y: frame.y, width, height: width / ratio }, picture);
}

/** The part to cut out, in whole dots, always inside the picture and at least one dot. */
export function cropRect(frame: Rect, picture: Size): Rect {
  const x = clamp(Math.round(frame.x), 0, picture.width - 1);
  const y = clamp(Math.round(frame.y), 0, picture.height - 1);
  const width = clamp(Math.round(frame.width), 1, picture.width - x);
  const height = clamp(Math.round(frame.height), 1, picture.height - y);
  return { x, y, width, height };
}

/**
 * The size to save a cut-out part at, for a wanted size. The wanted size when the part has at least
 * that many dots. Otherwise the wanted shape at the size the part has, because a picture is never made larger.
 */
export function outputSize(part: Size, wanted: Size): { size: Size; smaller: boolean } {
  if (part.width >= wanted.width && part.height >= wanted.height) return { size: { ...wanted }, smaller: false };
  const scale = Math.min(part.width / wanted.width, part.height / wanted.height);
  return { size: { width: Math.max(1, Math.floor(wanted.width * scale)), height: Math.max(1, Math.floor(wanted.height * scale)) }, smaller: true };
}

/** A crop as whole dots inside a picture of this size, and at least one dot. */
export function cropInside(rect: Rect, size: Size): Rect {
  const x = clamp(Math.round(rect.x), 0, size.width - 1);
  const y = clamp(Math.round(rect.y), 0, size.height - 1);
  return { x, y, width: clamp(Math.round(rect.width), 1, size.width - x), height: clamp(Math.round(rect.height), 1, size.height - y) };
}

// ---------- the crop frame ----------

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/** The frame a crop starts with: the whole picture when free, or the largest frame of the shape, in the middle. */
export const startFrame = (size: Size, ratio: number | null): Rect => (ratio ? largestFrame(size, ratio) : { x: 0, y: 0, width: size.width, height: size.height });

/**
 * A frame after one of its corners was dragged to a point. The opposite corner stays where it is. With a
 * ratio, the frame keeps that shape. The frame stays inside the picture and is never smaller than `least` dots.
 */
export function dragCorner(frame: Rect, corner: Corner, px: number, py: number, size: Size, ratio: number | null, least = 8): Rect {
  const west = corner === 'nw' || corner === 'sw';
  const north = corner === 'nw' || corner === 'ne';
  // The corner that stays.
  const ax = west ? frame.x + frame.width : frame.x;
  const ay = north ? frame.y + frame.height : frame.y;
  // How much room there is from that corner to the picture's edge, in the direction dragged.
  const roomX = west ? ax : size.width - ax;
  const roomY = north ? ay : size.height - ay;
  const min = Math.min(least, roomX, roomY);
  let w = clamp(west ? ax - px : px - ax, min, roomX);
  let h = clamp(north ? ay - py : py - ay, min, roomY);
  if (ratio) {
    // The larger of the two asks wins, then both are cut down to fit the room.
    w = Math.max(w, h * ratio);
    w = Math.min(w, roomX, roomY * ratio);
    w = Math.max(w, Math.min(min, roomX, roomY * ratio));
    h = w / ratio;
  }
  return { x: west ? ax - w : ax, y: north ? ay - h : ay, width: w, height: h };
}
