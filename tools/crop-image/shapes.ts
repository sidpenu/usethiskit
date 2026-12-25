// SPDX-License-Identifier: AGPL-3.0-or-later
// What Crop Image works out apart from its screen, so it can be tested on its own: the shapes on offer, the kind
// and the name of the saved picture, and which dots of the opened picture a frame stands for.
// The frame itself, and its arithmetic, are Image Studio's (tools/image-studio/cropbox.ts and steps.ts).

import { msg } from '@usethiskit/tool-sdk/i18n';
import type { Size } from '@usethiskit/tool-sdk/imagemath';
import type { Rect } from '@usethiskit/tool-sdk/cropmath';

export interface Shape {
  id: string;
  /** The word or the numbers on the button. */
  label: string;
  /** Width divided by height. Null is free: any shape. */
  ratio: number | null;
}

/** Free first, then square, the upright shapes and the wide ones. */
export const SHAPES: Shape[] = [
  { id: 'free', label: msg('Free'), ratio: null },
  { id: '1-1', label: '1:1', ratio: 1 },
  { id: '4-5', label: '4:5', ratio: 4 / 5 },
  { id: '3-4', label: '3:4', ratio: 3 / 4 },
  { id: '2-3', label: '2:3', ratio: 2 / 3 },
  { id: '9-16', label: '9:16', ratio: 9 / 16 },
  { id: '4-3', label: '4:3', ratio: 4 / 3 },
  { id: '3-2', label: '3:2', ratio: 3 / 2 },
  { id: '16-9', label: '16:9', ratio: 16 / 9 },
];

export type Kind = 'image/jpeg' | 'image/png' | 'image/webp';
export const ENDING: Record<Kind, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The kind a picture is saved as: its own. Anything that is not a PNG or a WebP is saved as a JPG. */
export function kindOf(name: string, type: string): Kind {
  if (type === 'image/png' || /\.png$/i.test(name)) return 'image/png';
  if (type === 'image/webp' || /\.webp$/i.test(name)) return 'image/webp';
  return 'image/jpeg';
}

/** The saved picture's name: the old one with "-cropped" and the ending of the kind it was really written as. */
export function croppedName(name: string, kind: Kind): string {
  const dot = name.lastIndexOf('.');
  const base = (dot > 0 ? name.slice(0, dot) : name).trim() || 'picture';
  return `${base}-cropped.${ENDING[kind]}`;
}

/** True when the frame is around the whole picture, so cropping would change nothing. */
export const isWhole = (frame: Rect, picture: Size): boolean => frame.x === 0 && frame.y === 0 && frame.width === picture.width && frame.height === picture.height;

/**
 * The dots of the opened picture that a frame stands for. The frame is in dots of the picture as it is cropped
 * (`shown`), which is the opened picture itself unless that one is very large. The answer stays inside the opened
 * picture. For a picture that was not made smaller it is the frame, dot for dot.
 */
export function sourcePart(frame: Rect, shown: Size, opened: Size): Rect {
  const kx = opened.width / shown.width;
  const ky = opened.height / shown.height;
  const x = Math.min(opened.width - 1, Math.max(0, frame.x * kx));
  const y = Math.min(opened.height - 1, Math.max(0, frame.y * ky));
  return { x, y, width: Math.max(1, Math.min(opened.width - x, frame.width * kx)), height: Math.max(1, Math.min(opened.height - y, frame.height * ky)) };
}

/**
 * The tallest the picture may be drawn on the screen, in CSS pixels. Beside its choices on a computer; on a phone
 * a little over half the screen, so the shapes and the button stay in view under it. A screen height that is not
 * believable for the width (some browsers report the computer's screen while showing a phone) is not used.
 */
export function roomFor(wide: boolean, across: number, screenTall: number): number {
  if (wide) return 460;
  const believable = screenTall > across && screenTall < across * 2.6;
  const seen = believable ? screenTall * 0.55 : across * 1.2;
  return Math.round(Math.min(640, Math.max(280, seen)));
}
