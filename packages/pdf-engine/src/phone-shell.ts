// SPDX-License-Identifier: AGPL-3.0-or-later
// The phone editor of a PDF tool that has a screen of its own (Edit, Redact, Sign, Watermark and others;
// docs/DESIGN.md). Under 64rem, while a file is open, the tool's editor becomes a dark screen: a bar on top with
// Back, the tool's name, a menu and a bright Save; the page as large as the room allows, with two-finger zoom; at
// most one slim line; and one bar of options, icon over one word (phonebars.ts). The page shows only the tool
// meanwhile (manifest.ts, phoneEditor).
//
// The tool keeps its own controls and state. This file only gives it the bars, lends its page a place in the
// middle, and keeps the rule for Save: one press saves. The file is made a moment after each change, so the press
// itself saves it; pressed before that, Save says "Preparing…" and the tool's result then offers Download. Nothing is
// saved after a wait, because a phone may not count that as the tap. On a computer nothing here is drawn.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import type { FrameIcon } from '@usethiskit/tool-sdk/icons';
import { button, h, iconButton } from '@usethiskit/tool-sdk/ui';
import type { Thumbnail } from './index.ts';
import { t } from '@usethiskit/tool-sdk/i18n';
import { createMenu, createOptionBar, type Entry } from '@usethiskit/tool-sdk/phonebars';
import { createStageZoom, type StageZoom } from '@usethiskit/tool-sdk/stagezoom';
import { showAtFinalHeight } from './phone-height.ts';

/** The one file a press on Save saves. */
export interface ReadyFile {
  name: string;
  bytes: Uint8Array;
  mime: string;
}

export interface PhoneShellOptions<T> {
  ctx: FrameContext;
  /** The tool's editor: the element that holds its controls while a file is open. */
  editor: HTMLElement;
  /** The tool's name in a word or two, for the bar on top. */
  name: string;
  /** The page and the layer over it. It is shown as large as the room allows. */
  stage?: HTMLElement;
  /** Previous, "Page 3 of 12", Next: shown on the page's corner. */
  pager?: HTMLElement;
  /** True when the middle is not a page but something that takes all the room (the words of a PDF). */
  fill?: boolean;
  /** Ends what one finger started on the page (a box being drawn): a second finger came to zoom. Left out, there is no zoom. */
  zoomCancel?: (pointerId: number) => void;
  /** What is rarely needed, behind the three dots. */
  menu: { label: string; icon: FrameIcon; run: () => void; hidden?: () => boolean }[];
  /** True when something was changed, so Back asks before it closes. */
  changed: () => boolean;
  /** Closes the file and goes back to the start. */
  close: () => void;
  /** The tool's options for the bar, as things stand. It may fill the slim line with `line` or `words` first. */
  entries: () => Entry[];
  save: {
    /** Everything the saved file depends on, as text: the file is made again when this changes. */
    key: () => string;
    /** What is missing before there is something to save, in words for the person; '' when it can be saved. */
    missing: () => string;
    /** False when the file takes too long to make after every change. It is then made on the press. */
    cheap?: () => boolean;
    make: () => Promise<T>;
    /** For a file that takes no time to make (text): makes it now. Save then always saves inside the press. */
    instant?: () => T;
    file: (made: T) => ReadyFile;
    /** Shows the tool's result. `saved` is true when the press on Save has already saved the file. */
    show: (made: T, saved: boolean) => void;
    /** Making the file failed after a press on Save. */
    fail: (error: unknown) => void;
    /** Save was pressed with something missing while the slim line holds a field: brings that field to attention. */
    attend?: () => void;
    /** True for a tool with no result screen: after Save the editor stays, and the tool says in its bars what was saved. */
    stay?: boolean;
  };
}

