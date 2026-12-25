// SPDX-License-Identifier: AGPL-3.0-or-later
// Looking closely at a page of the preview: a zoom slider with minus, plus and "Fit", and the page moved by hand.
//
// - At "Fit" the whole page shows. Zoomed in, it can be dragged with a mouse or one finger, pinched on a phone,
//   zoomed with Ctrl and the wheel or a trackpad pinch, and moved with the arrow keys.
// - The page is drawn twice: once whole, small, for the overview, and once more only for the part on screen, at
//   the zoomed size, so letters and photo grain are sharp. That part is never larger than about two screens
//   (PART_LIMIT in the PDF engine), so a phone's memory is not strained, whatever the zoom.
// - Where the page is, and how far it is zoomed, is kept when another version or another page is shown, so the
//   same spot can be compared between Compressed and Original.
// Plain DOM and pointer events, as in every tool screen (docs/ARCHITECTURE.md#no-framework).

import { h, iconButton } from '@usethiskit/tool-sdk/ui';
import { t } from '@usethiskit/tool-sdk/i18n';

/** A sharp part, as drawn by the engine: where it sits in the page drawn `fullWidth` dots wide. */
export interface SharpPart {
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageZoom {
  /** The zoom bar, then the page. */
  element: HTMLElement;
  /** Shows a page, drawn whole. The zoom and the place on the page stay as they are. */
  show(url: string, width: number, height: number): void;
  /** Back to the top of the page, at the same zoom: for a page turned to. */
  toTop(): void;
  /** The whole page again. */
  fit(): void;
  /** The sharp part no longer fits what is shown (another version): it is drawn again. */
  redraw(): void;
}

const MIN = 1;
const MAX = 8;
/** Where plus and minus go: steps the slider has too, so the two always agree. */
const LEVELS = [1, 1.5, 2, 3, 4, 6, 8];
const up = (z: number) => LEVELS.find((l) => l > z + 0.01) ?? MAX;
const down = (z: number) => [...LEVELS].reverse().find((l) => l < z - 0.01) ?? MIN;
/** How tall the preview may be, in CSS pixels, before the page is shown smaller to fit. */
const MAX_HEIGHT = 512;

export function createPageZoom(options: {
  /** The page as drawn whole. Its alt text is set by the caller. */
  image: HTMLImageElement;
  /** Draws one rectangle of the page shown, as it looks when the whole page is `fullWidth` dots wide. */
  part: (fullWidth: number, x: number, y: number, w: number, h: number) => Promise<SharpPart | null>;
}): PageZoom {
  const { image } = options;
  let pageW = 0;
  let pageH = 0;
  /** The page fitted into the preview, in CSS pixels. */
  let fitW = 0;
  let fitH = 0;
  let zoom = 1;
  /** The point of the page in the middle of the preview, as fractions of its width and height. */
  let cx = 0.5;
  let cy = 0.5;
  let ox = 0;
  let oy = 0;
  let turn = 0;
  let timer = 0;

  const sharp = h('img', { class: 'zoomview__sharp', alt: '', 'aria-hidden': 'true', decoding: 'async', hidden: true });
  const sheet = h('div', { class: 'zoomview__sheet' }, image, sharp);
  const hint = h('p', { class: 'visually-hidden', id: 'small-zoom-hint', text: t('When zoomed in, drag the page or press the arrow keys to move around. Plus and minus zoom.') });
  const view = h('div', { class: 'zoomview', tabindex: '0', role: 'group', 'aria-label': t('Page preview'), 'aria-describedby': 'small-zoom-hint' }, sheet, hint);
  const slider = h('input', { type: 'range', id: 'small-zoom', class: 'zoombar__slider', min: String(MIN * 100), max: String(MAX * 100), step: '25', value: '100' });
  const amount = h('span', { class: 'zoombar__amount', 'aria-hidden': 'true', text: '100%' });
  const out = iconButton('zoom-out', t('Zoom out'), () => zoomAt(down(zoom)));
  const into = iconButton('zoom-in', t('Zoom in'), () => zoomAt(up(zoom)));
  const fitButton = h('button', { class: 'btn btn-quiet btn-sm zoombar__fit', type: 'button', onclick: () => fit() }, t('Fit'));
  const bar = h('div', { class: 'zoombar' }, h('label', { class: 'zoombar__label', for: 'small-zoom', text: t('Zoom') }), out, slider, into, amount, fitButton);
  const element = h('div', { class: 'zoombox' }, bar, view);

  slider.addEventListener('input', () => zoomAt(Number(slider.value) / 100));

  /** The preview's own size, in CSS pixels. */
  const room = () => ({ w: view.clientWidth, h: fitH });

  function measure() {
    const width = view.clientWidth;
    if (!width || !pageW) return false;
    const scale = Math.min(width / pageW, MAX_HEIGHT / pageH);
    fitW = pageW * scale;
    fitH = pageH * scale;
    view.style.height = `${Math.round(fitH)}px`;
    return true;
  }

  /** Places the page from `cx`, `cy` and `zoom`, keeping it from leaving gaps at the edges. */
  function place() {
    if (!measure()) return;
    const { w, h: hh } = room();
    const sw = fitW * zoom;
    const sh = fitH * zoom;
    ox = sw <= w ? (w - sw) / 2 : Math.min(0, Math.max(w - sw, w / 2 - cx * sw));
    oy = sh <= hh ? (hh - sh) / 2 : Math.min(0, Math.max(hh - sh, hh / 2 - cy * sh));
    cx = (w / 2 - ox) / sw;
    cy = (hh / 2 - oy) / sh;
    sheet.style.width = `${sw}px`;
    sheet.style.height = `${sh}px`;
    sheet.style.transform = `translate(${ox}px, ${oy}px)`;
    const zoomed = zoom > MIN + 0.001;
    view.classList.toggle('is-zoomed', zoomed);
    const percent = Math.round(zoom * 100);
    slider.value = String(percent);
    slider.setAttribute('aria-valuetext', t('{n}%', { n: percent }));
    amount.textContent = t('{n}%', { n: percent });
    out.disabled = zoom <= MIN + 0.001;
    into.disabled = zoom >= MAX - 0.001;
    fitButton.disabled = !zoomed;
  }

  /** Zooms to `z`, keeping the point at (px, py) of the preview where it is. The middle when not given. */
  function zoomAt(z: number, px?: number, py?: number) {
    if (!measure()) return;
    const { w, h: hh } = room();
    const x = px ?? w / 2;
    const y = py ?? hh / 2;
    const fx = (x - ox) / (fitW * zoom);
    const fy = (y - oy) / (fitH * zoom);
    zoom = Math.max(MIN, Math.min(MAX, z));
    const sw = fitW * zoom;
    const sh = fitH * zoom;
    // The page point under (x, y) stays under it: the middle follows from that.
    cx = (w / 2 - (x - fx * sw)) / sw;
    cy = (hh / 2 - (y - fy * sh)) / sh;
    place();
    later();
  }

  function moveBy(dx: number, dy: number) {
    const sw = fitW * zoom;
    const sh = fitH * zoom;
    if (!sw) return;
    cx -= dx / sw;
    cy -= dy / sh;
    place();
    later();
  }

  /** Once the page has stood still for a moment, the part on screen is drawn sharp at this size. */
  function later() {
    clearTimeout(timer);
    timer = setTimeout(() => void drawSharp(), 160) as unknown as number;
  }

  async function drawSharp() {
    const mine = ++turn;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const { w, h: hh } = room();
    const sw = fitW * zoom;
    const fullWidth = Math.round(sw * dpr);
    // The whole page, as drawn, is already sharp enough: nothing more to draw.
    if (!pageW || fullWidth <= image.naturalWidth * 1.05) {
      clearSharp();
      return;
    }
    // What is on screen, and a margin around it, so that a small move does not show the soft page at once.
    const margin = 0.25;
    const vx = Math.max(0, -ox - w * margin);
    const vy = Math.max(0, -oy - hh * margin);
    const vw = Math.min(sw, w * (1 + 2 * margin));
    const vh = Math.min(fitH * zoom, hh * (1 + 2 * margin));
    const got = await options.part(fullWidth, vx * dpr, vy * dpr, vw * dpr, vh * dpr).catch(() => null);
    if (!got) return;
    if (mine !== turn || Math.round(fitW * zoom * dpr) !== fullWidth) {
      URL.revokeObjectURL(got.url);
      return;
    }
    const fullHeight = (fullWidth * pageH) / pageW;
    const old = sharp.src;
    sharp.src = got.url;
    sharp.style.left = `${(got.x / fullWidth) * 100}%`;
    sharp.style.top = `${(got.y / fullHeight) * 100}%`;
    sharp.style.width = `${(got.width / fullWidth) * 100}%`;
    sharp.style.height = `${(got.height / fullHeight) * 100}%`;
    sharp.hidden = false;
    if (old.startsWith('blob:')) URL.revokeObjectURL(old);
  }

  function clearSharp() {
    turn++;
    if (sharp.src.startsWith('blob:')) URL.revokeObjectURL(sharp.src);
    sharp.removeAttribute('src');
    sharp.hidden = true;
  }

  // ---------- by hand: one pointer moves the page, two pinch ----------
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; zoom: number } | null = null;
  const local = (e: { clientX: number; clientY: number }) => {
    const r = view.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  view.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.set(e.pointerId, local(e));
    // At "Fit" one finger scrolls the page of the site as usual. Two fingers pinch.
    if (zoom <= MIN + 0.001 && pointers.size < 2) return;
    try {
      view.setPointerCapture(e.pointerId);
    } catch {
      // Without capture the move still works while the pointer stays over the preview.
    }
    view.classList.add('is-dragging');
    if (pointers.size === 2) pinch = { distance: spread().distance, zoom };
    e.preventDefault();
  });
  view.addEventListener('pointermove', (e) => {
    const before = pointers.get(e.pointerId);
    if (!before) return;
    const now = local(e);
    if (pointers.size === 2 && pinch) {
      pointers.set(e.pointerId, now);
      const s = spread();
      zoomAt((pinch.zoom * s.distance) / Math.max(1, pinch.distance), s.x, s.y);
      return;
    }
    pointers.set(e.pointerId, now);
    if (pointers.size === 1 && view.classList.contains('is-dragging')) moveBy(now.x - before.x, now.y - before.y);
  });
  const end = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) view.classList.remove('is-dragging');
  };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);

  // Ctrl and the wheel, and a trackpad pinch (which browsers send as Ctrl and the wheel). A plain wheel scrolls the site.
  view.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const p = local(e);
      zoomAt(zoom * Math.exp(-e.deltaY * 0.01), p.x, p.y);
    },
    { passive: false },
  );
  // Safari on a Mac sends a trackpad pinch as its own gesture events.
  let gestureZoom = 1;
  view.addEventListener('gesturestart', (e) => {
    e.preventDefault();
    gestureZoom = zoom;
  });
  view.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    zoomAt(gestureZoom * ((e as Event & { scale?: number }).scale ?? 1));
  });

  view.addEventListener('keydown', (e) => {
    const step = Math.max(40, view.clientWidth * 0.15);
    const zoomed = zoom > MIN + 0.001;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key] && zoomed) moveBy(...moves[e.key]);
    else if (e.key === '+' || e.key === '=') zoomAt(up(zoom));
    else if (e.key === '-' || e.key === '_') zoomAt(down(zoom));
    else if (e.key === '0') fit();
    else return;
    e.preventDefault();
  });

  // The frame changes size (a phone turned, full screen): the page is fitted again, at the same place.
  new ResizeObserver(() => {
    place();
    later();
  }).observe(view);

  function fit() {
    zoom = MIN;
    cx = 0.5;
    cy = 0.5;
    place();
    later();
  }

  return {
    element,
    show(url, width, height) {
      // A sharp part of the other version must never stay over this one.
      if (image.src !== url) clearSharp();
      pageW = width;
      pageH = height;
      image.src = url;
      place();
      later();
    },
    toTop() {
      cy = 0;
      place();
      later();
    },
    fit,
    redraw() {
      clearSharp();
      later();
    },
  };
}
