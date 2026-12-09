// SPDX-License-Identifier: AGPL-3.0-or-later
// The plain arithmetic around the YuNet face finder (docs/ARCHITECTURE.md#finding-faces). No library, no browser:
// these functions run the same in the frame, in the worker and in the unit tests.
//
// How a picture is searched:
//   1. planTiles() cuts the picture into parts: the whole picture, and for a large picture a
//      grid of overlapping parts as well, so that small faces in a big photo are seen larger.
//   2. Each part is shrunk to fit a 640 by 640 square (fitScale), with black filling the rest.
//      The model only takes that one size.
//   3. The model answers with twelve tables. decode() turns them into face boxes in the square.
//   4. toPicture() takes each box back to dots of the picture.
//   5. merge() joins the boxes that several parts found for the same face.
//   6. coverFor() turns a face box into what Blur Image covers: an oval a little larger than the
//      face, or a rectangle where an oval would run off the picture.

/** The model's one input size, in dots: a square of this side. */
export const INPUT = 640;
/** The three grids the model works on, as the dots each cell covers. */
export const STRIDES = [8, 16, 32] as const;

/** A face as the model sees it: a box and how sure the model is, from 0 to 1. */
export interface Face {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
}

/** One part of the picture, in dots of the picture, and how much it is shrunk to fit the model's square. */
export interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Dots of the model's square per dot of the picture. At most 1: a part is never enlarged. */
  scale: number;
}

/** The scale that fits a part of this size into the model's square, never enlarging it. */
export const fitScale = (width: number, height: number, size = INPUT): number => Math.min(1, size / Math.max(width, height));

/** The model's twelve tables, by name: cls_8, obj_8, bbox_8, kps_8, and the same for 16 and 32. */
export type Tables = Record<string, ArrayLike<number>>;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Turns the model's tables into face boxes, in dots of its square.
 * The same steps as OpenCV's FaceDetectorYN for the 2023mar model: for each cell of each grid,
 * score = sqrt(class score × object score), the box centre is the cell plus an offset, and the
 * box size is e^value × the cell size.
 */
export function decode(tables: Tables, threshold: number, size = INPUT): Face[] {
  const faces: Face[] = [];
  for (const stride of STRIDES) {
    const cls = tables[`cls_${stride}`];
    const obj = tables[`obj_${stride}`];
    const box = tables[`bbox_${stride}`];
    if (!cls || !obj || !box) throw new Error(`The face finder's answer has no tables for the grid of ${stride}.`);
    const cols = Math.floor(size / stride);
    const rows = Math.floor(size / stride);
    if (cls.length !== cols * rows || obj.length !== cols * rows || box.length !== cols * rows * 4) throw new Error(`The face finder's tables for the grid of ${stride} have an unexpected size.`);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const score = Math.sqrt(clamp01(cls[i]) * clamp01(obj[i]));
        if (!(score >= threshold)) continue;
        const cx = (c + box[i * 4]) * stride;
        const cy = (r + box[i * 4 + 1]) * stride;
        const w = Math.exp(box[i * 4 + 2]) * stride;
        const h = Math.exp(box[i * 4 + 3]) * stride;
        if (!Number.isFinite(cx + cy + w + h)) continue;
        faces.push({ x: cx - w / 2, y: cy - h / 2, w, h, score });
      }
    }
  }
  return faces;
}

/** A face found in a part of the picture, taken back to dots of the whole picture. */
export function toPicture(face: Face, tile: Tile): Face {
  return { x: tile.x + face.x / tile.scale, y: tile.y + face.y / tile.scale, w: face.w / tile.scale, h: face.h / tile.scale, score: face.score };
}

export interface TileOptions {
  /** Pictures whose longer side is at most this are searched whole, once. */
  wholeUpTo?: number;
  /** The grid has at most this many parts along a side. */
  maxGrid?: number;
  /** Below this longer side a part gains nothing over the whole picture. */
  partSide?: number;
}

/** Where the parts along one side start, for parts of length `part` over a side of length `side`, overlapping. */
function starts(side: number, part: number): number[] {
  if (side <= part) return [0];
  const count = Math.ceil(side / (part * 0.8));
  return Array.from({ length: count }, (_, i) => Math.round((i * (side - part)) / (count - 1)));
}

/**
 * The parts of a picture to search: always the whole picture first, and for a large picture a grid
 * of parts that overlap by about a fifth, so a face on a border is whole in at least one of them.
 */
export function planTiles(width: number, height: number, options: TileOptions = {}): Tile[] {
  const wholeUpTo = options.wholeUpTo ?? INPUT * 1.5;
  const maxGrid = options.maxGrid ?? 3;
  const partSide = options.partSide ?? INPUT * 2;
  const tiles: Tile[] = [{ x: 0, y: 0, w: width, h: height, scale: fitScale(width, height) }];
  const longer = Math.max(width, height);
  if (longer <= wholeUpTo) return tiles;
  const n = Math.max(2, Math.min(maxGrid, Math.ceil(longer / partSide)));
  const part = Math.ceil((longer / n) * 1.25);
  for (const y of starts(height, part)) {
    for (const x of starts(width, part)) {
      const w = Math.min(part, width - x);
      const h = Math.min(part, height - y);
      tiles.push({ x, y, w, h, scale: fitScale(w, h) });
    }
  }
  return tiles;
}

