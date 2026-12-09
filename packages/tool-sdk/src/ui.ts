// SPDX-License-Identifier: AGPL-3.0-or-later
// Small building blocks for tool screens. Plain DOM, no framework, so that no
// third-party code runs in the frame's page (docs/SECURITY-MODEL.md, docs/ARCHITECTURE.md#no-framework).
// Class names come from packages/ui/src/components.css.

import { acceptAttribute, matchesKind, type FileKind } from './manifest.ts';
import { ICONS, type FrameIcon } from './frame-icons.ts';
import { formatSize, plural as pluralIn, t } from './i18n.ts';
import { keepsCopy, onEngineState } from './engine-status.ts';
import { READY_WORDS } from './ready-words.ts';

export { READY_WORDS };

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Creates an element. `class`, `text`, `on…` handlers, `dataset` and plain attributes are supported. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key === 'text') el.textContent = String(value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    else if (key in el && typeof value !== 'string') (el as unknown as Props)[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) if (child) el.append(child);
  return el;
}

/** An inline SVG icon. Decorative unless a label is given. */
export function icon(name: FrameIcon, size = 20, label?: string): SVGElement {
  const holder = document.createElement('template');
  holder.innerHTML = ICONS[name];
  const svg = holder.content.firstElementChild as SVGElement;
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('class', 'icon');
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
  }
  return svg;
}

export function button(label: string, options: { kind?: 'primary' | 'secondary' | 'quiet'; size?: 'lg' | 'sm'; icon?: FrameIcon; onClick?: (e: MouseEvent) => void; block?: boolean; ariaLabel?: string } = {}): HTMLButtonElement {
  const cls = ['btn', `btn-${options.kind ?? 'secondary'}`, options.size ? `btn-${options.size}` : '', options.block ? 'btn-block' : ''].filter(Boolean).join(' ');
  return h('button', { class: cls, type: 'button', onclick: options.onClick, 'aria-label': options.ariaLabel }, options.icon ? icon(options.icon, options.size === 'sm' ? 16 : 18) : null, h('span', { text: label }));
}

export function iconButton(name: FrameIcon, label: string, onClick: (e: MouseEvent) => void, size = 18): HTMLButtonElement {
  return h('button', { class: 'iconbtn', type: 'button', 'aria-label': label, title: label, onclick: onClick }, icon(name, size));
}

/** A file size, written the way the frame's language writes it (docs/ARCHITECTURE.md#languages). */
export const formatBytes = (bytes: number): string => formatSize(bytes);

/** "3 pages", in the frame's language. `one` is the English singular, and the key of the translation. */
export const plural = (n: number, one: string, many?: string): string => pluralIn(n, one, many);

/** Removes characters that are not allowed in file names and trims the result. */
export function cleanFileName(name: string, fallback: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return cleaned || fallback;
}

export function replaceExtension(name: string, ext: string): string {
  const base = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
  return `${base || 'file'}.${ext}`;
}

export interface DropZoneOptions {
  title: string;
  touchTitle: string;
  hint: string;
  buttonLabel: string;
  icon: FrameIcon;
  accepts: FileKind[];
  multiple: boolean;
  touch: boolean;
  onFiles: (files: File[], rejected: File[]) => void;
}

/** Wires a hidden file input and drag and drop to one callback. Returns the input, for "add more" buttons. */
export function fileInput(accepts: FileKind[], multiple: boolean, onFiles: (files: File[], rejected: File[]) => void): HTMLInputElement {
  // Hidden from screen readers and from the Tab key: a visible button opens it, and that button has the name.
  const input = h('input', { class: 'visually-hidden', type: 'file', accept: acceptAttribute(accepts), multiple, tabindex: '-1', 'aria-hidden': 'true' });
  input.addEventListener('change', () => {
    const all = Array.from(input.files ?? []);
    input.value = '';
    if (all.length) onFiles(all.filter((f) => matchesKind(f, accepts)), all.filter((f) => !matchesKind(f, accepts)));
  });
  return input;
}

export function acceptDrops(target: HTMLElement, accepts: FileKind[], onFiles: (files: File[], rejected: File[]) => void): void {
  let depth = 0;
  const over = (on: boolean) => target.classList.toggle('is-over', on);
  target.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; over(true); });
  target.addEventListener('dragover', (e) => { e.preventDefault(); });
  target.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) over(false); });
  target.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    over(false);
    const all = Array.from(e.dataTransfer?.files ?? []);
    if (all.length) onFiles(all.filter((f) => matchesKind(f, accepts)), all.filter((f) => !matchesKind(f, accepts)));
  });
}

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag: string, attrs: Record<string, string>) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};
/** How long "ready" stays on screen before the ring gets out of the way. */
export const READY_HOLD = 1800;