export interface PhoneShell {
  /** True when the phone editor is what is drawn. */
  on(): boolean;
  /** True when the window is a phone's: the phone editor is what will be drawn once the editor is shown. */
  wants(): boolean;
  /** Puts the editor in the right layout for the window, and gives it its height. Call it when the editor is shown. */
  sync(): void;
  /** Draws the bar and the slim line again. Call it after every change. */
  paint(): void;
  /** A new file: what was made for the one before is forgotten. */
  reset(): void;
  /** The editor is put away (another screen of the tool shows): everything lent goes back to the tool. */
  release(): void;
  /**
   * The slim line: made once for each key, brought up to date every time. `must` marks a line with a field the tool
   * cannot do without: it stays when Save has something to say.
   */
  line(key: string, build: () => (HTMLElement | string)[], update?: () => void, must?: boolean): void;
  /** A few words in the slim line. */
  words(key: string, text: string, after?: () => HTMLElement): void;
  /** The page's shape, width and height: it is drawn as large as the room allows, and shown whole again. */
  shape(width: number, height: number): void;
  /** Moves one of the tool's own controls into the editor's bars or over the page while the phone editor is drawn. */
  lend(element: HTMLElement, into: HTMLElement): void;
  /** The slim line and the place over the page, to lend controls to. */
  readonly slim: HTMLElement;
  readonly over: HTMLElement;
  /** Shows or hides what was lent to the place over the page (a pad to draw on): the page steps aside meanwhile. */
  cover(on: boolean): void;
  readonly zoom: StageZoom | null;
}

