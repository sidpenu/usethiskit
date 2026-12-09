// SPDX-License-Identifier: AGPL-3.0-or-later
// Sizes for the picture tools. Plain arithmetic, kept apart from the screen so it can be tested.

import { msg } from './i18n-core.ts';

export interface Size {
  width: number;
  height: number;
}

/** Phones refuse to draw on anything larger than about this many dots. */
export const MAX_DOTS = 16_000_000;

const whole = (n: number) => Math.max(1, Math.round(n));

/** The size that fits inside a square of `longest` dots, keeping the shape. Never larger than the picture. */
export function fitLongest(size: Size, longest: number): Size {
  const side = Math.max(size.width, size.height);
  if (!(longest > 0) || side <= longest) return { ...size };
  const scale = longest / side;
  return { width: whole(size.width * scale), height: whole(size.height * scale) };
}

/** The size at `percent` of the original, between 1 and 100. */
export function scaleBy(size: Size, percent: number): Size {
  const p = Math.min(100, Math.max(1, percent)) / 100;
  return p >= 1 ? { ...size } : { width: whole(size.width * p), height: whole(size.height * p) };
}

/** Brings a size under what a phone can draw, keeping the shape. */
export function drawable(size: Size): Size {
  const dots = size.width * size.height;
  if (dots <= MAX_DOTS) return { ...size };
  const scale = Math.sqrt(MAX_DOTS / dots);
  return { width: Math.max(1, Math.floor(size.width * scale)), height: Math.max(1, Math.floor(size.height * scale)) };
}

/**
 * The quality a picture is stored at for a point on the Compress Image slider.
 * The slider runs from 0 (best quality) to 100 (smallest file). The answer runs from 0.95 down to 0.35.
 */
export function qualityAt(value: number): number {
  const v = Math.min(100, Math.max(0, Number(value) || 0));
  return Math.round((0.95 - (v / 100) * 0.6) * 100) / 100;
}

/** What a point on that slider means, in plain words. */
/** Words for a step of the slider, in English. The screen translates them (docs/ARCHITECTURE.md#languages). */
export function qualityWords(value: number): string {
  return value <= 15 ? msg('Best quality. The difference cannot be seen.') : value <= 35 ? msg('High quality.') : value <= 60 ? msg('Good quality. Fine for websites and email.') : value <= 85 ? msg('Lower quality. Fine for small pictures.') : msg('Smallest file. Blocks and smudges can show.');
}

/** How much smaller, in whole percent. 0 when not smaller. */
export const savedPercent = (before: number, after: number) => (before > 0 && after < before ? Math.round((1 - after / before) * 100) : 0);