/**
 * A ring that fills with the real percent of a first download, then turns into a green tick.
 * One element, no spinner that never ends. Decorative for screen readers: the words beside it say it.
 */
export function readyRing(): { element: HTMLElement; set(fraction: number): void; ready(): void } {
  // The ring fills clockwise from the top.
  const fill = svg('circle', { class: 'readyring__fill', cx: '24', cy: '24', r: '21', pathLength: '100', transform: 'rotate(-90 24 24)' });
  const tick = svg('path', { class: 'readyring__tick', d: 'M15.5 24.5l5.5 5.5 11.5-12', pathLength: '100' });
  const drawing = svg('svg', { viewBox: '0 0 48 48', 'aria-hidden': 'true', focusable: 'false' });
  drawing.append(svg('circle', { class: 'readyring__track', cx: '24', cy: '24', r: '21' }), fill, tick);
  const percent = h('span', { class: 'readyring__pct', 'aria-hidden': 'true', text: '0%' });
  const element = h('span', { class: 'readyring', dataset: { state: 'loading' } });
  element.append(drawing, percent);
  return {
    element,
    set(fraction) {
      const pct = Math.max(0, Math.min(100, Math.floor(fraction * 100)));
      // CSSOM, not a style attribute: the frame's policy blocks style attributes (docs/SECURITY-MODEL.md).
      fill.style.strokeDashoffset = String(100 - pct);
      percent.textContent = `${pct}%`;
    },
    ready() {
      fill.style.strokeDashoffset = '0';
      element.dataset.state = 'ready';
    },
  };
}

/**
 * The words beside the ring: what is happening, how much has arrived, and whether it is only this once.
 * Returns the parts so the drop zone and the face finder can place them.
 */
export function readyWords(what: string): { lead: HTMLElement; detail: HTMLElement; live: HTMLElement; set(loaded: number, total: number): void; ready(text: string): void } {
  const lead = h('span', { class: 'ready__lead' });
  const detail = h('span', { class: 'ready__detail', text: keepsCopy() ? READY_WORDS.once : READY_WORDS.notKept });
  // Said to screen readers once at the start and once at the end, never at every percent.
  const live = h('span', { class: 'visually-hidden', role: 'status' });
  let announced = false;
  return {
    lead,
    detail,
    live,
    set(loaded, total) {
      lead.textContent = `${what}… ${READY_WORDS.size(loaded, total)}`;
      if (!announced) {
        announced = true;
        live.textContent = READY_WORDS.announceStart(what, total, keepsCopy());
      }
    },
    ready(text) {
      lead.textContent = text;
      live.textContent = text;
    },
  };
}

/** The large empty-state area where a tool starts. */
export function dropZone(options: DropZoneOptions): HTMLElement {
  const input = fileInput(options.accepts, options.multiple, options.onFiles);
  const choose = h('button', { class: 'btn btn-primary btn-lg', type: 'button', onclick: () => input.click() }, icon('plus', 18), h('span', { text: options.buttonLabel }));
  const tile = h('span', { class: 'tile tile-xl' }, icon(options.icon, 38));
  const hint = h('p', { class: 'drop__hint', text: options.hint });
  const zone = h(
    'div',
    { class: 'drop' },
    tile,
    h('p', { class: 'drop__title', text: options.touch ? options.touchTitle : options.title }),
    hint,
    choose,
    input,
    // The promise, as four small tags right under the button, where people decide. The first is the owner's headline
    // claim (AGENTS.md, "Claims match the tests"); the three after it are what the tests show.
    h(
      'ul',
      { class: 'promisechips', 'aria-label': t('Our promise') },
      h('li', { class: 'chip chip-ok' }, icon('lock', 12), h('span', { text: t('100% secure and private') })),
      h('li', { class: 'chip', text: t('Never uploaded') }),
      h('li', { class: 'chip', text: t('No account') }),
      h('li', { class: 'chip', text: t('Free forever') }),
    ),
  );
  acceptDrops(zone, options.accepts, options.onFiles);
  showEngineReadiness(zone, tile, hint, options.hint);
  return zone;
}