export function createPhoneShell<T>(options: PhoneShellOptions<T>): PhoneShell {
  const { host } = options.ctx;
  const { editor, save } = options;
  const narrow = matchMedia('(max-width: 63.99rem)');
  let placed = false;
  /** A bar in place of the tool's own: the question on Back. */
  let asking = false;
  /** Save was pressed with nothing to save: the slim line says what is missing. */
  let nudge = false;
  let preparing = false;
  let prepared: { key: string; made: T; file: ReadyFile } | null = null;
  let job: { key: string; promise: Promise<void> } | null = null;
  let timer = 0;

  const back = iconButton('back', t('Close the editor'), () => leave(), 20);
  const menu = createMenu(t('More'), options.menu);
  const saveButton = button(t('Save'), { kind: 'primary', size: 'sm', icon: 'download', onClick: () => void press() });
  saveButton.classList.add('pp__save');
  const top = h('div', { class: 'pp__top' }, back, h('p', { class: 'pp__name', text: options.name }), h('span', { class: 'pp__gap' }), menu.element, saveButton);
  const view = h('div', { class: options.fill ? 'pp__view pp__view--fill' : 'pp__view' });
  const over = h('div', { class: 'pp__over', hidden: true });
  const mid = h('div', { class: 'pp__mid' }, view, over);
  const slim = h('div', { class: 'studio__slim', hidden: true });
  const opts = createOptionBar(options.name, () => paint());
  const bars = h('div', { class: 'pp__bars' }, slim, opts.element);
  const zoom = options.stage && options.zoomCancel
    ? createStageZoom({ view, stage: options.stage, most: () => 4, cancel: options.zoomCancel, freeToMove: () => false, label: (n) => t('Zoomed to {n}%. Show the whole page', { n }), enabled: () => placed })
    : null;
  if (zoom) mid.append(zoom.button);

  // ----- lending: the tool's own controls sit in the phone editor while it is drawn, and go back afterwards -----
  const lent: { element: HTMLElement; mark: Comment | null }[] = [];
  function lend(element: HTMLElement, into: HTMLElement) {
    if (!placed) return;
    if (!lent.some((x) => x.element === element)) {
      // A control that is on the computer's screen leaves a mark there; one made for the phone alone has no place to go back to.
      const mark = element.parentNode ? document.createComment('lent') : null;
      if (mark) element.replaceWith(mark);
      lent.push({ element, mark });
    }
    if (element.parentElement !== into) into.append(element);
  }
  const goBack = (x: { element: HTMLElement; mark: Comment | null }) => (x.mark ? x.mark.replaceWith(x.element) : x.element.remove());
  function giveBack() {
    for (const x of lent.splice(0).reverse()) goBack(x);
  }

  function sync() {
    place(narrow.matches);
    const showing = placed && !editor.hidden && editor.isConnected;
    // Newly shown, the editor appears only at its final height, so its bars never move under a finger (phone-height.ts).
    if (showing && !shown) showAtFinalHeight(editor, fit);
    else fit();
    shown = showing;
    paint();
  }
  /** The editor was on the screen at the last sync. A tool that puts it away (its result is shown) makes this false. */
  let shown = false;
  new MutationObserver(() => {
    if (editor.hidden) shown = false;
  }).observe(editor, { attributes: true, attributeFilter: ['hidden'] });
  function place(want: boolean) {
    if (want !== placed) {
      placed = want;
      editor.classList.toggle('ppage', want);
      if (want) {
        editor.prepend(top);
        editor.append(mid, bars);
        if (options.stage) lend(options.stage, view);
        if (options.pager) {
          options.pager.classList.add('pp__pager');
          lend(options.pager, mid);
        }
      } else {
        giveBack();
        options.pager?.classList.remove('pp__pager');
        top.remove();
        mid.remove();
        bars.remove();
        slimKey = '';
        slim.replaceChildren();
        over.hidden = true;
        mid.classList.remove('is-covered');
        editor.style.removeProperty('height');
      }
    }
  }
  /** The editor is as tall as the frame's window, so the page never scrolls under it and the bars stay in reach. */
  function fit() {
    if (!placed || editor.hidden || !editor.isConnected) return;
    const app = options.ctx.root.getBoundingClientRect().height;
    const own = editor.getBoundingClientRect().height;
    // The frame reports its content 4 px taller than it is (frame.ts): the editor leaves those 4 px.
    editor.style.height = `${Math.max(420, Math.floor(own + innerHeight - app - 4))}px`;
    zoom?.refit();
  }
  addEventListener('resize', () => fit());
  narrow.addEventListener('change', () => {
    // An editor that is put away stays put away: its controls are in use on another screen of the tool.
    if (editor.hidden && !placed) return;
    sync();
  });

  // ----- the slim line -----
  let slimKey = '';
  let needed = false;
  function line(key: string, build: () => (HTMLElement | string)[], update: () => void = () => {}, must = false) {
    needed = must;
    if (slimKey !== key) {
      // A control the tool lent to the line goes back to the tool before the line is filled again.
      for (const x of lent.filter((l) => l.element.parentElement === slim)) {
        goBack(x);
        lent.splice(lent.indexOf(x), 1);
      }
      slimKey = key;
      slim.replaceChildren(...build());
    }
    slim.hidden = false;
    said = true;
    update();
  }
  const words = (key: string, text: string, after?: () => HTMLElement) => line(`${key}:${text}`, () => [h('p', { class: 'studio__slimtext', role: 'status', text }), ...(after ? [after()] : [])]);
  let said = false;

  function paint() {
    if (!placed || editor.hidden) return;
    saveButton.disabled = preparing;
    saveButton.querySelector('span')!.textContent = preparing ? t('Preparing…') : t('Save');
    mid.inert = bars.inert = preparing;
    const missing = save.missing();
    host.primary({ label: t('Save'), enabled: !missing && !preparing, run: () => void press(), element: saveButton });
    said = false;
    let entries: Entry[];
    if (asking) {
      entries = [
        { id: 'close', label: t('Close'), icon: 'x', run: () => { asking = false; options.close(); } },
        { id: 'keep', label: t('Keep editing'), icon: 'check-small', run: () => { asking = false; } },
      ];
      words('leave', t('Changes you have not saved are lost. Your original files are not changed.'));
    } else {
      if (!missing) nudge = false;
      // The tool fills the bar, and the slim line when it has something for it. What the editor itself has to say
      // comes first: that the file is being made, or what is missing before there is something to save.
      needed = false;
      entries = options.entries();
      if (preparing) words('preparing', t('Preparing…'));
      else if (nudge && !needed) words('nudge', missing);
    }
    if (!said) {
      slim.hidden = true;
      slimKey = '';
    }
    opts.set(entries, asking ? t('Close the editor?') : options.name);
    opts.element.hidden = !entries.length;
    soon();
  }

  /** Back: closes the editor. When something was changed, it asks first, in the bar. */
  function leave() {
    if (!options.changed()) return options.close();
    asking = true;
    paint();
  }

  // ----- Save: one press saves -----
  function prepare(): Promise<void> {
    const key = save.key();
    if (prepared?.key === key) return Promise.resolve();
    if (job?.key === key) return job.promise;
    const earlier = job?.promise;
    const promise = (async () => {
      if (earlier) await earlier.catch(() => {});
      const made = await save.make();
      if (save.key() !== key) return;
      prepared = { key, made, file: save.file(made) };
      saveButton.dataset.ready = 'true';
    })();
    const mine = { key, promise };
    job = mine;
    void promise.catch(() => {}).then(() => {
      if (job === mine) job = null;
    });
    return promise;
  }
  function soon() {
    clearTimeout(timer);
    const key = save.key();
    if (prepared && prepared.key !== key) prepared = null;
    saveButton.dataset.ready = String(!!prepared);
    if (save.instant) {
      saveButton.dataset.ready = String(!save.missing());
      return;
    }
    if (prepared || preparing || save.missing() || save.cheap?.() === false) return;
    timer = setTimeout(() => void prepare().catch(() => {}), 700) as unknown as number;
  }
  async function press() {
    if (preparing) return;
    asking = false;
    if (save.missing()) {
      nudge = true;
      paint();
      if (needed) save.attend?.();
      return;
    }
    nudge = false;
    if (save.instant) {
      const made = save.instant();
      const file = save.file(made);
      host.save(file.name, file.bytes, file.mime);
      save.show(made, true);
      if (!save.stay) host.busy(false);
      else paint();
      return;
    }
    const ready = prepared && prepared.key === save.key() ? prepared : null;
    if (ready) {
      host.save(ready.file.name, ready.file.bytes, ready.file.mime);
      save.show(ready.made, true);
      // Saved already: nothing is lost by leaving, and the page shows again.
      if (!save.stay) host.busy(false);
      else paint();
      return;
    }
    preparing = true;
    clearTimeout(timer);
    paint();
    try {
      await prepare();
    } catch (error) {
      preparing = false;
      paint();
      save.fail(error);
      return;
    }
    preparing = false;
    const made = prepared && prepared.key === save.key() ? prepared : null;
    if (made) save.show(made.made, false);
    paint();
  }

  return {
    on: () => placed,
    wants: () => narrow.matches,
    sync,
    paint,
    reset() {
      clearTimeout(timer);
      prepared = null;
      asking = false;
      nudge = false;
      preparing = false;
      slimKey = '';
      over.hidden = true;
      mid.classList.remove('is-covered');
    },
    release() {
      clearTimeout(timer);
      place(false);
    },
    line,
    words,
    shape(width, height) {
      options.stage?.style.setProperty('--ratio', (width / Math.max(1, height)).toFixed(4));
      zoom?.reset();
    },
    lend,
    slim,
    over,
    cover(on) {
      over.hidden = !on;
      mid.classList.toggle('is-covered', on);
      zoom?.reset();
    },
    zoom,
  };
}

