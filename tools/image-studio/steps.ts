// SPDX-License-Identifier: AGPL-3.0-or-later
// What Image Studio keeps for each picture: a short list of steps, each applied to the result of the ones
// before it, and a history of those lists for undo and redo (docs/ARCHITECTURE.md#the-two-studios). Plain arithmetic, no pixels:
// the screen uses it to know the size of the picture after each step, and the worker (core.ts) uses the
// same steps to change the dots. Kept apart from both so it can be tested on its own.

import type { Size } from '@usethiskit/tool-sdk/imagemath';
import { largestFrame, type Rect } from '@usethiskit/tool-sdk/cropmath';

export type HideStyle = 'black' | 'blur' | 'pixelate';

/** A part to cover, in dots of the picture as it is at that step. */
export interface HideBox {
  x: number;
  y: number;
  w: number;
  h: number;
  shape?: 'box' | 'oval';
}

export interface Adjust {
  /** Each from -100 to 100. 0 changes nothing. */
  brightness: number;
  contrast: number;
  /** Colour strength. -100 is black and white. */
  colour: number;
  /** Above 0 warmer (more red, less blue), below 0 cooler. */
  warmth: number;
}

export type Step =
  /** A quarter turn: 1 to the right (clockwise), 3 to the left. */
  | { kind: 'turn'; quarters: 1 | 3 }
  /** A mirror: 'h' swaps left and right, 'v' swaps top and bottom. */
  | { kind: 'flip'; axis: 'h' | 'v' }
  /** A small turn, in degrees, clockwise above 0. The picture is cut to the largest part with no empty corners. */
  | { kind: 'straighten'; degrees: number }
  | ({ kind: 'crop' } & Rect)
  /** A new size in dots. Never larger than the picture: a larger size is ignored. */
  | { kind: 'resize'; width: number; height: number }
  | ({ kind: 'adjust' } & Adjust)
  | { kind: 'hide'; style: HideStyle; boxes: HideBox[] };

export const NO_ADJUST: Adjust = { brightness: 0, contrast: 0, colour: 0, warmth: 0 };
/** How far Straighten turns, either way. */
export const MAX_STRAIGHTEN = 15;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * The size of the largest part, of the same shape, that fits inside a picture turned by `degrees`.
 * Straighten keeps that part, so the turned picture has no empty corners.
 */
export function straightenedSize(size: Size, degrees: number): Size {
  const a = (Math.abs(degrees) * Math.PI) / 180;
  if (!a) return { ...size };
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = Math.min(size.width / (size.width * c + size.height * s), size.height / (size.width * s + size.height * c));
  return { width: Math.max(1, Math.floor(size.width * k)), height: Math.max(1, Math.floor(size.height * k)) };
}

/** A crop as whole dots inside a picture of this size, and at least one dot. */
export function cropInside(rect: Rect, size: Size): Rect {
  const x = clamp(Math.round(rect.x), 0, size.width - 1);
  const y = clamp(Math.round(rect.y), 0, size.height - 1);
  return { x, y, width: clamp(Math.round(rect.width), 1, size.width - x), height: clamp(Math.round(rect.height), 1, size.height - y) };
}

/** The size a resize step gives a picture of this size: what it asks for, but never larger. */
export function resizedSize(size: Size, wanted: Size): Size {
  if (!(wanted.width >= 1 && wanted.height >= 1)) return { ...size };
  if (wanted.width >= size.width && wanted.height >= size.height) return { ...size };
  return { width: clamp(Math.round(wanted.width), 1, size.width), height: clamp(Math.round(wanted.height), 1, size.height) };
}

/** The size of a picture after one step. */
export function sizeAfterStep(size: Size, step: Step): Size {
  switch (step.kind) {
    case 'turn':
      return { width: size.height, height: size.width };
    case 'straighten':
      return straightenedSize(size, step.degrees);
    case 'crop': {
      const r = cropInside(step, size);
      return { width: r.width, height: r.height };
    }
    case 'resize':
      return resizedSize(size, step);
    default:
      return { ...size };
  }
}

/** The size of a picture after all the steps. */
export const sizeAfter = (size: Size, steps: readonly Step[]): Size => steps.reduce(sizeAfterStep, { ...size });

export const isPlainAdjust = (a: Adjust) => !a.brightness && !a.contrast && !a.colour && !a.warmth;

/**
 * Where the Adjust sliders write: the last adjust step, when only turns, flips and crops follow it (those do not
 * change colours, so the order makes no difference), or -1 when a new adjust step must be added at the end.
 */
export function adjustSlot(steps: readonly Step[]): number {
  for (let i = steps.length - 1; i >= 0; i--) {
    const kind = steps[i].kind;
    if (kind === 'adjust') return i;
    if (kind !== 'turn' && kind !== 'flip' && kind !== 'crop') return -1;
  }
  return -1;
}

/** The adjustment the sliders show: the one in `adjustSlot`, or none. */
export function currentAdjust(steps: readonly Step[]): Adjust {
  const s = steps[adjustSlot(steps)];
  return s?.kind === 'adjust' ? { brightness: s.brightness, contrast: s.contrast, colour: s.colour, warmth: s.warmth } : { ...NO_ADJUST };
}

/** The steps with the adjustment the sliders show set to `a`. An adjustment that changes nothing is taken out. */
export function withAdjust(steps: readonly Step[], a: Adjust): Step[] {
  const at = adjustSlot(steps);
  const out = [...steps];
  const step: Step = { kind: 'adjust', ...a };
  if (at >= 0) {
    if (isPlainAdjust(a)) out.splice(at, 1);
    else out[at] = step;
  } else if (!isPlainAdjust(a)) out.push(step);
  return out;
}

/**
 * The steps with `step` put last. A step of the same kind already last is replaced, so moving a slider many
 * times makes one step, not hundreds. Two kinds are never merged: turns and flips are always added.
 * An adjust step that changes nothing, or a straighten of 0 degrees, is removed instead.
 */
export function putLast(steps: readonly Step[], step: Step): Step[] {
  const replace = (step.kind === 'adjust' || step.kind === 'straighten' || step.kind === 'resize' || step.kind === 'hide') && steps[steps.length - 1]?.kind === step.kind;
  const out = replace ? steps.slice(0, -1) : [...steps];
  const empty = (step.kind === 'adjust' && isPlainAdjust(step)) || (step.kind === 'straighten' && !step.degrees) || (step.kind === 'hide' && !step.boxes.length);
  if (!empty) out.push(step);
  return out;
}

/** Undo and redo over lists of steps. Every change is a new list; nothing is changed in place. */
export class History {
  private lists: Step[][] = [[]];
  private at = 0;

  get steps(): readonly Step[] {
    return this.lists[this.at];
  }
  get canUndo(): boolean {
    return this.at > 0;
  }
  get canRedo(): boolean {
    return this.at < this.lists.length - 1;
  }
  /** Makes `steps` the current list. Anything that could have been redone is dropped. Nothing happens if it is the same. */
  push(steps: readonly Step[]): boolean {
    if (JSON.stringify(steps) === JSON.stringify(this.steps)) return false;
    this.lists = this.lists.slice(0, this.at + 1);
    this.lists.push(steps.map((s) => structuredCopy(s)));
    this.at = this.lists.length - 1;
    return true;
  }
  undo(): boolean {
    if (!this.canUndo) return false;
    this.at--;
    return true;
  }
  redo(): boolean {
    if (!this.canRedo) return false;
    this.at++;
    return true;
  }
  /** Back to the picture as it was opened. Can itself be undone. */
  startOver(): boolean {
    return this.push([]);
  }
}

const structuredCopy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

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