/**
 * While the tool's engine is downloading for the first time, the drop zone's picture becomes a ring that
 * fills, and its hint says what is happening. Then a tick and "Tool ready" for a moment, and the zone is
 * as it was. A tool with no engine, or whose engine is already on this device, never shows any of it.
 * The button keeps working throughout: the tool waits for its engine on its own.
 */
function showEngineReadiness(zone: HTMLElement, tile: HTMLElement, hint: HTMLElement, hintText: string): void {
  let ring: ReturnType<typeof readyRing> | null = null;
  let words: ReturnType<typeof readyWords> | null = null;
  const restore = () => {
    zone.classList.remove('is-getting-ready');
    ring?.element.replaceWith(tile);
    hint.replaceChildren(hintText);
    words?.live.remove();
    ring = null;
    words = null;
  };
  const stop = onEngineState((state) => {
    if (state.phase === 'loading') {
      if (!ring || !words) {
        ring = readyRing();
        words = readyWords(READY_WORDS.gettingTool);
        tile.replaceWith(ring.element);
        hint.replaceChildren(words.lead, words.detail);
        zone.append(words.live);
        zone.classList.add('is-getting-ready');
      }
      ring.set(state.loaded / state.total);
      words.set(state.loaded, state.total);
    } else if (state.phase === 'ready' && ring && words) {
      ring.ready();
      words.ready(READY_WORDS.toolReady);
      words.detail.remove();
      queueMicrotask(() => stop());
      setTimeout(restore, READY_HOLD);
    } else if (state.phase === 'failed') {
      // The tool says what went wrong when it is used. The zone simply goes back to how it was.
      restore();
      queueMicrotask(() => stop());
    }
  });
}

/** A status line that screen readers announce. `kind` picks the colour. */
export function notice(kind: 'info' | 'warn' | 'error', text: string): HTMLElement {
  return h('p', { class: `notice notice-${kind}`, role: kind === 'error' ? 'alert' : 'status' }, icon(kind === 'info' ? 'info' : 'warning', 18), h('span', { text }));
}

export function progressBar(): { element: HTMLElement; set(fraction: number, note?: string): void } {
  const bar = h('div', { class: 'progress__bar' });
  const label = h('p', { class: 'progress__note', text: t('Working…') });
  const element = h('div', { class: 'progress', role: 'status', 'aria-live': 'polite' }, h('div', { class: 'progress__track' }, bar), label);
  return {
    element,
    set(fraction, note) {
      bar.style.width = `${Math.round(Math.max(0.03, Math.min(1, fraction)) * 100)}%`;
      if (note) label.textContent = note;
    },
  };
}

/**
 * The turning ring, while something is being worked out: the same ring as the page's waiting box
 * (`toolwait` in packages/ui/src/site.css), drawn with the frame's own styles (frame.css, `.spin`).
 * Decorative: whoever shows it also says something short to screen readers. Still when the person
 * asks for less motion.
 */
export const spinner = (size: 'sm' | 'md' = 'md'): HTMLElement => h('span', { class: `spin spin-${size}`, 'aria-hidden': 'true' });

/** How much smaller, in whole percent. 0 when not smaller. */
const smallerBy = (before: number, after: number) => (before > 0 && after < before ? Math.round((1 - after / before) * 100) : 0);

export interface SizeLine {
  element: HTMLElement;
  /** The ring in the place of the number. The last numbers stay until the new ones are known, greyed. */
  waiting(): void;
  /**
   * The new size, large. With `before`: "52% smaller" in green when it is smaller, and the old size small
   * and grey, crossed out. `extra` is a short addition such as new dimensions. `estimate` shows it paler,
   * with "About".
   */
  set(after: number, options?: { before?: number; extra?: string; estimate?: boolean; working?: boolean }): void;
  clear(): void;
}

/**
 * A result that shows the size, not a sentence (docs/DESIGN.md): the new size is
 * the large, bold thing, the saving is beside it in green, the old size is small and grey. While it is
 * being worked out, a turning ring sits where the number will appear. Screen readers hear one short line.
 */
