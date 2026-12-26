// SPDX-License-Identifier: AGPL-3.0-or-later
// A see-through layer that sits over a picture or a page and lets a person mark
// parts of it with boxes: drag to draw one, drag a box to move it, drag its
// corner to resize it, and tap the red X on the chosen box to remove it. Everything can also be done from the keyboard.
// Plain DOM, like the rest of the tool screens (docs/ARCHITECTURE.md#no-framework).
// Its looks are in packages/ui/src/components.css, under "box layer".

import { h, icon } from './ui.ts';
import { t } from './i18n.ts';

/** A marked part, in the units given to `reset` (dots of a picture, for example). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Set for an oval that just fits inside the box. Left out for a plain rectangle. */
  shape?: 'oval';
  /** For tools with several kinds of box: which kind this is, and whatever belongs to it. The layer only carries them along. */
  kind?: string;
  data?: unknown;
}

export interface BoxLayer {
  /** Put this over the picture. It must have exactly the picture's size on screen. */
  element: HTMLElement;
  /** The boxes as they are now. Do not change the list from outside: use the functions below. */
  readonly boxes: Box[];
  /** Position of the chosen box in `boxes`, or -1. */
  readonly selected: number;
  /** Starts again for a picture of this size, with these boxes. Does not call `onChange`. */
  reset(width: number, height: number, boxes?: Box[]): void;
  /** Adds a box in the middle, for people who cannot or would rather not drag. */
  add(): void;
  removeSelected(): void;
  clear(): void;
  /** Draws the boxes again as they are, keeping the chosen one. For tools that change what a box shows. Does not call `onChange`. */
  redraw(): void;
}

