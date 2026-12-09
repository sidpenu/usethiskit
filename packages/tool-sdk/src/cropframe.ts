// SPDX-License-Identifier: AGPL-3.0-or-later
// A picture with a frame of a fixed shape over it. The person drags the frame to choose the part to keep,
// and makes it larger or smaller with its corner or a slider. The frame always keeps its shape and stays
// inside the picture. It works with a mouse, a finger (pointer events) and the keyboard.
// The arithmetic is in cropmath.ts, which has its own tests. Looks are in cropframe.css.
// Plain DOM, like every tool screen (docs/ARCHITECTURE.md#no-framework).

import { h } from './ui.ts';
import { t } from './i18n.ts';
import type { Size } from './imagemath.ts';
import { cropRect, frameAtShare, largestFrame, moveFrame, resizeToward, shareOf, SMALLEST_SHARE, type Rect } from './cropmath.ts';

export interface CropFrame {
  /** The picture with the frame over it. */
  element: HTMLElement;
  /** The labelled slider that sets the frame's size. Place it near the picture. */
  sizeControl: HTMLElement;
  /** Shows a picture, with the largest frame of this shape (width divided by height) in its middle. */
  show(picture: ImageBitmap, ratio: number): void;
  /** Changes the shape. The frame becomes the largest of the new shape, in the middle. */
  setShape(ratio: number): void;
  /** Something drawn inside the frame, such as a guide for where a head goes. It is stretched to the frame. */
  setGuide(guide: Element | null): void;
  /** The part in the frame, in whole dots of the picture. */
  crop(): Rect;
  /** The picture's size in dots. */
  readonly size: Size;
}

export interface CropFrameOptions {
  /** Called after the frame moved or changed size. */
  onChange: () => void;
  /** What the picture is, for screen readers. */
  label: string;
}

/** The longest side of the picture as it is drawn on screen. The saved result is cut from the full picture. */
const PREVIEW_SIDE = 1400;
let made = 0;

export function createCropFrame(options: CropFrameOptions): CropFrame {
  const id = `cropsize-${++made}`;
  let W = 1;
  let H = 1;
  let ratio = 1;
  let frame: Rect = { x: 0, y: 0, width: 1, height: 1 };
  let drag: { kind: 'move' | 'size'; startX: number; startY: number; orig: Rect } | null = null;

  const canvas = h('canvas', { class: 'cropframe__picture', role: 'img', 'aria-label': options.label });
  const guideHolder = h('div', { class: 'cropframe__guide', 'aria-hidden': 'true' });
  const handle = h('span', { class: 'cropframe__handle', 'aria-hidden': 'true' });
  const box = h('div', {
    class: 'cropframe__box',
    tabindex: '0',
    role: 'group',
    'aria-label': t('The part to keep. Arrow keys move it. Plus and minus make it larger or smaller.'),
  }, guideHolder, handle);
  const stage = h('div', { class: 'cropframe' }, canvas, box);
  const slider = h('input', { class: 'cropframe__slider', id, type: 'range', min: String(SMALLEST_SHARE * 100), max: '100', step: '1', value: '100' });
  const sizeControl = h('div', { class: 'cropframe__size' }, h('label', { class: 'cropframe__label', for: id, text: t('Frame size') }), slider);

  const size = () => ({ width: W, height: H });

  function place() {
    box.style.left = `${(frame.x / W) * 100}%`;
    box.style.top = `${(frame.y / H) * 100}%`;
    box.style.width = `${(frame.width / W) * 100}%`;
    box.style.height = `${(frame.height / H) * 100}%`;
    const share = Math.round(shareOf(frame, size(), ratio) * 100);
    slider.value = String(share);
    slider.setAttribute('aria-valuetext', `${share} percent of the largest frame`);
  }

  function set(next: Rect) {
    frame = next;
    place();
    options.onChange();
  }

  slider.addEventListener('input', () => set(frameAtShare(frame, Number(slider.value) / 100, size(), ratio)));

  box.addEventListener('keydown', (e) => {
    // One press moves the frame by a hundredth of the picture, or a tenth with Shift.
    const step = Math.max(W, H) / (e.shiftKey ? 10 : 100);
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    const grow = e.key === '+' || e.key === '=' ? 0.05 : e.key === '-' || e.key === '_' ? -0.05 : 0;
    if (dx || dy) set(moveFrame(frame, dx, dy, size()));
    else if (grow) set(frameAtShare(frame, shareOf(frame, size(), ratio) + grow, size(), ratio));
    else return;
    e.preventDefault();
  });

  const point = (e: PointerEvent) => {
    const rect = stage.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  };

  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    const at = point(e);
    if (target === handle) drag = { kind: 'size', startX: at.x, startY: at.y, orig: { ...frame } };
    else if (target.closest('.cropframe__box')) drag = { kind: 'move', startX: at.x, startY: at.y, orig: { ...frame } };
    else {
      // A press outside the frame brings the frame there, and it can be dragged on from there.
      set(moveFrame(frame, at.x - (frame.x + frame.width / 2), at.y - (frame.y + frame.height / 2), size()));
      drag = { kind: 'move', startX: at.x, startY: at.y, orig: { ...frame } };
    }
    box.focus({ preventScroll: true });
    try {
      stage.setPointerCapture(e.pointerId);
    } catch {
      // Without capture the drag still works while the pointer stays over the picture.
    }
    e.preventDefault();
  });

  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const at = point(e);
    if (drag.kind === 'move') frame = moveFrame(drag.orig, at.x - drag.startX, at.y - drag.startY, size());
    else frame = resizeToward(drag.orig, drag.orig.x + drag.orig.width + (at.x - drag.startX), drag.orig.y + drag.orig.height + (at.y - drag.startY), size(), ratio);
    place();
  });

  const end = (e: PointerEvent) => {
    if (!drag) return;
    drag = null;
    if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
    options.onChange();
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  return {
    element: stage,
    sizeControl,
    get size() {
      return size();
    },
    show(picture, shape) {
      W = picture.width;
      H = picture.height;
      const scale = Math.min(1, PREVIEW_SIDE / Math.max(W, H));
      canvas.width = Math.max(1, Math.round(W * scale));
      canvas.height = Math.max(1, Math.round(H * scale));
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
      // No taller than about half a phone screen, so the page can still be scrolled past it.
      stage.style.maxWidth = `min(100%, calc(22rem * ${(W / H).toFixed(4)}))`;
      ratio = shape;
      drag = null;
      set(largestFrame(size(), ratio));
    },
    setShape(shape) {
      ratio = shape;
      set(largestFrame(size(), ratio));
    },
    setGuide(guide) {
      guideHolder.replaceChildren(...(guide ? [guide] : []));
    },
    crop: () => cropRect(frame, size()),
  };
}
