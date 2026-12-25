// SPDX-License-Identifier: AGPL-3.0-or-later
// The crop frame of Image Studio: lies over the picture, can be moved, and resized from any of its four
// corners, free or at a fixed shape. Works with a mouse, a finger and the keyboard. The arithmetic is in
// steps.ts (dragCorner) and the shared cropmath.ts. Plain DOM (docs/ARCHITECTURE.md#no-framework).

import { h } from '@usethiskit/tool-sdk/ui';
import { t } from '@usethiskit/tool-sdk/i18n';
import { keepInside, moveFrame, type Rect } from '@usethiskit/tool-sdk/cropmath';
import type { Size } from '@usethiskit/tool-sdk/imagemath';
import { cropInside, dragCorner, startFrame, type Corner } from './steps.ts';

export interface CropBox {
  element: HTMLElement;
  /** Starts again on a picture of this size, with the largest frame of the shape (null is free). */
  reset(size: Size, ratio: number | null): void;
  /** The frame, in whole dots. */
  rect(): Rect;
  /** True when the frame covers the whole picture, so cropping would change nothing. */
  whole(): boolean;
}

const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];

export function createCropBox(onChange: () => void): CropBox {
  let size: Size = { width: 1, height: 1 };
  let ratio: number | null = null;
  let frame: Rect = { x: 0, y: 0, width: 1, height: 1 };
  let drag: { corner: Corner | null; startX: number; startY: number; orig: Rect } | null = null;

  const handles = CORNERS.map((c) => h('span', { class: `cropbox__handle cropbox__handle--${c}`, dataset: { corner: c }, 'aria-hidden': 'true' }));
  const box = h(
    'div',
    { class: 'cropbox__frame', tabindex: '0', role: 'group', 'aria-label': t('The part to keep. Arrow keys move it. Plus and minus make it larger or smaller.') },
    h('span', { class: 'cropbox__third cropbox__third--v1', 'aria-hidden': 'true' }),
    h('span', { class: 'cropbox__third cropbox__third--v2', 'aria-hidden': 'true' }),
    h('span', { class: 'cropbox__third cropbox__third--h1', 'aria-hidden': 'true' }),
    h('span', { class: 'cropbox__third cropbox__third--h2', 'aria-hidden': 'true' }),
    ...handles,
  );
  const element = h('div', { class: 'cropbox' }, box);

  function place() {
    // CSSOM, not style attributes: the frame's policy blocks those (docs/SECURITY-MODEL.md).
    box.style.left = `${(frame.x / size.width) * 100}%`;
    box.style.top = `${(frame.y / size.height) * 100}%`;
    box.style.width = `${(frame.width / size.width) * 100}%`;
    box.style.height = `${(frame.height / size.height) * 100}%`;
  }
  const set = (next: Rect, tell = true) => {
    frame = next;
    place();
    if (tell) onChange();
  };

  const point = (e: PointerEvent) => {
    const r = element.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * size.width, y: ((e.clientY - r.top) / r.height) * size.height };
  };

  element.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    const at = point(e);
    const corner = (target.dataset.corner as Corner | undefined) ?? null;
    if (!corner && !target.closest('.cropbox__frame')) return;
    drag = { corner, startX: at.x, startY: at.y, orig: { ...frame } };
    box.focus({ preventScroll: true });
    try {
      element.setPointerCapture(e.pointerId);
    } catch {
      // Without capture the drag still works while the pointer stays over the picture.
    }
    e.preventDefault();
  });
  element.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const at = point(e);
    const o = drag.orig;
    if (!drag.corner) {
      set(moveFrame(o, at.x - drag.startX, at.y - drag.startY, size), false);
      return;
    }
    // The corner being dragged follows the pointer by the distance moved.
    const west = drag.corner === 'nw' || drag.corner === 'sw';
    const north = drag.corner === 'nw' || drag.corner === 'ne';
    const cx = (west ? o.x : o.x + o.width) + (at.x - drag.startX);
    const cy = (north ? o.y : o.y + o.height) + (at.y - drag.startY);
    set(dragCorner(o, drag.corner, cx, cy, size, ratio, Math.max(8, Math.min(size.width, size.height) / 20)), false);
  });
  const end = (e: PointerEvent) => {
    if (!drag) return;
    // Cancelled (a second finger came to zoom): the frame goes back to where it was.
    if (e.type === 'pointercancel') set(drag.orig, false);
    drag = null;
    if (element.hasPointerCapture(e.pointerId)) element.releasePointerCapture(e.pointerId);
    onChange();
  };
  element.addEventListener('pointerup', end);
  element.addEventListener('pointercancel', end);

  box.addEventListener('keydown', (e) => {
    const step = Math.max(size.width, size.height) / (e.shiftKey ? 10 : 100);
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    const grow = e.key === '+' || e.key === '=' ? 1.05 : e.key === '-' || e.key === '_' ? 1 / 1.05 : 0;
    if (dx || dy) set(moveFrame(frame, dx, dy, size));
    else if (grow) {
      // Larger or smaller around the middle, keeping the shape, inside the picture.
      const r = ratio ?? frame.width / frame.height;
      let width = Math.max(8, frame.width * grow);
      width = Math.min(width, size.width, size.height * r);
      const height = width / r;
      set(keepInside({ x: frame.x + (frame.width - width) / 2, y: frame.y + (frame.height - height) / 2, width, height }, size));
    } else return;
    e.preventDefault();
  });

  return {
    element,
    reset(next, shape) {
      size = { ...next };
      ratio = shape;
      drag = null;
      set(startFrame(size, ratio), false);
    },
    rect: () => cropInside(frame, size),
    whole() {
      const r = cropInside(frame, size);
      return r.x === 0 && r.y === 0 && r.width === size.width && r.height === size.height;
    },
  };
}
