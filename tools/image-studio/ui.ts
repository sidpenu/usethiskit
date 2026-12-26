// SPDX-License-Identifier: AGPL-3.0-or-later
// Image Studio's screen (docs/ARCHITECTURE.md#the-two-studios). The person opens one picture or several, picks a tool from one row
// (Crop, Adjust, Hide, Resize, Save), and sees each change on the picture at once. Every change is a step in
// steps.ts; undo and redo walk the history of steps. The preview and the saved picture are made from the
// steps in the worker (core.ts). The browser opens and writes the picture files, so a saved file carries no
// hidden details. Plain DOM, no framework (docs/ARCHITECTURE.md#no-framework).
//
// On a phone (under 64rem) it is a dark editor that fills the screen while pictures are open (the page does that;
// manifest.ts, phoneEditor): a slim bar on top with Back, Undo, Redo, the zoom, a menu and Save; the picture as large
// as it can be; at most one slim line (one slider, one number, a short answer); a second bar with the open tool's
// options, icon over one word; and the row of tools at the very bottom. A tap on the open tool hides the second bar
// and the line, so the picture is full size. The phone's bars only work the controls of the computer's panel, which
// is built but not shown, so the two layouts do exactly the same things.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, fileInput, formatBytes, h, icon, iconButton, messageOf, notice, plural } from '@usethiskit/tool-sdk/ui';
import { createBoxLayer } from '@usethiskit/tool-sdk/boxlayer';
import { createFaceFinder } from '@usethiskit/face-finder/ui';
import { drawable, fitLongest, savedPercent, scaleBy, type Size } from '@usethiskit/tool-sdk/imagemath';
import { outputSize } from '@usethiskit/tool-sdk/cropmath';
import { zipStore } from '@usethiskit/tool-sdk/zip';
import { TEMPLATES, type Template } from '@usethiskit/tool-sdk/templates';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';
import { createCropBox } from '@usethiskit/tool-sdk/cropbox';
import { createStageZoom } from '@usethiskit/tool-sdk/stagezoom';
import { createMenu, createOptionBar, type Entry } from '@usethiskit/tool-sdk/phonebars';
import { currentAdjust, History, MAX_STRAIGHTEN, NO_ADJUST, putLast, sizeAfter, withAdjust, type Adjust, type HideBox, type HideStyle, type Step } from './steps.ts';

type Tool = 'crop' | 'rotate' | 'adjust' | 'hide' | 'resize' | 'compress' | 'convert' | 'save';
/** The three tools that end in a saved file share one panel, each with its own part first. */
const SAVING: Tool[] = ['compress', 'convert', 'save'];
type Mime = 'image/jpeg' | 'image/png' | 'image/webp';

/** A tapped oval is this part of the picture's shorter side wide, and this many times as tall as it is wide: about a face in a group photo. */
const FACE_WIDTH = 1 / 8;
const FACE_TALL = 1.3;
/** The longest side of the preview, in dots. The saved picture is made from the full one. */
const PREVIEW_SIDE = 1400;
const EXT: Record<Mime, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
/** The rail of tools (computer) and the tiles under the picture (phone). Each one is something the studio really does. */
const TOOLS: [Tool, string, Parameters<typeof icon>[0]][] = [
  ['crop', msg('Crop'), 'crop'],
  ['rotate', msg('Rotate'), 'rotate'],
  ['adjust', msg('Adjust'), 'sliders'],
  // Inside it is still "hide" (the kind of step it makes); people know the word blur.
  ['hide', msg('Blur'), 'blur'],
  ['resize', msg('Resize'), 'resize'],
  ['compress', msg('Compress'), 'stack'],
  ['convert', msg('Convert'), 'convert'],
  ['save', msg('Save'), 'download'],
];
/** On a phone the tools are one row of icons with short names. */
const SHORT: Record<Tool, string> = { crop: msg('Crop'), rotate: msg('Rotate'), adjust: msg('Adjust'), hide: msg('Blur'), resize: msg('Resize'), compress: msg('Compress'), convert: msg('Convert'), save: msg('Save') };
const RATIOS: [string, number | null][] = [[msg('Free'), null], ['1:1', 1], ['4:3', 4 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9], ['9:16', 9 / 16]];
const SLIDERS: [keyof Adjust, string][] = [['brightness', msg('Brightness')], ['contrast', msg('Contrast')], ['colour', msg('Colour')], ['warmth', msg('Warmth')]];
/** Ready looks: each is only a setting of the four sliders. */
const LOOKS: [string, Adjust][] = [
  [msg('Original'), NO_ADJUST],
  [msg('Black and white'), { brightness: 0, contrast: 10, colour: -100, warmth: 0 }],
  [msg('Brighter'), { brightness: 20, contrast: 10, colour: 0, warmth: 0 }],
  [msg('Warmer'), { brightness: 0, contrast: 0, colour: 10, warmth: 40 }],
  [msg('Cooler'), { brightness: 0, contrast: 0, colour: 0, warmth: -40 }],
  [msg('Vivid'), { brightness: 0, contrast: 15, colour: 40, warmth: 0 }],
];
const STYLES: [HideStyle, string][] = [['black', msg('Black out')], ['blur', msg('Blur')], ['pixelate', msg('Pixelate')]];

interface Item {
  id: number;
  file: File;
  history: History;
  thumb: HTMLCanvasElement;
  chip: HTMLElement;
  /** The size the picture is edited and saved at: its own, or less when it is very large. */
  full: Size | null;
  original: Size | null;
}

const mimeOf = (file: File): Mime => (file.type === 'image/png' || /\.png$/i.test(file.name) ? 'image/png' : file.type === 'image/webp' || /\.webp$/i.test(file.name) ? 'image/webp' : 'image/jpeg');
const baseName = (file: File) => {
  const dot = file.name.lastIndexOf('.');
  return dot > 0 ? file.name.slice(0, dot) : file.name;
};
const toBlob = (canvas: HTMLCanvasElement, mime: string, quality?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));
const pixels = (data: Uint8ClampedArray, width: number, height: number) => new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height);
const sizeText = (s: Size) => `${s.width} × ${s.height}`;