export interface BoxLayerOptions {
  /** Called after the boxes or the chosen box changed. */
  onChange: () => void;
  /** Called when the last box was removed from the keyboard or a button, so the focus can go somewhere sensible. */
  onEmpty?: () => void;
  /** What a box is called for screen readers. Default "Covered part". */
  noun?: string;
  /** The shape new boxes get. Asked each time one is made. Default: a rectangle. */
  shape?: () => 'box' | 'oval';
  /** Lets the tool dress a box up after it is drawn: a class, a picture, some words. */
  decorate?: (element: HTMLElement, box: Box, index: number) => void;
  /**
   * For tools where a tap, without dragging, should place something. Given the tapped point, returns the box to
   * put there, or null for nothing. Without this, a tap makes no box.
   */
  onTap?: (x: number, y: number) => Box | null;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const normal = (b: Box): Box => ({ ...b, x: Math.min(b.x, b.x + b.w), y: Math.min(b.y, b.y + b.h), w: Math.abs(b.w), h: Math.abs(b.h) });

export function createBoxLayer(options: BoxLayerOptions): BoxLayer {
  const noun = options.noun ?? t('Covered part');
  let W = 1;
  let H = 1;
  let boxes: Box[] = [];
  let selected = -1;
  /** `pending`: the press began in a box that is typed in. It becomes a move only once the finger has really moved, so a tap still places the caret. */
  let drag: { kind: 'new' | 'move' | 'size'; index: number; startX: number; startY: number; orig: Box; pending?: boolean; before?: number } | null = null;
  const layer = h('div', { class: 'boxlayer' });
  const shaped = (b: Box): Box => (options.shape?.() === 'oval' ? { ...b, shape: 'oval' } : b);

  function place(el: HTMLElement, box: Box) {
    const b = normal(box);
    el.style.left = `${(b.x / W) * 100}%`;
    el.style.top = `${(b.y / H) * 100}%`;
    el.style.width = `${(b.w / W) * 100}%`;
    el.style.height = `${(b.h / H) * 100}%`;
    // At an edge of the picture, the X (top right) and the resize handle (bottom right) move inside the box, so they
    // are never cut off. Each is drawn 24 px with its white ring.
    const room = 28;
    el.classList.toggle('is-at-top', (b.y / H) * layer.offsetHeight < room);
    el.classList.toggle('is-at-right', ((W - b.x - b.w) / W) * layer.offsetWidth < room);
    el.classList.toggle('is-at-bottom', ((H - b.y - b.h) / H) * layer.offsetHeight < room);
  }

  const markSelected = () => {
    for (const child of layer.children) child.classList.toggle('is-selected', Number((child as HTMLElement).dataset.index) === selected);
  };

  function boxElement(box: Box, index: number): HTMLElement {
    const el = h(
      'div',
      {
        class: `boxlayer__box${box.shape === 'oval' ? ' is-oval' : ''}${index === selected ? ' is-selected' : ''}`,
        tabindex: '0',
        role: 'group',
        'aria-label': t('{noun} {n} of {count}. Arrow keys move it. Shift with an arrow key changes its size. Delete removes it.', { noun, n: index + 1, count: boxes.length }),
        dataset: { index: String(index) },
        onkeydown: (e: KeyboardEvent) => key(e, index),
        onfocus: () => {
          if (selected === index) return;
          selected = index;
          markSelected();
          options.onChange();
        },
      },
      // The resize handle: the four arrows say a drag makes the box bigger or smaller.
      h('span', { class: 'boxlayer__handle', 'aria-hidden': 'true' }, icon('expand', 14)),
      // Shown on the chosen box only. A tap on it removes that box, as Delete does; it never starts a drag.
      h('button', { class: 'boxlayer__remove', type: 'button', 'aria-label': t('Remove this box'), title: t('Remove this box'), onclick: () => remove(index) }, icon('x', 14)),
    );
    place(el, box);
    options.decorate?.(el, box, index);
    return el;
  }

  /** Draws the boxes again and tells the tool. */
  function changed(focusIndex = -1) {
    layer.replaceChildren(...boxes.map(boxElement));
    if (focusIndex >= 0) (layer.children[focusIndex] as HTMLElement | undefined)?.focus();
    options.onChange();
  }

  function remove(index: number) {
    if (index < 0 || index >= boxes.length) return;
    boxes.splice(index, 1);
    selected = Math.min(index, boxes.length - 1);
    changed(selected);
    if (!boxes.length) options.onEmpty?.();
  }

  function key(e: KeyboardEvent, index: number) {
    const b = boxes[index];
    const step = Math.max(W, H) / 100;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove(index);
      return;
    }
    if (!dx && !dy) return;
    e.preventDefault();
    if (e.shiftKey) {
      b.w = clamp(b.w + dx, step, W - b.x);
      b.h = clamp(b.h + dy, step, H - b.y);
    } else {
      b.x = clamp(b.x + dx, 0, W - b.w);
      b.y = clamp(b.y + dy, 0, H - b.h);
    }
    selected = index;
    changed(index);
  }

  const point = (e: PointerEvent) => {
    const rect = layer.getBoundingClientRect();
    return { x: clamp(((e.clientX - rect.left) / rect.width) * W, 0, W), y: clamp(((e.clientY - rect.top) / rect.height) * H, 0, H) };
  };