const area = (f: { w: number; h: number }) => Math.max(0, f.w) * Math.max(0, f.h);
function overlap(a: Face, b: Face): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

export interface MergeOptions {
  /** Boxes that share more than this part of their joint area are the same face. */
  sameFace?: number;
  /** A box that lies more than this part inside another is the same face, seen cut off by a border. */
  inside?: number;
}

/**
 * Joins boxes that are the same face, found twice or cut off by the border of a part. The most certain
 * box is taken first; a box that is the same face as one already taken widens it to cover both, so
 * nothing either box covered is lost. The faces come back most certain first.
 */
export function merge(faces: Face[], options: MergeOptions = {}): Face[] {
  const sameFace = options.sameFace ?? 0.3;
  const inside = options.inside ?? 0.6;
  const kept: Face[] = [];
  for (const face of [...faces].sort((a, b) => b.score - a.score)) {
    const twin = kept.find((k) => {
      const shared = overlap(k, face);
      if (!shared) return false;
      return shared / (area(k) + area(face) - shared) > sameFace || shared / Math.min(area(k), area(face)) > inside;
    });
    if (!twin) {
      kept.push({ ...face });
      continue;
    }
    const x1 = Math.max(twin.x + twin.w, face.x + face.w);
    const y1 = Math.max(twin.y + twin.h, face.y + face.h);
    twin.x = Math.min(twin.x, face.x);
    twin.y = Math.min(twin.y, face.y);
    twin.w = x1 - twin.x;
    twin.h = y1 - twin.y;
  }
  return kept;
}

/** What Blur Image covers for one face, in dots of the picture. */
export interface Cover {
  x: number;
  y: number;
  w: number;
  h: number;
  shape?: 'oval';
}

export interface CoverOptions {
  /** How much wider than the face's box the oval is. An oval this much larger than a box covers the box's corners too. */
  wider?: number;
  /** How much taller: a little more than wider, for the forehead and the chin. */
  taller?: number;
}

/**
 * Turns a face box into the part to cover: an oval around the face, a little larger than the box, so
 * that the box's own corners are inside it. Where that oval would run off the picture, the picture's
 * edge would cut it, and Blur Image draws an oval inside what is left. That smaller oval could miss
 * part of the face, so there a rectangle is used instead, clipped to the picture.
 */
export function coverFor(face: Face, width: number, height: number, options: CoverOptions = {}): Cover {
  const wider = options.wider ?? 1.45;
  const taller = options.taller ?? 1.5;
  const cx = face.x + face.w / 2;
  const cy = face.y + face.h / 2;
  const w = face.w * wider;
  const h = face.h * taller;
  const oval = { x: cx - w / 2, y: cy - h / 2, w, h };
  if (oval.x >= 0 && oval.y >= 0 && oval.x + oval.w <= width && oval.y + oval.h <= height) return { ...oval, shape: 'oval' };
  // The rectangle is the face box grown a little, cut to the picture.
  const gw = face.w * 1.2;
  const gh = face.h * 1.25;
  const x0 = Math.max(0, cx - gw / 2);
  const y0 = Math.max(0, cy - gh / 2);
  const x1 = Math.min(width, cx + gw / 2);
  const y1 = Math.min(height, cy + gh / 2);
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/**
 * Fills the model's input from a square of picture dots (red, green, blue, opacity for each dot, the
 * way a canvas gives them). The model wants three planes, blue first, of values from 0 to 255.
 */
export function toInput(rgba: ArrayLike<number>, size = INPUT): Float32Array {
  const plane = size * size;
  if (rgba.length !== plane * 4) throw new Error(`Expected ${plane * 4} values for a ${size} by ${size} square, got ${rgba.length}.`);
  const out = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) {
    out[i] = rgba[i * 4 + 2];
    out[plane + i] = rgba[i * 4 + 1];
    out[plane * 2 + i] = rgba[i * 4];
  }
  return out;
}

/**
 * True when most of `cover` (more than `share` of its area) already lies inside one of `boxes`, so a face
 * found again need not be covered twice. Boxes are in the same units, and may run any way round.
 */
export function isCovered(cover: { x: number; y: number; w: number; h: number }, boxes: { x: number; y: number; w: number; h: number }[], share = 0.5): boolean {
  const a = area(cover);
  if (!a) return false;
  return boxes.some((raw) => {
    const b = { x: Math.min(raw.x, raw.x + raw.w), y: Math.min(raw.y, raw.y + raw.h), w: Math.abs(raw.w), h: Math.abs(raw.h), score: 0 };
    return overlap({ ...cover, score: 0 }, b) / a > share;
  });
}