/**
 * A look at the pages of the open PDF, for a tool whose computer screen shows none (Protect, Unlock, Remove PDF
 * Metadata): the page in the middle of the phone editor, with its pager. Pages are drawn by the engine when asked for.
 */
export function createPagePreview(ctx: FrameContext, id: string): { stage: HTMLElement; pager: HTMLElement; open(pages: number, name: string, shape: (width: number, height: number) => void): Promise<void>; clear(): void } {
  const { engine } = ctx;
  const urls = new Map<number, { url: string; width: number; height: number }>();
  let count = 0;
  let at = 0;
  let turn = 0;
  let fileName = '';
  let onShape: (width: number, height: number) => void = () => {};
  const img = h('img', { class: 'pp__sheet', alt: '', decoding: 'async' });
  const stage = h('div', { class: 'pp__paper' }, img);
  const where = h('span', { role: 'status', 'aria-live': 'polite' });
  const prev = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page'), onClick: () => void show(at - 1) });
  const next = button(t('Next'), { kind: 'secondary', size: 'sm', icon: 'forward', ariaLabel: t('Next page'), onClick: () => void show(at + 1) });
  const pager = h('div', { class: 'pp__turn' }, prev, where, next);

  async function show(index: number) {
    if (index < 0 || index >= count) return;
    const mine = turn;
    let page = urls.get(index);
    if (!page) {
      try {
        const thumb = await engine.call<Thumbnail>('thumbnail', { id, page: index, width: 900 });
        if (mine !== turn) return;
        page = { url: URL.createObjectURL(new Blob([thumb.bytes as BlobPart], { type: 'image/jpeg' })), width: thumb.width, height: thumb.height };
        urls.set(index, page);
      } catch {
        return;
      }
    }
    at = index;
    img.src = page.url;
    img.width = page.width;
    img.height = page.height;
    img.alt = t('Page {n} of {name}', { n: index + 1, name: fileName });
    where.textContent = t('Page {n} of {count}', { n: index + 1, count });
    prev.disabled = index <= 0;
    next.disabled = index >= count - 1;
    pager.hidden = count < 2;
    onShape(page.width, page.height);
  }
  function clear() {
    turn++;
    for (const page of urls.values()) URL.revokeObjectURL(page.url);
    urls.clear();
    img.removeAttribute('src');
    count = 0;
  }
  return {
    stage,
    pager,
    clear,
    open(pages, name, shape) {
      clear();
      count = pages;
      fileName = name;
      onShape = shape;
      return show(0);
    },
  };
}