export function mount({ root, host, engine }: FrameContext): void {
  const items: Item[] = [];
  let made = 0;
  let current: Item | null = null;
  let bitmap: ImageBitmap | null = null;
  let original: ImageData | null = null;
  let tool: Tool = 'crop';
  /** Steps shown while a slider moves, before they are kept in the history. */
  let live: Step[] | null = null;
  let ratio: number | null = null;
  let template: Template | null = null;
  let hideStyle: HideStyle = 'blur';
  let hideShape: 'box' | 'oval' = 'box';
  let saveMime: Mime = 'image/jpeg';
  let quality = 90;
  let canWebp = false;
  let comparing = false;
  /** The full picture after its steps, kept while the Save panel is open so that changing the quality is quick. */
  let rendered: { key: string; canvas: HTMLCanvasElement } | null = null;
  let encoded: { key: string; bytes: Uint8Array; mime: Mime; quality: number; name: string } | null = null;
  let drawing = false;
  let drawAgain = false;
  let saveRun = 0;
  /** Save was pressed while the file was still being made: Download is offered, bright, the moment it is ready. */
  let saveWhenReady = false;
  /** When Save was last pressed and found no file ready: a file made within a second may still be saved by itself. */
  let pressedAt = 0;
  /**
   * The file Save would save is out of date: it goes, with Save's ready mark, and a file being made for the old
   * settings is dropped when it is done. Called in the same tick as every change (steps, kind of file, quality).
   */
  function invalidate() {
    encoded = null;
    saveRun++;
    delete saveTop.dataset.ready;
  }
  /** What a file is made for: the picture and its steps, the kind of file, the quality. */
  const wanted = () => (current ? { key: `${current.id}:${JSON.stringify(current.history.steps)}`, mime: saveMime, quality } : null);
  /**
   * A save a moment after the press: allowed where the browser still counts the press (navigator.userActivation).
   * Not on Safari's engine (iPhone, iPad, a Mac), where a save after a wait may be dropped without a word: there the
   * bright Download is the way, so one more tap always saves.
   */
  const lateSaveAllowed = () => {
    const ua = navigator.userAgent;
    const apple = /iPhone|iPad|iPod|Macintosh/.test(ua) && /AppleWebKit/.test(ua) && !/Chrome\/|Chromium\//.test(ua);
    const active = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive === true;
    return !apple && active;
  };
  /** On a phone, Save has saved this picture once: the Save bar offers to download it again. */
  let savedOnce = false;

  // ---------- the picture ----------

  const canvas = h('canvas', { class: 'studio__canvas', role: 'img', 'aria-label': t('Your picture, with your changes') });
  const ctx = canvas.getContext('2d')!;
  const cropbox = createCropBox(() => refreshCrop());
  const layer = createBoxLayer({
    onChange: () => commitHide(),
    shape: () => (hideShape === 'oval' ? 'oval' : 'box'),
    // With Oval chosen, a tap puts an oval the size of a face where the finger or the mouse was, as in Blur Image.
    onTap: (x, y) => {
      if (hideShape !== 'oval') return null;
      const size = nowSize(steps());
      const w = Math.max(1, Math.min(size.width, size.height) * FACE_WIDTH);
      const h = Math.min(size.height, w * FACE_TALL);
      return { x: x - w / 2, y: y - h / 2, w, h, shape: 'oval' };
    },
  });
  /** Shows the chosen shape on the Hide panel's buttons, when it is open. */
  let showShape: () => void = () => {};
  // "Find faces" (packages/face-finder/src/ui.ts, docs/ARCHITECTURE.md#finding-faces): the same as in Blur Image. Faces are looked for in
  // the picture with every change made before hiding, at full size; each one found becomes an oval, an ordinary box.
  const faces = createFaceFinder({
    host,
    picture: async () => {
      const item = current;
      if (!item?.full) return null;
      const list = steps();
      const before = list[list.length - 1]?.kind === 'hide' ? list.slice(0, -1) : [...list];
      const size = nowSize(list);
      const picture = await renderFull(item, item === current ? bitmap : null, before);
      return item === current ? { bitmap: picture, width: size.width, height: size.height } : null;
    },
    boxes: () => layer.boxes,
    brief: () => !isWide(),
    add: (found) => {
      hideShape = 'oval';
      showShape();
      if (!found.length || tool !== 'hide') return;
      const size = nowSize(steps());
      layer.reset(size.width, size.height, [...layer.boxes, ...found]);
      commitHide();
    },
  });
  const stage = h('div', { class: 'studio__stage', dataset: { original: t('Original') } }, canvas, cropbox.element, layer.element);
  const sizeLine = h('p', { class: 'studio__size', role: 'status', 'aria-live': 'polite' });
  const pictureRing = h('span', { class: 'studio__ring studio__ring--picture', hidden: true, 'aria-hidden': 'true' });
  // Over the picture's bottom corners, on a phone: Original on the left; on the right the pictures' counter, with the
  // one before and the one after, and Add.
  const compareOver = h('button', { class: 'studio__over studio__compare', type: 'button', 'aria-label': t('See the original. Hold to compare.') }, icon('eye', 20));
  const prevButton = iconButton('back', t('The picture before'), () => pickBy(-1), 20);
  const nextButton = iconButton('forward', t('The picture after'), () => pickBy(1), 20);
  const countButton = h('button', { class: 'studio__count', type: 'button', onclick: () => openPictures() });
  const addOver = iconButton('plus', t('Add pictures'), () => addInput.click(), 20);
  const pager = h('div', { class: 'studio__pager' }, prevButton, countButton, nextButton);
  const overlay = h('div', { class: 'studio__overlay studio__phone' }, compareOver, h('span', { class: 'studio__gap' }), pager, addOver);
  const view = h('div', { class: 'studio__view' }, stage, pictureRing, sizeLine, overlay);
  // Two fingers zoom and move the picture; one finger still draws (stagestagezoom.ts).
  const zoom = createStageZoom({
    view,
    stage,
    most: () => Math.min(6, Math.max(2, (canvas.width / Math.max(1, stage.offsetWidth)) * 2)),
    cancel: (pointerId) => {
      for (const el of [layer.element, cropbox.element]) el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId }));
    },
    freeToMove: () => layer.element.hidden === true && cropbox.element.hidden === true,
    label: (n) => t('Zoomed to {n}%. Show the whole picture', { n }),
  });

  // ---------- the bar above the picture ----------

  const undoButton = iconButton('undo', t('Undo'), () => step('undo'));
  const redoButton = iconButton('redo', t('Redo'), () => step('redo'));
  const compareButton = h('button', { class: 'btn btn-quiet btn-sm studio__compare', type: 'button', 'aria-label': t('See the original. Hold to compare.') }, icon('eye', 16), h('span', { text: t('Original') }));
  const startOverButton = button(t('Start over'), { kind: 'quiet', size: 'sm', onClick: () => step('over') });
  startOverButton.classList.add('studio__startover');
  const addInput = fileInput(manifest.accepts, true, (files, rejected) => addFiles(files, rejected));
  const addButton = iconButton('plus', t('Add pictures'), () => addInput.click());
  addButton.classList.add('studio__addbtn');
  // On a phone: Back on the left, Save on the right (the row of tools then has no Save).
  const backButton = iconButton('back', t('Close the editor'), () => leave());
  backButton.classList.add('studio__phone', 'studio__back');
  // Save opens the Save panel; pressed again while it is open, it leaves it open.
  // One press saves the file with the settings as they are (the kind chosen in Convert, the quality in Compress), then the
  // Save bar shows its size and the other ways to save.
  const saveTop = button(t('Save'), { kind: 'primary', size: 'sm', icon: 'download', onClick: () => saveNow() });
  saveTop.classList.add('studio__phone', 'studio__savetop');
  // On a phone, Start over, Add and Remove this picture are in a small menu beside Save.
  const menu = createMenu(t('More'), [
    { label: t('Start over'), icon: 'start-over', run: () => step('over'), hidden: () => !steps().length },
    { label: t('Add pictures'), icon: 'plus', run: () => addInput.click() },
    { label: t('Remove this picture'), icon: 'trash', run: () => current && removeItem(current), hidden: () => items.length < 2 },
  ]);
  const bar = h('div', { class: 'studio__bar' }, backButton, undoButton, redoButton, compareButton, h('span', { class: 'studio__gap' }), zoom.button, addButton, startOverButton, menu.element, saveTop, addInput);

  // The strip of open pictures starts with a tile to add more, as in the owner's mock-up.
  const addTile = h('li', { class: 'studio__chip studio__chip--add' }, h('button', { class: 'studio__pick studio__add', type: 'button', onclick: () => addInput.click() }, icon('plus', 20), h('span', { text: t('Add') })));
  const strip = h('ul', { class: 'studio__strip', 'aria-label': t('Your pictures') }, addTile);

  // ---------- the tools ----------

  const toolButtons = TOOLS.map(([id, label, glyph]) =>
    h('button', { class: 'studio__tool', type: 'button', 'aria-pressed': 'false', dataset: { tool: id }, onclick: () => choose(id) }, icon(glyph, 22), h('span', { class: 'studio__long', text: t(label) }), h('span', { class: 'studio__short', text: t(SHORT[id]) }), h('span', { class: 'studio__dot', 'aria-hidden': 'true' })),
  );
  const toolList = h('div', { class: 'studio__toollist' }, ...toolButtons.slice(0, -1));
  const toolRow = h('div', { class: 'studio__tools', role: 'toolbar', 'aria-label': t('Tools') }, toolList, toolButtons[toolButtons.length - 1]);
  const panelTitle = h('h2', { class: 'studio__title' });
  /** A button that belongs to the open tool as a whole, beside its name (Reset, in Adjust). */
  const panelAction = h('div', { class: 'studio__action' });
  const panelBody = h('div', { class: 'studio__body' });
  const grabber = h('button', { class: 'studio__grabber studio__phone', type: 'button', 'aria-label': t('Close the panel'), onclick: () => closePanel() }, h('span', { 'aria-hidden': 'true' }));
  const panel = h('section', { class: 'studio__panel', id: 'studio-panel', 'aria-labelledby': 'studio-title' }, grabber, h('div', { class: 'studio__head' }, panelTitle, panelAction), panelBody);
  panelTitle.id = 'studio-title';

  const problems = h('div', { class: 'studio__notes' });
  const notes = h('div', { class: 'studio__notes' });
  const zone = dropZone({
    title: t('Drop pictures here'),
    touchTitle: t('Choose pictures'),
    hint: t('JPG, PNG or WebP, one or several. Crop, turn, brighten, hide a part and resize, then save.'),
    buttonLabel: t('Choose pictures'),
    icon: 'image',
    accepts: manifest.accepts,
    multiple: true,
    touch: host.touch,
    onFiles: (files, rejected) => addFiles(files, rejected),
  });
  const left = h('div', { class: 'studio__left' }, view, strip);
  /** On a phone: at most one line between the picture and the second bar. */
  const slim = h('div', { class: 'studio__slim', hidden: true });
  const opts = createOptionBar(t('Tools'), () => renderPhone());
  const main = h('div', { class: 'studio__main' }, toolRow, left, slim, opts.element, h('div', { class: 'studio__right' }, panel));
  const editor = h(
    'div',
    { class: 'studio__editor', hidden: true },
    bar,
    notes,
    main,
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  const work = h('section', { class: 'work studio', 'aria-label': t('Image Studio') }, problems, zone, editor);
  /** On a phone: whether the open tool's panel shows. Closed, the picture has all the room. */
  let panelOpen = false;
  const phone = () => !isWide();
  root.append(work);
  acceptDrops(editor, manifest.accepts, (files, rejected) => addFiles(files, rejected));
  host.onFiles((files) => addFiles(files, []));
  host.primary(null);

  // Can this browser write WebP? Safari cannot; it writes a PNG instead. Then WebP is not offered.
  const probe = document.createElement('canvas');
  probe.width = 1;
  probe.height = 1;
  void toBlob(probe, 'image/webp').then((blob) => {
    canWebp = blob?.type === 'image/webp';
  });

  // Undo and redo from the keyboard too.
  work.addEventListener('keydown', (e) => {
    if (!current || !(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).matches('input[type=number]')) return;
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) step('undo');
    else if ((key === 'z' && e.shiftKey) || key === 'y') step('redo');
    else return;
    e.preventDefault();
  });

  // Press and hold to see the original. A tap shows it for a moment too.
  const showOriginal = (on: boolean) => {
    if (comparing === on || !original) return;
    comparing = on;
    compareButton.setAttribute('aria-pressed', String(on));
    compareOver.setAttribute('aria-pressed', String(on));
    stage.classList.toggle('is-comparing', on);
    if (on) {
      canvas.width = original.width;
      canvas.height = original.height;
      ctx.putImageData(original, 0, 0);
      fitStage();
    } else void draw();
  };
  for (const b of [compareButton, compareOver]) {
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      showOriginal(true);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(type, () => showOriginal(false));
    b.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        showOriginal(true);
      }
    });
    b.addEventListener('keyup', () => showOriginal(false));
  }

  // The picture follows the width of the space it has. Only a new width counts, and the change waits for the
  // next frame: sizing the picture changes the height of that space, which must not start the observer again.
  let roomWidth = 0;
  let roomHeight = 0;
  new ResizeObserver((entries) => {
    const width = Math.round(entries[0]?.contentRect.width ?? 0);
    const height = Math.round(entries[0]?.contentRect.height ?? 0);
    if (width !== roomWidth) {
      roomWidth = width;
      roomHeight = height;
      requestAnimationFrame(() => measureRoom());
    } else if (!isWide() && height !== roomHeight) {
      roomHeight = height;
      requestAnimationFrame(() => fitStage());
    }
  }).observe(view);
  // Held at the screen's height, the editor is the whole frame, so the frame never scrolls: focusing a box drawn near
  // an edge would otherwise move the bar on top out of sight.
  addEventListener('scroll', () => {
    if (editor.classList.contains('is-held') && scrollY) scrollTo(0, 0);
  });
  // The page may hold the frame at the screen's height (the editor on a phone, full screen): the editor then takes
  // what it is given. When the frame only follows what it holds, a few dots either way, nothing is measured again.
  addEventListener('resize', () => {
    if (editor.hidden || isWide()) return;
    const held = innerHeight - Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (Math.abs(held) > 12) requestAnimationFrame(() => measureRoom());
  });

  // ---------- pictures ----------

  function addFiles(files: File[], rejected: File[]) {
    problems.replaceChildren(...rejected.map((f) => notice('warn', t('"{name}" is not a picture this tool takes, so it was not added. It takes JPG, PNG and WebP.', { name: f.name }))));
    if (!files.length) return;
    const fresh = files.map((file) => {
      const thumb = h('canvas', { class: 'studio__thumb', width: '96', height: '96', 'aria-hidden': 'true' });
      const item: Item = { id: ++made, file, history: new History(), thumb, chip: h('li', { class: 'studio__chip' }), full: null, original: null };
      const pick = h('button', { class: 'studio__pick', type: 'button', 'aria-label': t('Edit {name}', { name: file.name }), onclick: () => void select(item) }, thumb);
      const remove = iconButton('x', t('Remove {name}', { name: file.name }), () => removeItem(item), 14);
      remove.classList.add('studio__remove');
      item.chip.append(pick, remove);
      void drawThumb(item);
      return item;
    });
    items.push(...fresh);
    strip.append(...fresh.map((i) => i.chip));
    zone.hidden = true;
    editor.hidden = false;
    shownAt = performance.now();
    work.classList.add('is-editing');
    host.busy(true);
    showStrip();
    void select(fresh[0]);
  }

  async function drawThumb(item: Item, from?: HTMLCanvasElement) {
    const c = item.thumb.getContext('2d')!;
    let source: CanvasImageSource | null = from ?? null;
    let opened: ImageBitmap | null = null;
    if (!source) {
      try {
        opened = await createImageBitmap(item.file);
        source = opened;
      } catch {
        return;
      }
    }
    const w = (source as HTMLCanvasElement).width;
    const hgt = (source as HTMLCanvasElement).height;
    const k = Math.max(96 / w, 96 / hgt);
    c.clearRect(0, 0, 96, 96);
    c.drawImage(source, (96 - w * k) / 2, (96 - hgt * k) / 2, w * k, hgt * k);
    opened?.close();
  }

  function showStrip() {
    left.classList.toggle('has-several', items.length > 1);
    for (const item of items) item.chip.classList.toggle('is-current', item === current);
    for (const item of items) item.chip.querySelector('.studio__pick')!.setAttribute('aria-current', String(item === current));
    // The counter over the picture, on a phone.
    const at = current ? items.indexOf(current) : -1;
    pager.hidden = items.length < 2;
    countButton.textContent = t('{n} of {count}', { n: at + 1, count: items.length });
    countButton.setAttribute('aria-label', t('Picture {n} of {count}. Show all pictures', { n: at + 1, count: items.length }));
    prevButton.disabled = at <= 0;
    nextButton.disabled = at >= items.length - 1;
    renderPhone();
  }

  function pickBy(by: number) {
    const at = current ? items.indexOf(current) : -1;
    const next = items[at + by];
    if (next) void select(next);
  }

  /** On a phone: the pictures, in the panel, to choose one, add more or take one away. */
