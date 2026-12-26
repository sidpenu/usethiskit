// SPDX-License-Identifier: AGPL-3.0-or-later
// The phone editor of the single-job picture tools (Crop, Resize, Compress, Convert, HEIC to JPG, Blur, Remove Photo
// Location, Passport Photo; docs/DESIGN.md). Under 64rem, once a picture is chosen, the tool shows only this: dark,
// as tall as the screen (shell.ts, phoneEditor), with a bar on top (Back, the tool's short name, Undo where the tool
// has it, a menu where it has rarely used things, and a bright Save), the picture as large as it can be with "2 of 5"
// over it when there are several, at most one slim line, and ONE bar of the tool's options at the bottom. The tool
// fills the picture area and says what the bar and the line hold; the bars are the studios' (phonebars.ts).
// Plain DOM (docs/ARCHITECTURE.md#no-framework). Its looks are in phoneeditor.css.

import { button, h, iconButton } from './ui.ts';
import { t } from './i18n.ts';
import { createMenu, createOptionBar, type Entry } from './phonebars.ts';
import type { FrameIcon } from './frame-icons.ts';

export type { Entry };

export interface PhoneEditorOptions {
  /** The tool's short name, on the top bar. */
  name: string;
  /** The tool's root element (FrameContext.root): the editor fills the frame's window, less what else the root holds. */
  root: HTMLElement;
  onBack: () => void;
  onSave: () => void;
  /** Called after an option was tapped, so the tool can draw its bar and line again. */
  onChange: () => void;
  /** Undo, for a tool that can undo (Blur Image). Left out: no Undo. */
  undo?: () => void;
  /** Rarely used things behind three dots. Left out or empty: no menu. */
  menu?: { label: string; icon: FrameIcon; run: () => void; hidden?: () => boolean }[];
  /** The picture before and after, for a tool that takes several pictures. */
  pager?: { prev: () => void; next: () => void };
}

export function createPhoneEditor(options: PhoneEditorOptions) {
  const undoButton = options.undo ? iconButton('undo', t('Undo'), options.undo, 20) : null;
  const menu = options.menu?.length ? createMenu(t('More'), options.menu) : null;
  const saveButton = button(t('Save'), { kind: 'primary', size: 'sm', icon: 'download', onClick: options.onSave });
  saveButton.classList.add('pe__save');
  const top = h(
    'div',
    { class: 'pe__top' },
    iconButton('back', t('Close the editor'), options.onBack, 20),
    h('p', { class: 'pe__name', text: options.name }),
    undoButton,
    h('span', { class: 'pe__gap' }),
    menu?.element ?? null,
    saveButton,
  );
  const view = h('div', { class: 'pe__view' });
  const count = h('span', { class: 'pe__count', role: 'status' });
  const prev = options.pager ? iconButton('back', t('The picture before'), options.pager.prev, 20) : null;
  const next = options.pager ? iconButton('forward', t('The picture after'), options.pager.next, 20) : null;
  const pager = h('div', { class: 'pe__pager', hidden: true }, prev, count, next);
  view.append(pager);
  const slim = h('div', { class: 'studio__slim pe__slim', hidden: true });
  const bar = createOptionBar(options.name, options.onChange);
  bar.element.classList.add('pe__opts');
  const element = h('div', { class: 'pe', hidden: true }, top, view, h('div', { class: 'pe__bars' }, slim, bar.element));

  let slimKey = '';
  /** A measurement of the editor's height is under way (its number), or 0. */
  let measuring = 0;
  let slimUpdate: () => void = () => {};

  const editor = {
    element,
    /** The picture area: the tool puts its picture, frame or layer here. */
    view,
    saveButton,
    /** Shows the editor (a phone, with a picture) or hides it. */
    show(on: boolean) {
      const was = !element.hidden;
      element.hidden = !on;
      if (on && !was) editor.fit();
      if (!on) {
        measuring = 0;
        element.classList.remove('is-measuring');
        element.style.removeProperty('height');
      }
    },
    /**
     * The editor as tall as the frame's window, so the page never scrolls under it. It starts short, so the frame
     * shrinks to the window's height (the page holds it there), and then takes that height once the frame has settled.
     */
    fit() {
      if (element.hidden) return;
      const run = ++measuring;
      // Not shown while it measures, so its bars never move under a finger or the mouse.
      element.classList.add('is-measuring');
      element.style.height = '420px';
      setTimeout(() => {
        if (run === measuring) settle();
      }, 150);
    },
    /** "2 of 5" over the picture, with the one before and after; hidden for one picture. */
    pager(n: number, total: number) {
      pager.hidden = total < 2;
      count.textContent = t('{n} of {count}', { n: n + 1, count: total });
      if (prev) prev.disabled = n <= 0;
      if (next) next.disabled = n >= total - 1;
    },
    setUndo(enabled: boolean) {
      if (undoButton) undoButton.disabled = !enabled;
    },
    /** Save on or off; ready: the file it saves is made, so a press saves it at once (data-ready, for the tests). */
    setSave(enabled: boolean, ready = false) {
      saveButton.disabled = !enabled;
      if (enabled && ready) saveButton.dataset.ready = 'true';
      else delete saveButton.dataset.ready;
    },
    /** The bar of options. No entries: no bar. */
    bar(entries: Entry[], name = options.name) {
      bar.element.hidden = !entries.length;
      if (entries.length) bar.set(entries, name);
      else bar.clear();
    },
    /** The slim line: made once for each key, brought up to date each time. No key: no line. */
    line(key: string, build?: () => (HTMLElement | string)[], update: () => void = () => {}) {
      if (!key || !build) {
        slim.hidden = true;
        slimKey = '';
        return;
      }
      if (slimKey !== key) {
        slimKey = key;
        slim.replaceChildren(...build());
      }
      slim.hidden = false;
      slimUpdate = update;
      update();
    },
    /** A few words in the slim line, and something after them (a button) if given. */
    words(text: string, after?: () => HTMLElement) {
      editor.line(`words:${text}`, () => [h('p', { class: 'studio__slimtext', role: 'status', text }), ...(after ? [after()] : [])]);
    },
    /** Brings the slim line up to date without changing what it holds. */
    refreshLine() {
      if (!slim.hidden) slimUpdate();
    },
    slim,
    closeMenu() {
      menu?.close();
    },
  };
  /** Takes the frame's height, less what the page holds besides the editor. */
  function settle() {
    measuring = 0;
    element.classList.remove('is-measuring');
    if (element.hidden) return;
    const app = options.root.getBoundingClientRect().height;
    const own = element.getBoundingClientRect().height;
    // The frame reports its content 4 px taller than it is (frame.ts): the editor leaves those 4 px.
    element.style.height = `${Math.max(420, Math.floor(own + innerHeight - app - 4))}px`;
  }
  // The frame changed height: it settled while measuring; otherwise, if it no longer matches what it holds (the window
  // changed), measured again. The frame following what it holds, a few dots either way, starts nothing.
  addEventListener('resize', () => {
    if (element.hidden) return;
    if (measuring) return settle();
    const held = innerHeight - Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (Math.abs(held) > 12) editor.fit();
  });
  // A phone turned: the window's height changed, which the frame does not see while it holds more than the window.
  matchMedia('(orientation: portrait)').addEventListener('change', () => editor.fit());
  return editor;
}

export type PhoneEditor = ReturnType<typeof createPhoneEditor>;

/** True on a window under 64rem: the phone editor is used there. */
export const phoneWindow = () => !matchMedia('(min-width: 64rem)').matches;