export function sizeLine(kind: 'hero' | 'row' = 'hero'): SizeLine {
  const ring = spinner(kind === 'hero' ? 'md' : 'sm');
  const now = h('strong', { class: 'sizeline__new' });
  const saved = h('span', { class: 'sizeline__saved', hidden: true });
  const old = h('s', { class: 'sizeline__old', hidden: true });
  const extra = h('span', { class: 'sizeline__extra', hidden: true });
  // Said to screen readers. The drawn line is hidden from them, so nothing is read twice.
  const spoken = h('span', { class: 'visually-hidden', role: 'status' });
  const drawn = h('span', { class: 'sizeline__drawn', 'aria-hidden': 'true' }, ring, now, saved, old, extra);
  const element = h('div', { class: `sizeline sizeline-${kind}`, dataset: { state: 'empty' } }, drawn, spoken);
  return {
    element,
    waiting() {
      element.dataset.state = now.textContent ? 'updating' : 'waiting';
      element.setAttribute('aria-busy', 'true');
      if (spoken.textContent !== t('Working…')) spoken.textContent = t('Working…');
    },
    set(after, options = {}) {
      const { before, estimate } = options;
      const percent = before ? smallerBy(before, after) : 0;
      element.dataset.state = options.working ? 'updating' : 'done';
      element.toggleAttribute('aria-busy', !!options.working);
      element.classList.toggle('is-estimate', !!estimate);
      now.textContent = estimate ? t('About {size}', { size: formatBytes(after) }) : formatBytes(after);
      saved.hidden = !percent;
      saved.textContent = percent ? t('{n}% smaller', { n: percent }) : '';
      old.hidden = !before || before === after;
      old.textContent = before ? formatBytes(before) : '';
      extra.hidden = !options.extra;
      extra.textContent = options.extra ?? '';
      if (options.working || estimate) return;
      // One short line, only for a real size.
      spoken.textContent = [formatBytes(after), percent ? t('{n}% smaller', { n: percent }) : '', before && before !== after ? t('was {size}', { size: formatBytes(before) }) : '', options.extra ?? ''].filter(Boolean).join(', ');
    },
    clear() {
      element.dataset.state = 'empty';
      element.removeAttribute('aria-busy');
      now.textContent = '';
      saved.hidden = old.hidden = extra.hidden = true;
      spoken.textContent = '';
    },
  };
}

/**
 * A button that has started something: it shows the turning ring in place of its icon and cannot be
 * pressed again. Its words stay, so the person sees what is happening without a new sentence.
 */
export function working(target: HTMLButtonElement, on: boolean): void {
  target.disabled = on;
  target.toggleAttribute('aria-busy', on);
  target.classList.toggle('is-working', on);
  const existing = target.querySelector(':scope > .spin');
  if (on && !existing) target.prepend(spinner('sm'));
  if (!on) existing?.remove();
}

export interface ResultOptions {
  title: string;
  meta: string;
  /** The size of the file made, shown large (docs/DESIGN.md). `before` adds the saving and the old size. */
  size?: { after: number; before?: number };
  canShare: boolean;
  onDownload: () => void;
  onShare: () => void;
  againLabel: string;
  onAgain: () => void;
}

/** The "your file is ready" card, with the reassurance line under it. */
export function resultCard(options: ResultOptions): { element: HTMLElement; downloadButton: HTMLButtonElement } {
  const downloadButton = button(t('Download'), { kind: 'primary', size: 'lg', icon: 'download', onClick: options.onDownload });
  let size: HTMLElement | null = null;
  if (options.size) {
    const line = sizeLine('hero');
    line.set(options.size.after, { before: options.size.before });
    size = line.element;
    // The card is announced as a whole. Its size line is read as part of it, not on its own.
    size.querySelector('[role="status"]')?.removeAttribute('role');
  }
  const element = h(
    'div',
    { class: 'result', role: 'status' },
    h('span', { class: 'tile tile-lg' }, icon('check', 30)),
    h('p', { class: 'result__title', text: options.title }),
    size,
    h('p', { class: 'result__meta', text: options.meta }),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Made on your device. Nothing was uploaded.')),
    h(
      'div',
      { class: 'result__actions' },
      downloadButton,
      options.canShare ? button(t('Share'), { kind: 'secondary', size: 'lg', icon: 'share', onClick: options.onShare }) : null,
      button(options.againLabel, { kind: 'quiet', size: 'lg', onClick: options.onAgain }),
    ),
  );
  return { element, downloadButton };
}

/** Turns an error into a sentence for the person using the tool. */
export function messageOf(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message);
  return t('Something went wrong. Please try again.');
}