function openPictures() {
    keepCrop();
    panelOpen = true;
    editor.dataset.sheet = 'pictures';
    showPanel();
    renderPhone();
  }

  /** Back, on a phone: closes the pictures. When something was changed, it asks first, in the second bar. */
  function leave() {
    if (!items.some((i) => i.history.steps.length)) return startAgain();
    keepCrop();
    panelOpen = true;
    editor.dataset.sheet = 'leave';
    showPanel();
    renderPhone();
  }

    /** On a phone: closes the open panel, so the picture has all the room. What the panel did is kept. */
  function closePanel() {
    keepCrop();
    panelOpen = false;
    sub = '';
    if (strip.parentElement !== left) left.append(strip);
    choose(tool, true);
  }

  /** Shows or hides the panel on a phone, and says which tool is open. */
  function showPanel() {
    const open = !phone() || panelOpen;
    editor.classList.toggle('is-open', phone() && panelOpen);
    toolButtons.forEach((b) => {
      const on = b.dataset.tool === tool && open && !editor.dataset.sheet;
      b.setAttribute('aria-pressed', String(on));
      // On a phone each tool opens and closes the panel above the row.
      if (phone()) {
        b.setAttribute('aria-expanded', String(on));
        b.setAttribute('aria-controls', 'studio-panel');
      } else {
        b.removeAttribute('aria-expanded');
        b.removeAttribute('aria-controls');
      }
    });
    cropbox.element.hidden = tool !== 'crop' || !open || !!editor.dataset.sheet;
    layer.element.hidden = tool !== 'hide' || !open || !!editor.dataset.sheet;
  }

  // ---------- the phone's two bars (phonebars.ts, docs/DESIGN.md) ----------
  // Each entry works a control of the computer's panel (built in panelBody, not shown on a phone), so the two
  // layouts share one set of controls and one history of changes.

  /** The open tool's option that has a slim line: a slider, Looks, More sizes, Find faces, a warning. */
  let sub = '';
  /** What the slim line shows now, so the same line is updated rather than drawn again while a finger is on it. */
  let slimKey = '';
  let slimUpdate: () => void = () => {};
  let slimTimer = 0;

  /** A control of the computer's panel, by the words on it. */
  const real = (text: string) => [...panelBody.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text) ?? null;
  const press = (text: string) => real(text)?.click();
  const isOn = (text: string) => real(text)?.getAttribute('aria-pressed') === 'true';
  const realInput = (id: string) => panelBody.querySelector<HTMLInputElement>(`#${id}`);

  /** Sets a control of the computer's panel as a finger would, so it does what it does there. */
  function setReal(input: HTMLInputElement, value: string, done: boolean) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (done) input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** One slider in the slim line: its name, the slider, its value at the right. A tap on the value puts it back. */
  function sliderLine(key: string, name: string, of: HTMLInputElement, shown: (v: number) => string, reset: number | null, right?: () => string) {
    if (slimKey !== key) {
      slimKey = key;
      const id = `studio-m-${key}`;
      const input = h('input', { class: 'studio__slider', id, type: 'range', min: of.min, max: of.max, step: of.step, value: of.value });
      const value = h('button', { class: 'studio__slimvalue', type: 'button', disabled: reset === null }) as HTMLButtonElement;
      input.addEventListener('input', () => {
        setReal(of, input.value, false);
        say();
      });
      input.addEventListener('change', () => setReal(of, input.value, true));
      value.addEventListener('click', () => {
        if (reset === null) return;
        input.value = String(reset);
        setReal(of, input.value, true);
        say();
      });
      input.addEventListener('dblclick', () => value.click());
      const say = () => {
        const v = Number(input.value);
        input.setAttribute('aria-valuetext', shown(v));
        value.textContent = right ? right() : shown(v);
        // The spoken name holds the value shown, then what a tap does.
        if (reset !== null) value.setAttribute('aria-label', `${value.textContent}: ${t('Put {name} back to {value}', { name, value: shown(reset) })}`);
      };
      slim.replaceChildren(h('label', { class: 'studio__slimlabel', for: id, text: name }), input, value);
      slimUpdate = () => {
        if (document.activeElement !== input) input.value = of.value;
        say();
      };
    }
    slimUpdate();
  }

  /** A few words in the slim line. */
  function wordsLine(key: string, text: string) {
    if (slimKey === key && slim.textContent === text) return;
    slimKey = key;
    slimUpdate = () => {};
    slim.replaceChildren(h('p', { class: 'studio__slimtext', role: 'status', text }));
  }

  /** Shows a line for a few seconds, then lets the picture have the room again. */
  function forAWhile(key: string, ms: number) {
    clearTimeout(slimTimer);
    slimTimer = setTimeout(() => {
      if (sub === key) {
        sub = '';
        renderPhone();
      }
    }, ms) as unknown as number;
  }

  /** The current picture, small, with a look's colours, for the Looks bar. Close to the look; the picture itself shows it exactly. */
  const LOOK_FILTERS = ['none', 'grayscale(1) contrast(1.1)', 'brightness(1.2) contrast(1.1)', 'sepia(0.35) saturate(1.2)', 'saturate(0.85) hue-rotate(12deg) brightness(1.03)', 'saturate(1.5) contrast(1.15)'];
  /** The looks' small pictures, kept while the picture is the same (see pictureOf). */
  const lookPictures: HTMLImageElement[] = [];
  function lookPicture(n: number): HTMLElement {
    const src = current?.thumb.toDataURL('image/jpeg', 0.8) ?? '';
    const kept = lookPictures[n];
    if (kept?.getAttribute('src') === src) return kept;
    const img = h('img', { class: 'studio__lookpic', alt: '', src });
    img.style.filter = LOOK_FILTERS[n] ?? 'none';
    lookPictures[n] = img;
    return img;
  }

  /** The second bar and the slim line for the open tool, on a phone. Called after every change. */
  function renderPhone() {
    if (editor.hidden || !phone() || !panelOpen) {
      opts.element.hidden = true;
      slim.hidden = true;
      slimKey = '';
      return;
    }
    const sheet = editor.dataset.sheet;
    let entries: Entry[] = [];
    let name = t(TOOLS.find((x) => x[0] === tool)![1]);
    let line = false;
    if (sheet === 'pictures') {
      name = t('Your pictures');
      entries = [
        ...items.map((item, n) => ({ id: `pic-${item.id}`, label: String(n + 1), aria: t('Edit {name}', { name: item.file.name }), picture: pictureOf(item), pressed: item === current, run: () => void select(item) })),
        { id: 'add', label: t('Add'), aria: t('Add pictures'), icon: 'plus' as const, run: () => addInput.click() },
      ];
    } else if (sheet === 'leave') {
      name = t('Close the editor?');
      entries = [
        { id: 'close', label: t('Close'), icon: 'x', run: () => startAgain() },
        { id: 'keep', label: t('Keep editing'), icon: 'check-small', run: () => closePanel() },
      ];
      wordsLine('leave', t('Changes you have not saved are lost. Your original pictures are not changed.'));
      line = true;
    } else if (tool === 'crop') {
      entries = [
        { id: 'apply', label: t('Apply crop'), icon: 'check-small', run: () => press(t('Apply crop')) },
        ...RATIOS.map(([label, ratio]) => ({ id: `ratio-${label}`, label: t(label), shape: ratio ?? undefined, icon: ratio ? undefined : ('crop' as const), pressed: isOn(t(label)), run: () => press(t(label)) })),
      ];
    } else if (tool === 'rotate') {
      const straighten = realInput('studio-straighten');
      entries = [
        { id: 'left', label: t('Turn left'), icon: 'rotate-left', run: () => press(t('Turn left')) },
        { id: 'right', label: t('Turn right'), icon: 'rotate-right', run: () => press(t('Turn right')) },
        { id: 'mirror', label: t('Mirror'), icon: 'flip-h', run: () => press(t('Mirror')) },
        { id: 'flip', label: t('Upside down'), icon: 'flip-v', run: () => press(t('Upside down')) },
        { id: 'straighten', label: t('Straighten'), icon: 'straighten', pressed: sub === 'straighten', dot: !!straighten && Number(straighten.value) !== 0, run: () => pick('straighten') },
      ];
      if (sub === 'straighten' && straighten) {
        sliderLine('straighten', t('Straighten'), straighten, (v) => t('{n}°', { n: v }), 0);
        line = true;
      }
    } else if (tool === 'adjust') {
      if (sub === 'looks') {
        name = t('Looks');
        entries = [
          { id: 'looks-back', label: t('Back'), aria: t('Back to the sliders'), icon: 'back', run: () => pick('') },
          ...LOOKS.map(([label], n) => ({ id: `look-${n}`, label: t(label), picture: lookPicture(n), pressed: isOn(t(label)), run: () => press(t(label)) })),
        ];
      } else {
        const icons: Record<string, Entry['icon']> = { brightness: 'sun', contrast: 'contrast', colour: 'colour', warmth: 'warmth' };
        entries = [
          ...SLIDERS.map(([key, label]) => {
            const input = realInput(`studio-${key}`);
            return { id: key, label: t(label), icon: icons[key], pressed: sub === key, dot: !!input && Number(input.value) !== 0, run: () => pick(sub === key ? '' : key) };
          }),
          { id: 'looks', label: t('Looks'), icon: 'looks', run: () => pick('looks') },
        ];
        const chosen = SLIDERS.find(([key]) => key === sub);
        const input = chosen && realInput(`studio-${chosen[0]}`);
        if (chosen && input) {
          sliderLine(chosen[0], t(chosen[1]), input, (v) => (v > 0 ? `+${v}` : String(v)), 0);
          line = true;
        }
      }
    } else if (tool === 'hide') {
      const boxes = layer.boxes.length;
      entries = [
        { id: 'faces', label: t('Faces'), aria: t('Find faces'), icon: 'faces', run: () => findFacesHere() },
        // Pixelate has a shorter word under its icon, which fits a phone's bar in every language.
        ...STYLES.map(([value, label]) => ({ id: `style-${value}`, label: value === 'pixelate' ? t('Pixels') : t(label), icon: (value === 'black' ? 'black-box' : value === 'blur' ? 'blur-soft' : 'pages') as Entry['icon'], pressed: isOn(t(label)), run: () => coverWith(label) })),
        { id: 'rectangle', label: t('Rectangle'), icon: 'rectangle', pressed: hideShape === 'box', run: () => press(t('Rectangle')) },
        { id: 'oval', label: t('Oval'), icon: 'oval', pressed: hideShape === 'oval', run: () => press(t('Oval')) },
        { id: 'add', label: t('Add'), aria: t('Add a box'), icon: 'plus', run: () => press(t('Add a box')) },
        { id: 'remove', label: t('Remove'), aria: t('Remove box'), icon: 'trash', disabled: layer.selected < 0, run: () => press(t('Remove box')) },
        { id: 'clear', label: t('Remove all'), icon: 'clear', disabled: !boxes, run: () => press(t('Remove all')) },
      ];
      if (sub === 'faces') {
        // Find faces, in a few words: the download as it goes, then the answer, which opens to the whole of it.
        if (slimKey !== 'faces') {
          slimKey = 'faces';
          slimUpdate = () => {};
          // Until the download shows its own ring and percent, a few words say what is happening.
          slim.replaceChildren(h('p', { class: 'studio__slimtext studio__facesstart', text: t('Starting the face finder…') }), faces.element);
        }
        line = true;
      } else if (sub === 'warn') {
        wordsLine('warn', t('For writing and numbers, use Black out. Blurred or pixelated writing can sometimes be guessed.'));
        line = true;
      }
    } else if (tool === 'resize') {
      const number = realInput('studio-number');
      const percent = isOn(t('By percent'));
      const presetBox = panelBody.querySelector<HTMLElement>('.studio__buttons');
      if (sub === 'more') {
        name = t('Or a size for social media or a screen');
        entries = [
          { id: 'more-back', label: t('Back'), aria: t('Back to the sizes'), icon: 'back', run: () => pick('') },
          ...TEMPLATES.map((x) => ({ id: `tpl-${x.id}`, label: t(x.label), glyph: `${x.width}×${x.height}`, aria: `${t(x.label)}, ${x.width} × ${x.height}`, run: () => useTemplate(x.id) })),
        ];
      } else {
        const presets = [...(presetBox?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
        entries = [
          { id: 'longest', label: t('By size'), icon: 'ruler', pressed: !percent, run: () => press(t('By size')) },
          { id: 'percent', label: t('By percent'), icon: 'percent', pressed: percent, run: () => press(t('By percent')) },
          ...presets.map((b) => ({ id: `preset-${b.textContent}`, label: b.textContent ?? '', aria: b.getAttribute('aria-label') ?? undefined, icon: 'resize' as const, run: () => { b.click(); resizeNow(); } })),
          { id: 'more', label: t('More'), aria: t('Sizes for social media and screens'), icon: 'menu', run: () => pick('more') },
        ];
        if (number) {
          numberLine(number, percent);
          line = true;
        }
      }
    } else if (tool === 'compress') {
      const quality = realInput('studio-quality');
      if (quality) {
        sliderLine('quality', t('Quality'), quality, (v) => t('{n}%', { n: v }), null, () => saveBytes.textContent || '…');
        line = true;
      }
    } else if (tool === 'convert' || tool === 'save') {
      const kinds = [['JPG', 'jpg'], ['PNG', 'png'], ['WebP', 'webp']].filter(([label]) => real(label));
      entries = kinds.map(([label, glyph]) => ({ id: `kind-${glyph}`, label, icon: glyph as Entry['icon'], pressed: isOn(label), run: () => press(label) }));
      if (tool === 'save') {
        name = t('Save');
        entries = [
          { id: 'download', label: savedOnce ? t('Download again') : t('Download'), icon: 'download', primary: saveWhenReady, disabled: downloadButton.disabled, run: () => { saveWhenReady = false; savedOnce = true; downloadButton.click(); } },
          ...(shareButton ? [{ id: 'share', label: t('Share'), icon: 'share' as const, disabled: shareButton.disabled, run: () => shareButton.click() }] : []),
          ...(items.length > 1 ? [{ id: 'all', label: t('All'), aria: t('Save all as one ZIP'), icon: 'zip' as const, disabled: allButton.disabled, run: () => allButton.click() }] : []),
          ...entries,
        ];
        wordsLine(`save-${saveBytes.textContent}-${saveName.textContent}`, [saveBytes.textContent, saveLess.textContent, saveName.textContent].filter(Boolean).join(' · ') || t('Preparing…'));
        line = true;
      }
    }
    opts.element.hidden = !entries.length;
    if (entries.length) opts.set(entries, name);
    else opts.clear();
    slim.hidden = !line;
    if (!line) slimKey = '';
  }

  /** Picks an option that has a slim line (or none), and shows it. */
  function pick(next: string) {
    sub = next;
    clearTimeout(slimTimer);
    renderPhone();
  }

  /** Blur and Pixelate can be read again in writing: said once, briefly, when one is chosen on a phone. */
  let warned = false;
  function coverWith(label: string) {
    press(t(label));
    if (label !== 'Black out' && !warned) {
      warned = true;
      pick('warn');
      forAWhile('warn', 7000);
    } else if (sub === 'warn') pick('');
  }

  /** Find faces from the second bar: its download and its answer in the slim line, then the line goes. */
  function findFacesHere() {
    pick('faces');
    faces.find();
  }
  // The answer stays a little while, longer when it is opened, then the picture has the room again.
  new MutationObserver(() => {
    // The answer can change the shape (no face found: ovals, to tap on each face), so the bar is drawn again.
    if (faces.element.querySelector('.facefind__answer > *')) renderPhone();
    if (sub !== 'faces' || !faces.element.querySelector('.facefind__answer > *')) return;
    forAWhile('faces', faces.element.querySelector('[aria-expanded="true"]') ? 30_000 : 12_000);
  }).observe(faces.element, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });

  /** The new size: a number and its unit, the size it makes at the right. Applied when it is set. */
  function numberLine(of: HTMLInputElement, percent: boolean) {
    const key = percent ? 'number-percent' : 'number-longest';
    const result = () => {
      const words = panelBody.querySelector('.studio__hint[role="status"]')?.textContent ?? '';
      const sizes = words.match(/\d+ × \d+/g) ?? [];
      return sizes[sizes.length - 1] ?? '';
    };
    if (slimKey !== key) {
      slimKey = key;
      const id = 'studio-m-number';
      const input = h('input', { class: 'picnumber studio__slimnumber', id, type: 'number', inputMode: 'numeric', min: '1', max: of.max, value: of.value });
      const unit = h('span', { class: 'studio__slimunit', text: percent ? '%' : t('dots') });
      const out = h('span', { class: 'studio__slimvalue', role: 'status' });
      input.addEventListener('input', () => {
        setReal(of, input.value, false);
        out.textContent = result();
      });
      input.addEventListener('change', () => resizeNow());
      input.addEventListener('focus', () => input.select());
      slim.replaceChildren(h('label', { class: 'studio__slimlabel visually-hidden', for: id, text: percent ? t('Percent of the size') : t('Longest side, in dots') }), input, unit, out);
      slimUpdate = () => {
        if (document.activeElement !== input) input.value = of.value;
        out.textContent = result();
      };
    }
    slimUpdate();
  }

  /** Resizes to the number set, as the computer's Resize button does. */
  function resizeNow() {
    const apply = real(t('Resize'));
    if (apply && !apply.disabled) apply.click();
  }

  /** A size for social media or a screen: chosen as on a computer, it opens Crop with a frame of that shape. */
  function useTemplate(id: string) {
    const select = panelBody.querySelector<HTMLSelectElement>('#studio-template');
    if (!select) return;
    select.value = id;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** A picture's small copy, for the pictures' bar. */
  /** The same picture element while the picture is the same, so a redraw of the bar never swaps it under a finger. */
  const pictures = new WeakMap<Item, HTMLImageElement>();
  function pictureOf(item: Item): HTMLElement {
    const src = item.thumb.toDataURL('image/jpeg', 0.8);
    const kept = pictures.get(item);
    if (kept?.getAttribute('src') === src) return kept;
    const img = h('img', { class: 'studio__lookpic', alt: '', src });
    pictures.set(item, img);
    return img;
  }

  // Turning a phone or widening a window across 64rem: the right layout for the width.
  matchMedia('(min-width: 64rem)').addEventListener('change', () => {
    if (!current) return;
    choose(tool, true);
  });

  /** A dot on each tool that has a change in the picture. */
  function showDots() {
    const kinds = new Set(steps().map((x) => x.kind));
    const has: Partial<Record<Tool, boolean>> = {
      crop: kinds.has('crop'),
      rotate: ['turn', 'flip', 'straighten'].some((k) => kinds.has(k as Step['kind'])),
      adjust: kinds.has('adjust') && JSON.stringify(currentAdjust(steps())) !== JSON.stringify(NO_ADJUST),
      hide: kinds.has('hide'),
      resize: kinds.has('resize'),
    };
    toolButtons.forEach((b) => b.classList.toggle('has-change', !!has[b.dataset.tool as Tool]));
    renderPhone();
  }

  function removeItem(item: Item) {
    const at = items.indexOf(item);
    items.splice(at, 1);
    item.chip.remove();
    if (!items.length) return startAgain();
    if (item === current) {
      current = null;
      void select(items[Math.min(at, items.length - 1)]);
    }
    showStrip();
    showSave();
  }

  function startAgain() {
    faces.reset();
    bitmap?.close();
    bitmap = null;
    current = null;
    original = null;
    items.length = 0;
    strip.replaceChildren(addTile);
    editor.hidden = true;
    work.classList.remove('is-editing');
    panelOpen = false;
    editor.classList.remove('is-open');
    zone.hidden = false;
    notes.replaceChildren();
    host.busy(false);
    host.primary(null);
    host.reveal();
  }

  async function select(item: Item) {
    // Chosen from "Your pictures" on a phone: the panel closes, so the picture shows whole.
    if (editor.dataset.sheet === 'pictures') {
      panelOpen = false;
      delete editor.dataset.sheet;
    }
    if (item === current) return showPanel();
    keepCrop();
    let opened: ImageBitmap;
    try {
      opened = await createImageBitmap(item.file);
    } catch {
      problems.replaceChildren(notice('error', t('"{name}" could not be opened as a picture. This tool takes JPG, PNG and WebP pictures.', { name: item.file.name })));
      if (items.length === 1) startAgain();
      else removeItem(item);
      return;
    }
    bitmap?.close();
    bitmap = opened;
    current = item;
    zoom.reset();
    faces.reset();
    item.original = { width: opened.width, height: opened.height };
    item.full = drawable(item.original);
    const preview = fitLongest(item.full, PREVIEW_SIDE);
    const c = document.createElement('canvas');
    c.width = preview.width;
    c.height = preview.height;
    const cc = c.getContext('2d', { willReadFrequently: true })!;
    cc.imageSmoothingQuality = 'high';
    cc.drawImage(opened, 0, 0, preview.width, preview.height);
    original = cc.getImageData(0, 0, preview.width, preview.height);
    const copy = new Uint8ClampedArray(original.data);
    await engine.call('setBase', { id: item.id, data: copy, width: preview.width, height: preview.height, full: item.full }, { transfer: [copy.buffer] });
    live = null;
    rendered = null;
    invalidate();
    savedOnce = false;
    showStrip();
    const shrunk = item.full.width < item.original.width;
    // A computer shows it as a notice above the editor. A phone shows nothing (the owner's decision): a box there
    // pushed the photo down and read as a warning. The size it is saved at is on the Save bar's line.
    notes.replaceChildren(...(shrunk && isWide() ? [notice('info', t('This picture is very large. It is edited and saved at {size}.', { size: sizeText(item.full) }))] : []));
    choose(tool, true);
    changed();
    host.reveal();
    // Again once the page has finished bringing the tool into view, which it may do smoothly.
    if (!isWide()) {
      requestAnimationFrame(() => showEditor());
      setTimeout(() => showEditor(), 500);
    }
  }

  // ---------- steps ----------

  const steps = (): readonly Step[] => current?.history.steps ?? [];
  const nowSize = (list: readonly Step[] = live ?? steps()) => (current?.full ? sizeAfter(current.full, list) : { width: 1, height: 1 });

  /** Keeps a new list of steps in the history and shows it. */
  function commit(list: Step[]) {
    if (!current) return;
    live = null;
    if (current.history.push(list)) changed();
    else void draw();
  }

  /** Shows a list of steps without keeping it yet (while a slider moves). */
  function preview(list: Step[]) {
    live = list;
    void draw();
  }

  function step(kind: 'undo' | 'redo' | 'over') {
    if (!current) return;
    keepCrop();
    const h0 = current.history;
    const done = kind === 'undo' ? h0.undo() : kind === 'redo' ? h0.redo() : h0.startOver();
    if (done) {
      live = null;
      changed();
    }
  }

  /** After the steps changed: buttons, the panel, the picture. */
  function changed() {
    if (!current) return;
    undoButton.disabled = !current.history.canUndo;
    redoButton.disabled = !current.history.canRedo;
    startOverButton.disabled = steps().length === 0;
    rendered = null;
    invalidate();
    savedOnce = false;
    showDots();
    syncPanel();
    void draw();
    if (phone()) prepareSoon();
  }

  /** On a phone: the file is made a moment after each change, so one press on Save saves it inside the press. */
  let prepareTimer = 0;
  function prepareSoon() {
    clearTimeout(prepareTimer);
    prepareTimer = setTimeout(() => {
      if (!phone() || !current) return;
      settleKind(tool);
      void encode();
    }, 700) as unknown as number;
  }

  async function draw() {
    if (!current) return;
    if (drawing) {
      drawAgain = true;
      return;
    }
    drawing = true;
    const item = current;
    const ringTimer = setTimeout(() => (pictureRing.hidden = false), 150);
    try {
      do {
        drawAgain = false;
        const list = [...(live ?? steps())];
        const result = await engine.call<{ data: Uint8ClampedArray; width: number; height: number; full: Size }>('preview', { id: item.id, steps: list });
        if (item !== current || comparing) continue;
        if (result.width !== canvas.width || result.height !== canvas.height) zoom.reset();
        canvas.width = result.width;
        canvas.height = result.height;
        ctx.putImageData(pixels(result.data, result.width, result.height), 0, 0);
        fitStage();
        sizeLine.textContent = t('{size} dots', { size: sizeText(result.full) });
        void drawThumb(item, canvas);
      } while (drawAgain && item === current);
    } catch (error) {
      problems.replaceChildren(notice('error', messageOf(error)));
    } finally {
      clearTimeout(ringTimer);
      pictureRing.hidden = true;
      drawing = false;
    }
  }

  /**
   * How tall the picture may be. Normally a fixed height, so the frame, which grows with what it holds, never feeds
   * back into it. When the page holds the frame taller than its contents (full screen, docs/ARCHITECTURE.md#full-screen), the picture
   * takes the empty space below it too.
   */
  let tallest = 0;
  const isWide = () => matchMedia('(min-width: 64rem)').matches;
  /**
   * The height a phone shows of the tool. The frame cannot see the page, so it is worked out from the screen:
   * about three fifths of it is left once the browser's and the site's bars are taken away. In full screen the
   * page holds the frame taller, and the editor then takes that height (measureRoom).
   */
  /**
   * Between a phone held upright and a computer (a phone on its side, a tablet, a narrow window): the picture in
   * a column of its own, the bar, the tools and the open tool's panel in a narrow column beside it. Decided by the
   * frame's width only: some browsers report the computer's screen while showing a phone.
   */
  const sideways = () => !isWide() && innerWidth >= 560;
  const screenRoom = () => {
    const tall = screen.availHeight || 0;
    const across = innerWidth || 360;
    // On its side the browser's and the site's bars take most of the height; what is left is used.
    if (sideways()) return Math.round(Math.min(760, Math.max(200, tall - 200)));
    // A screen that is not believable for this width (some browsers report the computer's screen) is not used.
    const seen = isWide() || (tall > across && tall < across * 2.6) ? tall * 0.6 : across * 1.35;
    return Math.round(Math.min(760, Math.max(400, seen)));
  };
  let room = 0;
  const usualTallest = () => (isWide() ? Math.min(560, Math.max(240, screenRoom() - 60)) : 420);
  /** On a phone: the whole editor on the screen, so the picture and the controls are seen together. */
  function showEditor() {
    if (isWide() || editor.hidden) return;
    // Held at the screen's height (the editor on a phone), the editor is the whole frame: nothing to bring into view.
    if (editor.classList.contains('is-held')) {
      document.scrollingElement?.scrollTo(0, 0);
      return;
    }
    // At once, never smoothly: a smooth scroll moves the editor, and its buttons, while they are being pressed.
    editor.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }
  function setRoom(px: number) {
    room = px;
    if (isWide()) editor.style.removeProperty('--room');
    else editor.style.setProperty('--room', `${room}px`);
    // A short screen on its side (a phone turned): the panel beside the picture scrolls on its own.
    editor.classList.toggle('is-short', isWide() && screenRoom() < 560);
    editor.classList.toggle('is-side', sideways());
    if (isWide()) editor.style.setProperty('--panel-max', `${screenRoom()}px`);
  }
  let measuring = 0;
  /**
   * Starts from the usual height, waits for the page to fit the frame to that (or for a moment, if the page holds
   * the frame's height), then gives the picture any space the frame has left. Only run when the width changes.
   */
  /** When the editor appeared: while it settles in the first moments, it is not shown (see measureRoom). */
  let shownAt = 0;
  function measureRoom() {
    const run = ++measuring;
    // In the first moments after the editor appears its height is found (an estimate, then the room the page gives
    // it), and the frame may grow wider as the page's scroll bar goes. The editor is not shown meanwhile, so its row of
    // tools never moves under a finger or the mouse.
    if (!isWide() && performance.now() - shownAt < 1500) editor.classList.add('is-measuring');
    tallest = usualTallest();
    editor.classList.remove('is-held');
    // Beside the picture, the editor starts short: if the page holds the frame taller than that (full screen), the
    // editor takes exactly the height it is given, even in a short window. Otherwise the estimate is used.
    const side = sideways();
    setRoom(side ? 280 : screenRoom());
    fitStage();
    if (editor.hidden) {
      editor.classList.remove('is-measuring');
      return;
    }
    let done = false;
    const settle = () => {
      if (done || run !== measuring) return;
      done = true;
      removeEventListener('resize', settle);
      requestAnimationFrame(() => {
        if (run !== measuring || editor.hidden) return;
        const wide = matchMedia('(min-width: 64rem)').matches;
        // Beside the panel, only the picture's own column counts: the panel may be the taller one.
        const slack = wide ? main.offsetHeight - left.offsetHeight : 0;
        // The height of what the frame holds, not scrollHeight, which is never less than the window.
        const spare = innerHeight - Math.ceil(document.documentElement.getBoundingClientRect().height) + slack;
        if (spare > 8) {
          if (isWide()) tallest += spare;
          else {
            editor.classList.add('is-held');
            setRoom(room + spare);
          }
          fitStage();
        } else if (side) {
          setRoom(screenRoom());
          fitStage();
        }
        editor.classList.remove('is-measuring');
      });
    };
    addEventListener('resize', settle);
    setTimeout(settle, 300);
  }

  /** Gives the picture the largest size that fits the space, keeping its shape. Overlays follow it. */
  function fitStage() {
    if (!tallest) tallest = usualTallest();
    if (!isWide()) {
      // On a phone the picture fills the room inside the view's padding, which keeps the size line above it and the
      // buttons over its corners below it, so neither covers the picture.
      const pad = getComputedStyle(view);
      const across = view.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
      const high = Math.max(80, view.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom));
      const k = Math.min(Math.max(1, across) / canvas.width, high / canvas.height, 3);
      stage.style.width = `${Math.max(1, Math.round(canvas.width * k))}px`;
      stage.style.height = `${Math.max(1, Math.round(canvas.height * k))}px`;
      zoom.refit();
      return;
    }
    const across = view.clientWidth || 320;
    const high = tallest;
    const k = Math.min(across / canvas.width, high / canvas.height, 1.5);
    stage.style.width = `${Math.max(1, Math.round(canvas.width * k))}px`;
    stage.style.height = `${Math.max(1, Math.round(canvas.height * k))}px`;
  }

  // ---------- the panel of each tool ----------

  function choose(next: Tool, quiet = false) {
    if (phone() && !quiet && next === tool && panelOpen && !editor.dataset.sheet) return closePanel();
    if (next !== tool) {
      keepCrop();
      sub = '';
    }
    tool = next;
    delete editor.dataset.sheet;
    if (strip.parentElement !== left) left.append(strip);
    if (!quiet) panelOpen = true;
    panelTitle.textContent = t(TOOLS.find((x) => x[0] === tool)![1]);
    panelAction.replaceChildren();
    if (tool !== 'crop') template = null;
    panelBody.replaceChildren(...(tool === 'crop' ? cropPanel() : tool === 'rotate' ? rotatePanel() : tool === 'adjust' ? adjustPanel() : tool === 'hide' ? hidePanel() : tool === 'resize' ? resizePanel() : savePanel(tool)));
    stage.dataset.tool = tool;
    editor.dataset.tool = tool;
    showPanel();
    syncPanel();
    if (SAVING.includes(tool)) void encode();
    else host.primary({ label: t('Save'), enabled: true, run: () => choose('save'), element: toolButtons[TOOLS.length - 1] });
    if (!quiet) {
      if (isWide()) panel.scrollIntoView?.({ block: 'nearest' });
      else showEditor();
    }
    panelBody.scrollTop = 0;
  }

  /** Brings the open panel's controls and the overlays in line with the steps. */
  let sync: () => void = () => {};
  function syncPanel() {
    showPanel();
    sync();
    renderPhone();
  }

  // Crop

  const cropNote = h('p', { class: 'studio__hint' });
  function cropPanel(): HTMLElement[] {
    const ratioButtons = RATIOS.map(([label, value]) =>
      h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === ratio && !template), onclick: () => { template = null; ratio = value; ratioButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(RATIOS[i][1] === ratio))); resetCrop(); } }, t(label)),
    );
    const apply = button(t('Apply crop'), { kind: 'primary', size: 'lg', icon: 'crop', onClick: () => keepCrop(true) });
    sync = () => resetCrop();
    return [
      h('div', { class: 'studio__group' }, h('p', { class: 'studio__label', text: t('Shape') }), h('div', { class: 'segmented studio__wrap', role: 'group', 'aria-label': t('Shape of the frame') }, ...ratioButtons)),
      cropNote,
      apply,
    ];
  }

  function rotatePanel(): HTMLElement[] {
    const turnLeft = button(t('Turn left'), { kind: 'secondary', icon: 'rotate-left', onClick: () => geometry({ kind: 'turn', quarters: 3 }) });
    const turnRight = button(t('Turn right'), { kind: 'secondary', icon: 'rotate-right', onClick: () => geometry({ kind: 'turn', quarters: 1 }) });
    const flipH = button(t('Mirror'), { kind: 'secondary', icon: 'flip-h', onClick: () => geometry({ kind: 'flip', axis: 'h' }) });
    const flipV = button(t('Upside down'), { kind: 'secondary', icon: 'flip-v', onClick: () => geometry({ kind: 'flip', axis: 'v' }) });
    const straighten = h('input', { class: 'studio__slider', id: 'studio-straighten', type: 'range', min: String(-MAX_STRAIGHTEN), max: String(MAX_STRAIGHTEN), step: '0.5', value: '0' });
    const degrees = h('output', { class: 'studio__value', for: 'studio-straighten' });
    const say = () => {
      const v = Number(straighten.value);
      degrees.textContent = t('{n}°', { n: v });
      straighten.setAttribute('aria-valuetext', t('{n} degrees', { n: v }));
    };
    const straightened = (v: number): Step[] => putLast(steps(), { kind: 'straighten', degrees: v });
    straighten.addEventListener('input', () => {
      say();
      preview(straightened(Number(straighten.value)));
    });
    straighten.addEventListener('change', () => commit(straightened(Number(straighten.value))));
    sync = () => {
      const last = steps()[steps().length - 1];
      if (!live) straighten.value = String(last?.kind === 'straighten' ? last.degrees : 0);
      say();
    };
    return [
      h('div', { class: 'studio__group' }, h('p', { class: 'studio__label', text: t('Turn and flip') }), h('div', { class: 'studio__turns' }, turnLeft, turnRight, flipH, flipV)),
      h('div', { class: 'studio__group' }, h('div', { class: 'studio__labelrow' }, h('label', { class: 'studio__label', for: 'studio-straighten', text: t('Straighten') }), degrees), straighten),
    ];
  }

  function resetCrop() {
    if (!current?.full) return;
    const size = nowSize(steps());
    cropbox.reset(size, template ? template.width / template.height : ratio);
    refreshCrop();
  }

  function refreshCrop() {
    if (tool !== 'crop') return;
    const r = cropbox.rect();
    cropNote.textContent = template
      ? t('Place the frame on the part to keep. It will be saved at {size}.', { size: sizeText(outputSize(r, { width: template.width, height: template.height }).size) })
      : cropbox.whole()
        ? t('Drag the frame or its corners to choose the part to keep.')
        : t('The part in the frame: {size}.', { size: sizeText(r) });
  }

  /** Crops to the frame when it is not the whole picture. On leaving Crop too, so what is seen is what is saved. */
  function keepCrop(always = false) {
    if (!current?.full || tool !== 'crop' || cropbox.element.hidden || (cropbox.whole() && !template)) {
      if (always) resetCrop();
      return;
    }
    const r = cropbox.rect();
    let list = [...steps(), { kind: 'crop', ...r } as Step];
    if (template) list = [...list, { kind: 'resize', ...outputSize(r, { width: template.width, height: template.height }).size }];
    template = null;
    commit(list);
  }

  function geometry(s: Step) {
    keepCrop();
    commit([...steps(), s]);
  }

  // Adjust

  function adjustPanel(): HTMLElement[] {
    const inputs = SLIDERS.map(([key, label]) => {
      const id = `studio-${key}`;
      const input = h('input', { class: 'studio__slider', id, type: 'range', min: '-100', max: '100', step: '1', value: '0', dataset: { key } });
      const out = h('output', { class: 'studio__value', for: id });
      return { key, input, out, row: h('div', { class: 'studio__group studio__sliderrow' }, h('div', { class: 'studio__labelrow' }, h('label', { class: 'studio__label', for: id, text: t(label) }), out), input) };
    });
    const values = (): Adjust => Object.fromEntries(inputs.map((i) => [i.key, Number(i.input.value)])) as unknown as Adjust;
    const say = () => inputs.forEach((i) => (i.out.textContent = Number(i.input.value) > 0 ? `+${i.input.value}` : i.input.value));
    for (const i of inputs) {
      i.input.addEventListener('input', () => {
        say();
        preview(withAdjust(steps(), values()));
      });
      i.input.addEventListener('change', () => commit(withAdjust(steps(), values())));
    }
    const looks = LOOKS.map(([label, a]) => button(t(label), { kind: 'secondary', size: 'sm', onClick: () => commit(withAdjust(steps(), a)) }));
    const reset = button(t('Reset'), { kind: 'quiet', size: 'sm', onClick: () => commit(withAdjust(steps(), NO_ADJUST)) });
    panelAction.replaceChildren(reset);
    sync = () => {
      if (live) return;
      const a = currentAdjust(steps());
      for (const i of inputs) i.input.value = String(a[i.key]);
      say();
      looks.forEach((b, n) => b.setAttribute('aria-pressed', String(JSON.stringify(LOOKS[n][1]) === JSON.stringify(a))));
      reset.disabled = JSON.stringify(a) === JSON.stringify(NO_ADJUST);
    };
    return [
      h('div', { class: 'studio__group' }, h('p', { class: 'studio__label', text: t('Looks') }), h('div', { class: 'studio__looks', role: 'group', 'aria-label': t('Looks') }, ...looks)),
      ...inputs.map((i) => i.row),
    ];
  }

  // Hide

  function hidePanel(): HTMLElement[] {
    const styleButtons = STYLES.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === hideStyle), onclick: () => setStyle(value) }, t(label)));
    const shapes: ['box' | 'oval', string][] = [['box', msg('Rectangle')], ['oval', msg('Oval')]];
    const shapeButtons = shapes.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === hideShape), onclick: () => { hideShape = value; showShape(); } }, t(label)));
    showShape = () => shapeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(shapes[i][0] === hideShape)));
    const add = button(t('Add a box'), { kind: 'secondary', size: 'sm', icon: 'plus', onClick: () => layer.add() });
    const remove = button(t('Remove box'), { kind: 'quiet', size: 'sm', icon: 'trash', onClick: () => layer.removeSelected() });
    const clear = button(t('Remove all'), { kind: 'quiet', size: 'sm', icon: 'clear', onClick: () => layer.clear() });
    const warn = h('div', { class: 'studio__notes' });
    function setStyle(next: HideStyle) {
      hideStyle = next;
      styleButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(STYLES[i][0] === hideStyle)));
      if (layer.boxes.length) commitHide();
      else sync();
    }
    sync = () => {
      const last = steps()[steps().length - 1];
      const boxes = last?.kind === 'hide' ? last.boxes : [];
      if (last?.kind === 'hide' && last.style !== hideStyle) {
        hideStyle = last.style;
        styleButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(STYLES[i][0] === hideStyle)));
      }
      const size = nowSize(steps());
      layer.reset(size.width, size.height, boxes.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, ...(b.shape === 'oval' ? { shape: 'oval' as const } : {}) })));
      remove.disabled = layer.selected < 0;
      clear.disabled = !boxes.length;
      warn.replaceChildren(...(hideStyle !== 'black' ? [notice('warn', t('For writing and numbers, use Black out. Blurred or pixelated writing can sometimes be guessed.'))] : []));
    };
    return [
      faces.element,
      h('div', { class: 'studio__group' }, h('p', { class: 'studio__label', text: t('How to cover') }), h('div', { class: 'segmented', role: 'group', 'aria-label': t('How to cover') }, ...styleButtons)),
      h('div', { class: 'studio__group' }, h('p', { class: 'studio__label', text: t('Shape') }), h('div', { class: 'segmented', role: 'group', 'aria-label': t('Shape of the next box') }, ...shapeButtons)),
      h('p', { class: 'studio__hint', text: host.touch ? t('Drag a finger across the picture to cover a part. Drag a box to move it, or its corner to resize it.') : t('Drag across the picture to cover a part. Drag a box to move it, or its corner to resize it.') }),
      h('div', { class: 'studio__buttons' }, add, remove, clear),
      warn,
    ];
  }

  /** The boxes on the picture become the last step, so each box drawn can be undone. */
  function commitHide() {
    if (!current || tool !== 'hide') return;
    const boxes: HideBox[] = layer.boxes.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, shape: b.shape === 'oval' ? 'oval' : 'box' }));
    const last = steps()[steps().length - 1];
    const base = last?.kind === 'hide' ? steps().slice(0, -1) : [...steps()];
    const list = boxes.length ? [...base, { kind: 'hide', style: hideStyle, boxes } as Step] : base;
    if (current.history.push(list)) {
      live = null;
      undoButton.disabled = !current.history.canUndo;
      redoButton.disabled = !current.history.canRedo;
      startOverButton.disabled = steps().length === 0;
      rendered = null;
      invalidate();
      if (phone()) prepareSoon();
      savedOnce = false;
      showDots();
      // The layer already shows the boxes. Only the buttons and the picture need to follow.
      const panelButtons = panelBody.querySelectorAll<HTMLButtonElement>('.studio__buttons .btn');
      if (panelButtons[1]) panelButtons[1].disabled = layer.selected < 0;
      if (panelButtons[2]) panelButtons[2].disabled = !boxes.length;
      void draw();
    } else {
      const panelButtons = panelBody.querySelectorAll<HTMLButtonElement>('.studio__buttons .btn');
      if (panelButtons[1]) panelButtons[1].disabled = layer.selected < 0;
    }
  }

  // Resize

  function resizePanel(): HTMLElement[] {
    let how: 'longest' | 'percent' = 'longest';
    const number = h('input', { class: 'picnumber', id: 'studio-number', type: 'number', inputMode: 'numeric', min: '1', max: '20000' });
    const label = h('label', { class: 'studio__label', for: 'studio-number' });
    const presets = h('div', { class: 'studio__buttons' });
    const result = h('p', { class: 'studio__hint', role: 'status' });
    const apply = button(t('Resize'), { kind: 'primary', size: 'lg', icon: 'resize', onClick: () => { const s = wanted(); if (s) commit(putLast(steps(), { kind: 'resize', ...s })); } });
    const modes = (['longest', 'percent'] as const).map((value) =>
      h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === how), onclick: () => { how = value; modes.forEach((b, i) => b.setAttribute('aria-pressed', String((['longest', 'percent'] as const)[i] === how))); describe(true); } }, value === 'longest' ? t('By size') : t('By percent')),
    );
    /** The size before the last resize step: resizing again replaces it rather than shrinking twice. */
    const before = () => {
      const list = steps();
      return nowSize(list[list.length - 1]?.kind === 'resize' ? list.slice(0, -1) : list);
    };
    const wanted = (): Size | null => {
      const v = Math.round(Number(number.value));
      if (!(v >= 1)) return null;
      return how === 'longest' ? fitLongest(before(), Math.min(20000, v)) : scaleBy(before(), Math.min(100, v));
    };
    const describe = (fresh = false) => {
      const b = before();
      label.textContent = how === 'longest' ? t('Longest side, in dots') : t('Percent of the size');
      number.max = how === 'longest' ? '20000' : '100';
      if (fresh) number.value = String(how === 'longest' ? Math.max(b.width, b.height) : 100);
      presets.replaceChildren(
        ...(how === 'longest' ? [640, 1080, 1920, 2560] : [75, 50, 25]).map((v) =>
          button(how === 'longest' ? String(v) : `${v}%`, { kind: 'secondary', size: 'sm', ariaLabel: how === 'longest' ? t('{n} dots', { n: v }) : t('{n} percent', { n: v }), onClick: () => { number.value = String(v); show(); } }),
        ),
      );
      show();
    };
    const show = () => {
      const s = wanted();
      const b = before();
      apply.disabled = !s || (s.width === nowSize().width && s.height === nowSize().height);
      result.textContent = !s ? '' : s.width === b.width && s.height === b.height ? t('Now {size}. A picture is never made larger.', { size: sizeText(b) }) : t('Now {before}. After resizing: {after}.', { before: sizeText(b), after: sizeText(s) });
    };
    number.addEventListener('input', show);
    number.addEventListener('focus', () => number.select());
    const select = h(
      'select',
      { class: 'pickselect', id: 'studio-template' },
      h('option', { value: '', text: t('Choose a size…') }),
      ...(['Social', 'Screens'] as const).map((group) => h('optgroup', { label: t(group) }, ...TEMPLATES.filter((x) => x.group === group).map((x) => h('option', { value: x.id, text: `${t(x.label)}, ${x.width} × ${x.height}` })))),
    );
    select.addEventListener('change', () => {
      const found = TEMPLATES.find((x) => x.id === select.value);
      if (!found) return;
      choose('crop');
      template = found;
      resetCrop();
    });
    sync = () => describe(true);
    return [
      h('div', { class: 'segmented', role: 'group', 'aria-label': t('How to set the new size') }, ...modes),
      h('div', { class: 'studio__group' }, label, number),
      presets,
      result,
      apply,
      h('div', { class: 'studio__group' }, h('label', { class: 'studio__label', for: 'studio-template', text: t('Or a size for social media or a screen') }), select, h('p', { class: 'studio__hint', text: t('You choose the part to keep with a frame of that shape.') })),
    ];
  }

  // Save

  const saveBytes = h('span', { class: 'studio__bytes' });
  const saveLess = h('span', { class: 'studio__less' });
  const saveName = h('span', { class: 'studio__savename' });
  const saveRing = h('span', { class: 'studio__ring', hidden: true });
  const saveInfo = h('p', { class: 'studio__saveinfo', role: 'status', 'aria-live': 'polite' }, h('span', { class: 'studio__sizeline' }, saveRing, saveBytes, saveLess), saveName);
  function showSaveInfo(bytes: string, less: string, name: string, working = false) {
    saveRing.hidden = !working;
    saveRing.setAttribute('aria-label', working ? t('Working…') : '');
    saveBytes.textContent = bytes;
    saveLess.textContent = less;
    saveName.textContent = name;
  }
  const downloadButton = button(t('Download'), { kind: 'primary', size: 'lg', icon: 'download', onClick: () => encoded && host.save(encoded.name, encoded.bytes, encoded.mime) });
  const shareButton = host.canShare ? button(t('Share'), { kind: 'secondary', size: 'lg', icon: 'share', onClick: () => encoded && host.share(encoded.name, encoded.bytes, encoded.mime) }) : null;
  const allButton = button(t('Save all as one ZIP'), { kind: 'secondary', size: 'lg', icon: 'images', onClick: () => void saveAll() });
  allButton.classList.add('studio__all');
  const allInfo = h('p', { class: 'studio__hint studio__all', role: 'status' });

  function showSave() {
    allButton.hidden = items.length < 2;
    allInfo.hidden = items.length < 2;
    if (items.length >= 2) allInfo.textContent = t('Each picture is saved with its own changes, as {kind}.', { kind: EXT[saveMime].toUpperCase() });
  }

  /** The picture whose kind of file was last chosen: Save keeps that choice, so a phone's Compress then Save gives the smaller file. */
  let kindFor: Item | null = null;
  /** The kind of file a picture is saved as: its own the first time, then what was chosen for it. */
  function settleKind(kind: Tool) {
    const before = saveMime;
    settleKindOnly(kind);
    // A different kind of file: the file made for the old one goes at once, with Save's mark.
    if (saveMime !== before) invalidate();
  }
  function settleKindOnly(kind: Tool) {
    if (current && current !== kindFor) {
      kindFor = current;
      const own = mimeOf(current.file);
      saveMime = own === 'image/webp' && !canWebp ? 'image/png' : own;
    }
    // Compress: a PNG keeps every dot, so it has no quality to lower. A JPG is offered instead.
    if (kind === 'compress' && saveMime === 'image/png') saveMime = 'image/jpeg';
  }
  function savePanel(kind: Tool): HTMLElement[] {
    settleKind(kind);
    const kinds: [Mime, string][] = [['image/jpeg', 'JPG'], ['image/png', 'PNG'], ...(canWebp ? [['image/webp', 'WebP'] as [Mime, string]] : [])];
    const kindButtons = kinds.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === saveMime), onclick: () => { saveMime = value; invalidate(); kindButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(kinds[i][0] === saveMime))); qualityRow.hidden = saveMime === 'image/png'; showSave(); void encode(); } }, label));
    const slider = h('input', { class: 'studio__slider', id: 'studio-quality', type: 'range', min: '40', max: '100', step: '1', value: String(quality) });
    const out = h('output', { class: 'studio__value', for: 'studio-quality', text: `${quality}%` });
    let timer = 0;
    slider.addEventListener('input', () => {
      quality = Number(slider.value);
      invalidate();
      out.textContent = `${quality}%`;
      clearTimeout(timer);
      timer = setTimeout(() => void encode(), 150) as unknown as number;
    });
    const qualityRow = h('div', { class: 'studio__group' }, h('div', { class: 'studio__labelrow' }, h('label', { class: 'studio__label', for: 'studio-quality', text: t('Quality') }), out), slider, h('div', { class: 'picslider__ends', 'aria-hidden': 'true' }, h('span', { text: t('Smaller file') }), h('span', { text: t('Best quality') })));
    qualityRow.hidden = saveMime === 'image/png';
    sync = () => {};
    showSave();
    const kindRow = h('div', { class: 'studio__group' }, h('p', { class: 'studio__label', text: t('Save as') }), h('div', { class: 'segmented', role: 'group', 'aria-label': t('Kind of picture to save') }, ...kindButtons));
    const lead =
      kind === 'compress'
        ? null
        : kind === 'convert'
          ? h('p', { class: 'studio__hint studio__desk', text: t('JPG is smallest for photos. PNG keeps every dot exactly, and see-through parts. WebP is small and keeps see-through parts.') })
          : null;
    return [
      lead,
      ...(kind === 'compress' ? [qualityRow, kindRow] : [kindRow, qualityRow]),
      canWebp ? null : h('p', { class: 'studio__hint', text: t('This browser cannot write WebP pictures, so JPG and PNG are offered.') }),
      saveInfo,
      h('div', { class: 'studio__buttons' }, downloadButton, shareButton),
      allButton,
      allInfo,
      h('p', { class: 'studio__hint', text: t('Hidden details, such as where and when a photo was taken, are not in the saved picture.') }),
    ].filter(Boolean) as HTMLElement[];
  }

  /** Makes the full picture from its steps: decoded again from the file, at full size, once. */
  async function renderFull(item: Item, source: ImageBitmap | null, list: readonly Step[] = item.history.steps): Promise<HTMLCanvasElement> {
    const opened = source ?? (await createImageBitmap(item.file));
    const full = item.full ?? drawable({ width: opened.width, height: opened.height });
    const c = document.createElement('canvas');
    c.width = full.width;
    c.height = full.height;
    const cc = c.getContext('2d', { willReadFrequently: true })!;
    cc.imageSmoothingQuality = 'high';
    cc.drawImage(opened, 0, 0, full.width, full.height);
    if (!source) opened.close();
    const image = cc.getImageData(0, 0, full.width, full.height);
    const result = await engine.call<{ data: Uint8ClampedArray; width: number; height: number }>('render', { data: image.data, width: full.width, height: full.height, steps: list }, { transfer: [image.data.buffer] });
    c.width = result.width;
    c.height = result.height;
    cc.putImageData(pixels(result.data, result.width, result.height), 0, 0);
    return c;
  }

  /** Writes the picture in the chosen kind. A JPG has no see-through parts: they become white, not black. */
  async function write(picture: HTMLCanvasElement, mime: Mime): Promise<{ bytes: Uint8Array; mime: Mime }> {
    let target = picture;
    if (mime === 'image/jpeg') {
      target = document.createElement('canvas');
      target.width = picture.width;
      target.height = picture.height;
      const c = target.getContext('2d')!;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, target.width, target.height);
      c.drawImage(picture, 0, 0);
    }
    const blob = await toBlob(target, mime, mime === 'image/png' ? undefined : quality / 100);
    if (target !== picture) {
      target.width = 0;
      target.height = 0;
    }
    if (!blob) throw new Error(t('The browser could not write the picture. Try a smaller one.'));
    // A browser that cannot write the kind asked for writes a PNG. The file is named for what it really is.
    const real = (EXT[blob.type as Mime] ? blob.type : 'image/png') as Mime;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: real };
  }

  const fileName = (item: Item, mime: Mime) => cleanFileName(`${baseName(item.file)}-edited.${EXT[mime]}`, `picture-edited.${EXT[mime]}`);

  /** Save, on a phone: the file as it is now is saved at once, or the moment it is made; the Save bar then shows. */
  function saveNow() {
    if (!current) return;
    const now = wanted()!;
    const ready = encoded && encoded.key === now.key && encoded.quality === now.quality && (encoded.mime === now.mime || !canWebp) ? encoded : null;
    if (!(tool === 'save' && panelOpen && !editor.dataset.sheet)) choose('save');
    // Saved inside the press when the file is ready for the settings now. Otherwise the bar says "Preparing…"; when the
    // file is made, it is saved by itself if the browser still counts the press (lateSaveAllowed), or a bright Download
    // is offered, so one more tap always saves.
    if (ready && saveMime === now.mime) {
      host.save(ready.name, ready.bytes, ready.mime);
      savedOnce = true;
      renderPhone();
    } else {
      saveWhenReady = true;
      pressedAt = performance.now();
    }
  }

  async function encode() {
    // On a phone the file is also made while another tool is open, ready for Save (prepareSoon).
    if (!current || (!SAVING.includes(tool) && !phone())) return;
    const want = wanted()!;
    // A file already made for exactly these settings stays, with its mark; anything else is dropped at once.
    if (!(encoded && encoded.key === want.key && encoded.mime === want.mime && encoded.quality === want.quality)) invalidate();
    const mine = ++saveRun;
    const item = current;
    const key = want.key;
    downloadButton.disabled = true;
    if (shareButton) shareButton.disabled = true;
    host.primary(null);
    showSaveInfo('', '', '', true);
    renderPhone();
    try {
      if (!rendered || rendered.key !== key) rendered = { key, canvas: await renderFull(item, bitmap) };
      if (mine !== saveRun) return;
      const { bytes, mime } = await write(rendered.canvas, want.mime);
      // Anything changed while it was made (invalidate() moves saveRun on): this file is for the old settings.
      if (mine !== saveRun || item !== current) return;
      encoded = { key, bytes, mime, quality: want.quality, name: fileName(item, mime) };
      // The file Save would save is made: a press now saves it at once.
      saveTop.dataset.ready = 'true';
      // Pressed a moment ago, and the browser still counts that press: saved now, as the press asked.
      if (saveWhenReady && performance.now() - pressedAt < 1000 && lateSaveAllowed()) {
        saveWhenReady = false;
        savedOnce = true;
        host.save(encoded.name, encoded.bytes, encoded.mime);
      }
      const saving = savedPercent(item.file.size, bytes.length);
      showSaveInfo(formatBytes(bytes.length), saving ? t('{n}% smaller', { n: saving }) : '', `${encoded.name} · ${sizeText(rendered.canvas)}`);
      downloadButton.disabled = false;
      if (shareButton) shareButton.disabled = false;
      host.primary({ label: t('Download'), enabled: true, run: () => downloadButton.click(), element: downloadButton });
      renderPhone();
    } catch (error) {
      if (mine === saveRun) {
        saveWhenReady = false;
        showSaveInfo('', '', messageOf(error));
      }
    }
  }

  async function saveAll() {
    keepCrop();
    allButton.disabled = true;
    const entries: { name: string; bytes: Uint8Array }[] = [];
    try {
      for (const [n, item] of items.entries()) {
        allInfo.textContent = t('Making picture {n} of {total}…', { n: n + 1, total: items.length });
        if (!item.full) {
          const opened = await createImageBitmap(item.file);
          item.original = { width: opened.width, height: opened.height };
          item.full = drawable(item.original);
          opened.close();
        }
        const picture = await renderFull(item, item === current ? bitmap : null);
        const { bytes, mime } = await write(picture, saveMime);
        picture.width = 0;
        picture.height = 0;
        entries.push({ name: fileName(item, mime), bytes });
      }
      const zip = zipStore(entries);
      allInfo.textContent = t('{pictures} in one ZIP, {bytes}.', { pictures: plural(entries.length, 'picture'), bytes: formatBytes(zip.length) });
      host.save('edited-pictures.zip', zip, 'application/zip');
    } catch (error) {
      allInfo.textContent = messageOf(error);
    } finally {
      allButton.disabled = false;
    }
  }
}
