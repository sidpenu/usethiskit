// SPDX-License-Identifier: AGPL-3.0-or-later
// The pieces of a studio's phone editor (Image Studio, PDF Studio; docs/DESIGN.md) that the open tool fills: the second
// bar of options, icon over one word, scrolling sideways; and the menu behind the three dots. Plain DOM. Their look is
// in phonebars.css; the editor around them sets the dark colours.
//
// The bars are toolbars with roving focus: Tab reaches one button, the arrow keys, Home and End move between them.

import { h, icon } from './ui.ts';
import type { FrameIcon } from './frame-icons.ts';

/** One button in the option bar. */
export interface Entry {
  id: string;
  /** One word, under the icon. */
  label: string;
  /** The full name for screen readers when the word alone is not enough. It contains the word. */
  aria?: string;
  icon?: FrameIcon;
  /** Short text drawn in place of an icon (a size such as 1920×1080). */
  glyph?: string;
  /** A shape drawn in place of an icon: width divided by height (a crop shape such as 4:3). */
  shape?: number;
  /** A small picture in place of an icon (a look applied to the picture). */
  picture?: HTMLElement;
  /** On, as a choice: set for entries that are one of several. Left out for plain actions. */
  pressed?: boolean;
  /** The one thing to tap now: drawn bright (Download, when Save could not save inside the press). */
  primary?: boolean;
  /** A change in the picture comes from this entry. */
  dot?: boolean;
  disabled?: boolean;
  run: () => void;
}

/** Keeps one button of a toolbar in the Tab order, and moves between them with the arrow keys. */
export function rovingFocus(bar: HTMLElement, selector: string): void {
  bar.addEventListener('keydown', (e) => {
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>(selector)].filter((b) => b.offsetParent && !b.disabled);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: buttons.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = buttons[Math.max(0, Math.min(buttons.length - 1, to))];
    for (const b of buttons) b.tabIndex = b === next ? 0 : -1;
    next.focus();
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}

/** The second bar: the open tool's options. After a tap, `after` runs, so the bar shows what the tap turned on. */
export function createOptionBar(label: string, after: () => void = () => {}) {
  const element = h('div', { class: 'studio__opts', role: 'toolbar', 'aria-label': label, hidden: true });
  rovingFocus(element, '.studio__opt');
  let shown = '';
  return {
    element,
    /** Shows these entries. The same list again only updates what is on and off, so focus stays where it was. */
    set(entries: Entry[], name: string) {
      element.setAttribute('aria-label', name);
      const key = entries.map((e) => e.id).join('|');
      const focused = (document.activeElement as HTMLElement | null)?.dataset?.opt;
      if (key !== shown) {
        shown = key;
        element.replaceChildren(...entries.map((entry) => draw(entry, after)));
        element.scrollLeft = 0;
      }
      entries.forEach((entry, n) => update(element.children[n] as HTMLButtonElement, entry));
      // One button in the Tab order: the one that is on, or the first.
      const buttons = [...element.children] as HTMLButtonElement[];
      const current = buttons.find((b) => b.dataset.opt === focused) ?? buttons.find((b) => b.getAttribute('aria-pressed') === 'true') ?? buttons[0];
      for (const b of buttons) b.tabIndex = b === current ? 0 : -1;
    },
    clear() {
      shown = '';
      element.replaceChildren();
    },
  };
}

/** A small rectangle of a given shape, as wide as it may be or as tall. */
function shape(ratio: number): HTMLElement {
  const box = h('span', { class: 'studio__shape' });
  box.style.aspectRatio = String(ratio);
  if (ratio < 1.1) box.style.width = `${Math.max(0.6, ratio) * 1.375}rem`;
  return box;
}

function draw(entry: Entry, after: () => void): HTMLButtonElement {
  const art = entry.picture ?? (entry.shape ? shape(entry.shape) : entry.glyph ? h('span', { class: 'studio__glyph', text: entry.glyph }) : icon(entry.icon ?? 'dots', 22));
  const button = h(
    'button',
    { class: 'studio__opt', type: 'button', dataset: { opt: entry.id } },
    h('span', { class: 'studio__opticon', 'aria-hidden': 'true' }, art),
    // A space between the picture and the word, so a size drawn as the picture (1080×1080) reads apart from the word.
    ' ',
    h('span', { class: 'studio__optlabel', text: entry.label }),
    h('span', { class: 'studio__dot', 'aria-hidden': 'true' }),
  ) as HTMLButtonElement;
  button.addEventListener('click', () => {
    current.get(button)?.run();
    after();
  });
  return button;
}

/** The entry each button stands for now: the list is redrawn only when its shape changes. */
const current = new WeakMap<HTMLButtonElement, Entry>();

function update(button: HTMLButtonElement, entry: Entry) {
  current.set(button, entry);
  // The spoken name starts with the word on the button, so a person who says what they see (voice control) reaches it.
  if (entry.aria) button.setAttribute('aria-label', entry.aria.toLocaleLowerCase().includes(entry.label.toLocaleLowerCase()) ? entry.aria : `${entry.label}: ${entry.aria}`);
  else button.removeAttribute('aria-label');
  if (entry.pressed === undefined) button.removeAttribute('aria-pressed');
  else button.setAttribute('aria-pressed', String(entry.pressed));
  button.disabled = !!entry.disabled;
  button.classList.toggle('has-change', !!entry.dot);
  button.classList.toggle('is-primary', !!entry.primary);
  const label = button.querySelector('.studio__optlabel')!;
  if (label.textContent !== entry.label) label.textContent = entry.label;
  if (entry.picture) {
    const art = button.querySelector('.studio__opticon')!;
    if (art.firstChild !== entry.picture) art.replaceChildren(entry.picture);
  }
}

/** The three dots on top: a short menu of things that are rarely needed. Escape or a tap elsewhere closes it. */
export function createMenu(label: string, items: { label: string; icon: FrameIcon; run: () => void; hidden?: () => boolean }[]) {
  const list = h('div', { class: 'studio__menulist', role: 'menu', 'aria-label': label, hidden: true });
  const toggle = h('button', { class: 'iconbtn studio__menubtn', type: 'button', 'aria-label': label, title: label, 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon('menu', 20));
  const close = (focus = false) => {
    list.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (focus) toggle.focus();
  };
  const open = () => {
    list.replaceChildren(
      ...items
        .filter((item) => !item.hidden?.())
        .map((item) => {
          const b = h('button', { class: 'studio__menuitem', type: 'button', role: 'menuitem', tabindex: '-1' }, icon(item.icon, 18), h('span', { text: item.label }));
          b.addEventListener('click', () => {
            close();
            item.run();
          });
          return b;
        }),
    );
    list.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    list.querySelector<HTMLElement>('.studio__menuitem')?.focus();
  };
  toggle.addEventListener('click', () => (list.hidden ? open() : close()));
  rovingFocus(list, '.studio__menuitem');
  list.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Tab') close(e.key === 'Escape');
  });
  document.addEventListener('pointerdown', (e) => {
    if (!list.hidden && !list.contains(e.target as Node) && !toggle.contains(e.target as Node)) close();
  });
  const element = h('div', { class: 'studio__menu studio__phone' }, toggle, list);
  return { element, close };
}
