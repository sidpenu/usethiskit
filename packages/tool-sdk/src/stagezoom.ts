// SPDX-License-Identifier: AGPL-3.0-or-later
// Zooming into the picture or page of a studio on a phone (Image Studio, PDF Studio; docs/DESIGN.md). In Image Studio, mostly for Hide: two fingers pinch to zoom and move the
// picture, while one finger still draws and moves boxes and the crop frame. With no tool's panel open, one finger
// also moves a zoomed picture. Ctrl and the wheel, or a trackpad pinch, zoom on a computer. A small button over
// the picture shows how far it is zoomed and takes it back to the whole picture.
//
// The picture and its layers are moved and scaled together with a CSS transform. The layers work out where a finger
// is from their own on-screen rectangle, so boxes drawn on a zoomed picture land in the right place.

import { h } from './ui.ts';
import { t } from './i18n.ts';

export interface StageZoom {
  /** Shows how far the picture is zoomed; a tap takes it back to the whole picture. Placed by the caller. */
  button: HTMLButtonElement;
  /** The whole picture again (a new picture, a turn, a crop). */
  reset(): void;
  /** The picture's place or size changed: the zoom is kept inside the view. */
  refit(): void;
  readonly zoomed: boolean;
}

export function createStageZoom(options: {
  view: HTMLElement;
  stage: HTMLElement;
  /** The most the picture may be zoomed, for its size now: no more than its own dots can show sharply. */
  most: () => number;
  /** Ends what one finger started in a layer (a box being drawn, the crop frame being moved): a second finger came. */
  cancel: (pointerId: number) => void;
  /** True when one finger may move a zoomed picture: no layer on it wants that finger. */
  freeToMove: () => boolean;
  /** The zoom button's spoken name, in the tool's words: how far it is zoomed and that a tap shows all of it. */
  label: (percent: number) => string;
  /** False where the zoom is not offered (PDF Studio on a computer). Left out, it is always on. */
  enabled?: () => boolean;
}): StageZoom {
  const { view, stage } = options;
  const on = () => options.enabled?.() !== false;
  let z = 1;
  let tx = 0;
  let ty = 0;

  const button = h('button', { class: 'studio__over studio__zoomfit', type: 'button', hidden: true, onclick: () => reset() }) as HTMLButtonElement;

  /** Keeps the picture covering the view where it is larger than the view, and centred where it is smaller. */
  function clamp() {
    const vw = view.clientWidth;
    const vh = view.clientHeight;
    const w = stage.offsetWidth * z;
    const hh = stage.offsetHeight * z;
    const left = stage.offsetLeft;
    const top = stage.offsetTop;
    tx = w <= vw ? (vw - w) / 2 - left : Math.min(-left, Math.max(vw - w - left, tx));
    ty = hh <= vh ? (vh - hh) / 2 - top : Math.min(-top, Math.max(vh - hh - top, ty));
  }

  function apply() {
    if (z <= 1.001) {
      z = 1;
      tx = 0;
      ty = 0;
      stage.style.removeProperty('transform');
      stage.style.removeProperty('--zoom');
    } else {
      clamp();
      stage.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`;
      // What sits on the picture at a fixed size (a box's X) scales back by this.
      stage.style.setProperty('--zoom', String(z));
    }
    view.classList.toggle('is-zoomed', z > 1);
    const percent = Math.round(z * 100);
    button.hidden = z <= 1;
    button.textContent = t('{n}%', { n: percent });
    button.setAttribute('aria-label', options.label(percent));
  }

  /** Zooms to `next`, keeping the picture's point under (cx, cy) on the screen where it is. */
  function zoomAt(next: number, cx: number, cy: number) {
    const v = view.getBoundingClientRect();
    const baseX = v.left + stage.offsetLeft;
    const baseY = v.top + stage.offsetTop;
    const px = (cx - baseX - tx) / z;
    const py = (cy - baseY - ty) / z;
    z = Math.max(1, Math.min(Math.max(1, options.most()), next));
    tx = cx - baseX - px * z;
    ty = cy - baseY - py * z;
    apply();
  }

  function reset() {
    z = 1;
    apply();
  }

  // ---------- fingers: watched before the layers see them ----------
  const fingers = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; z: number; x: number; y: number } | null = null;
  /** Fingers that were part of a pinch: the layers never see them again, until they are lifted. */
  const taken = new Set<number>();
  let panning: number | null = null;
  /** True while the layers are told to drop a finger: that message is not a finger being lifted. */
  let cancelling = false;
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  view.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' || !on()) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) {
        // A second finger: what the first one started is undone, and the two now pinch and move.
        cancelling = true;
        for (const id of [...fingers.keys()]) {
          if (id !== e.pointerId && !taken.has(id)) options.cancel(id);
          taken.add(id);
        }
        cancelling = false;
        const s = spread();
        pinch = { distance: s.distance, z, x: s.x, y: s.y };
        panning = null;
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      if (fingers.size > 2) {
        taken.add(e.pointerId);
        e.stopPropagation();
        return;
      }
      // One finger on a zoomed picture that no layer wants: it moves the picture.
      if (z > 1 && options.freeToMove()) {
        panning = e.pointerId;
        taken.add(e.pointerId);
        try {
          view.setPointerCapture(e.pointerId);
        } catch {
          // Without capture the move still works while the finger stays over the picture.
        }
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
  view.addEventListener(
    'pointermove',
    (e) => {
      const before = fingers.get(e.pointerId);
      if (!before) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && fingers.size >= 2) {
        const s = spread();
        // Moving both fingers moves the picture; spreading them zooms around the point between them.
        tx += s.x - pinch.x;
        ty += s.y - pinch.y;
        pinch.x = s.x;
        pinch.y = s.y;
        zoomAt((pinch.z * s.distance) / Math.max(1, pinch.distance), s.x, s.y);
      } else if (panning === e.pointerId) {
        tx += e.clientX - before.x;
        ty += e.clientY - before.y;
        apply();
      }
      if (taken.has(e.pointerId)) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
  const lift = (e: PointerEvent) => {
    if (cancelling || !fingers.has(e.pointerId)) return;
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = null;
    if (panning === e.pointerId) panning = null;
    if (taken.delete(e.pointerId)) e.stopPropagation();
  };
  view.addEventListener('pointerup', lift, true);
  view.addEventListener('pointercancel', lift, true);

  // Ctrl and the wheel, and a trackpad pinch (which browsers send as Ctrl and the wheel). A plain wheel scrolls.
  view.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey || !on()) return;
      e.preventDefault();
      zoomAt(z * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    },
    { passive: false },
  );
  // Safari on a Mac sends a trackpad pinch as its own gesture events.
  let gestureZ = 1;
  view.addEventListener('gesturestart', (e) => {
    if (!on()) return;
    e.preventDefault();
    gestureZ = z;
  });
  view.addEventListener('gesturechange', (e) => {
    if (!on()) return;
    e.preventDefault();
    const v = view.getBoundingClientRect();
    zoomAt(gestureZ * ((e as Event & { scale?: number }).scale ?? 1), v.left + v.width / 2, v.top + v.height / 2);
  });

  return {
    button,
    reset,
    refit: () => apply(),
    get zoomed() {
      return z > 1;
    },
  };
}