  layer.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    // The X takes its own tap: no drag, no new box.
    if (target.closest('.boxlayer__remove')) return;
    const hit = target.closest<HTMLElement>('.boxlayer__box');
    const at = point(e);
    if (hit && target.closest('textarea, input')) {
      const index = Number(hit.dataset.index);
      drag = { kind: 'move', index, startX: at.x, startY: at.y, orig: { ...boxes[index] }, pending: true };
      return;
    }
    if (hit) {
      const index = Number(hit.dataset.index);
      drag = { kind: target.classList.contains('boxlayer__handle') ? 'size' : 'move', index, startX: at.x, startY: at.y, orig: { ...boxes[index] } };
      selected = index;
    } else {
      const before = selected;
      boxes.push(shaped({ x: at.x, y: at.y, w: 0, h: 0 }));
      selected = boxes.length - 1;
      drag = { kind: 'new', index: selected, startX: at.x, startY: at.y, orig: { ...boxes[selected] }, before };
      layer.append(boxElement(boxes[selected], selected));
    }
    markSelected();
    try {
      layer.setPointerCapture(e.pointerId);
    } catch {
      // Without capture the drag still works while the pointer stays over the layer.
    }
    e.preventDefault();
  });

  layer.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const at = point(e);
    const b = boxes[drag.index];
    const dx = at.x - drag.startX;
    const dy = at.y - drag.startY;
    if (drag.pending) {
      if (Math.hypot(dx, dy) < (8 / layer.getBoundingClientRect().width) * W) return;
      drag.pending = false;
      selected = drag.index;
      (document.activeElement as HTMLElement | null)?.blur();
      try {
        layer.setPointerCapture(e.pointerId);
      } catch {
        // As above.
      }
    }
    if (drag.kind === 'new') {
      b.w = dx;
      b.h = dy;
    } else if (drag.kind === 'move') {
      b.x = clamp(drag.orig.x + dx, 0, W - b.w);
      b.y = clamp(drag.orig.y + dy, 0, H - b.h);
    } else {
      b.w = clamp(drag.orig.w + dx, W / 200, W - b.x);
      b.h = clamp(drag.orig.h + dy, H / 200, H - b.y);
    }
    const el = layer.children[drag.index] as HTMLElement | undefined;
    if (el) place(el, b);
  });

  const endDrag = (e: PointerEvent) => {
    if (!drag) return;
    const { kind, index, pending, orig, before } = drag;
    drag = null;
    // A tap in a box that is typed in: the caret goes where the finger was, and nothing is drawn again.
    if (pending) return;
    if (layer.hasPointerCapture(e.pointerId)) layer.releasePointerCapture(e.pointerId);
    // Cancelled (the browser took the finger, or a second finger came to zoom): a box being drawn goes, a box being
    // moved or sized goes back to where it was, and nothing counts as a tap.
    if (e.type === 'pointercancel') {
      // A box being drawn goes, and the box that was chosen before is chosen again (two fingers came to zoom).
      if (kind === 'new') {
        boxes.splice(index, 1);
        selected = before ?? -1;
      } else boxes[index] = orig;
      changed();
      return;
    }
    boxes[index] = normal(boxes[index]);
    // A tap or a tiny slip of the finger is not a box.
    const smallest = (8 / layer.getBoundingClientRect().width) * W;
    if (kind === 'new' && (boxes[index].w < smallest || boxes[index].h < smallest)) {
      const at = boxes[index];
      boxes.splice(index, 1);
      selected = -1;
      const tapped = options.onTap?.(at.x, at.y) ?? null;
      if (tapped) {
        boxes.push({ ...tapped, x: clamp(tapped.x, 0, Math.max(0, W - tapped.w)), y: clamp(tapped.y, 0, Math.max(0, H - tapped.h)) });
        selected = boxes.length - 1;
      }
    }
    changed();
  };
  layer.addEventListener('pointerup', endDrag);
  layer.addEventListener('pointercancel', endDrag);

  return {
    element: layer,
    get boxes() {
      return boxes;
    },
    get selected() {
      return selected;
    },
    reset(width, height, next = []) {
      W = Math.max(1e-6, width);
      H = Math.max(1e-6, height);
      boxes = next.map((b) => ({ ...b }));
      selected = -1;
      drag = null;
      layer.replaceChildren(...boxes.map(boxElement));
    },
    add() {
      // Each new box starts a little lower than the last, so two never sit exactly on each other.
      const shift = (boxes.length % 5) * 0.04;
      boxes.push(shaped({ x: Math.round(W * 0.3), y: Math.round(H * clamp(0.4 + shift, 0, 0.8)), w: Math.round(W * 0.4), h: Math.round(H * 0.2) }));
      selected = boxes.length - 1;
      changed(selected);
    },
    removeSelected() {
      remove(selected);
    },
    clear() {
      boxes = [];
      selected = -1;
      changed();
      options.onEmpty?.();
    },
    redraw() {
      const focused = [...layer.children].indexOf(document.activeElement as HTMLElement);
      layer.replaceChildren(...boxes.map(boxElement));
      if (focused >= 0) (layer.children[focused] as HTMLElement | undefined)?.focus();
    },
  };
}
