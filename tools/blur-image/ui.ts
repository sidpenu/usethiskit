// SPDX-License-Identifier: AGPL-3.0-or-later
// Blur Image's screen. The person draws boxes over the parts to hide, sees the
// result on the picture at once, and saves a copy in which those parts are replaced.
// The browser opens and writes the picture file. The pixels are changed in the worker (core.ts). On a phone, once a
// picture is chosen, the shared phone editor (phoneeditor.ts), as Image Studio's Hide: one bar of ways to cover and
// shapes, Find faces in the slim line, Undo on top, and Save, which makes the file and shows the ways to save.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, formatBytes, h, icon, messageOf, notice, plural, resultCard, working } from '@usethiskit/tool-sdk/ui';
import { createBoxLayer, type Box as LayerBox } from '@usethiskit/tool-sdk/boxlayer';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';
import type { Box, Style } from './core.ts';
import { createFaceFinder } from '@usethiskit/face-finder/ui';
import { createPhoneEditor, phoneWindow, type Entry } from '@usethiskit/tool-sdk/phoneeditor';
import { createStageZoom } from '@usethiskit/tool-sdk/stagezoom';

/** Phones refuse to draw on anything larger than about this many dots. Larger pictures are saved smaller, and say so. */
const MAX_DOTS = 16_000_000;
/** The longest side of the picture as it is shown while editing. */
const PREVIEW_SIDE = 1400;
const STYLES: [Style, string][] = [['black', msg('Black out')], ['blur', msg('Blur')], ['pixelate', msg('Pixelate')]];
type Shape = 'box' | 'oval';
const SHAPES: [Shape, string][] = [['box', msg('Rectangle')], ['oval', msg('Oval')]];
/** A tapped oval is this part of the picture's shorter side wide, and this many times as tall as it is wide: about a face in a group photo. */
const FACE_WIDTH = 1 / 8;
const FACE_TALL = 1.3;

type Hidden = { data: Uint8ClampedArray; covered: number };
const pixels = (data: Uint8ClampedArray, width: number, height: number) => new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height);

export function mount({ root, host, engine }: FrameContext): void {
  let bitmap: ImageBitmap | null = null;
  /** Size of the saved picture, in dots. */
  let W = 0;
  let H = 0;
  let shrunk = false;
  let fileName = 'picture';
  let outMime = 'image/png';
  // Blur is what most people want for faces and photos. Black out is one tap away, and the tool says to use it for writing.
  let style: Style = 'blur';
  let shape: Shape = 'box';
  let base: ImageData | null = null;
  let run = 0;
  let resultUrl = '';
  /** The boxes as they were before each change, for Undo. */
  let history: LayerBox[][] = [];
  let lastKey = '';
  let lastBoxes: LayerBox[] = [];
  /** On a phone: what the slim line holds for a while (Find faces, the warning), and the file Save made. */
  let sub: '' | 'faces' | 'warn' = '';
  let subTimer = 0;
  let made: { bytes: Uint8Array } | null = null;
  /** On a phone: the file for the boxes as they are, made a moment after they stop changing. */
  let prepared: { key: string; bytes: Uint8Array } | null = null;
  let prepareTimer = 0;
  /** The boxes the file could not be made for: not tried again in the background. */
  let failedKey = '';
  /** Save was pressed before the file was made: the bar says Preparing, then offers a bright Download. */
  let preparing = false;
  let awaiting = false;
  let savedOnce = false;

  const canvas = h('canvas', { class: 'hidecanvas', role: 'img', 'aria-label': t('Your picture, with the covered parts') });
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const layer = createBoxLayer({
    onChange: () => refresh(),
    onEmpty: () => addButton.focus(),
    shape: () => shape,
    // With Oval chosen, a tap puts an oval the size of a face where the finger or the mouse was. It does not look for faces itself.
    onTap: (x, y) => {
      if (shape !== 'oval') return null;
      const w = Math.max(1, Math.min(W, H) * FACE_WIDTH);
      const h = Math.min(H, w * FACE_TALL);
      return { x: x - w / 2, y: y - h / 2, w, h, shape: 'oval' };
    },
  });
  const boxes = (): Box[] => layer.boxes;
  // "Find faces" (packages/face-finder/src/ui.ts). Each face found becomes an oval, an ordinary box. After a search, a tap places an oval.
  const faces = createFaceFinder({
    host,
    picture: () => (bitmap ? { bitmap, width: W, height: H } : null),
    boxes,
    // On a phone the answer is a few words in the slim line, which open to the whole of it.
    brief: phoneWindow,
    add: (found) => {
      setShape('oval');
      if (!found.length) return;
      layer.reset(W, H, [...layer.boxes, ...found]);
      refresh();
    },
  });
  const stage = h('div', { class: 'hidestage pe__stage' }, canvas, layer.element);
  const status = h('p', { class: 'hidestatus', role: 'status', 'aria-live': 'polite' });
  const notes = h('div', { class: 'hidenotes' });
  const problems = h('div', { class: 'hidenotes' });

  const shapeButtons = SHAPES.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === shape), onclick: () => setShape(value) }, t(label)));
  const hint = h('p', { class: 'hidehint' });
  const styleButtons = STYLES.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === style), onclick: () => setStyle(value) }, t(label)));
  const addButton = button(t('Add a box'), { kind: 'secondary', size: 'sm', icon: 'plus', onClick: () => layer.add() });
  const removeButton = button(t('Remove box'), { kind: 'quiet', size: 'sm', icon: 'trash', onClick: () => layer.removeSelected() });
  const clearButton = button(t('Remove all'), { kind: 'quiet', size: 'sm', icon: 'clear', onClick: () => layer.clear() });
  const goButton = button(t('Hide these parts'), { kind: 'primary', size: 'lg', icon: 'check-small', onClick: produce });
  const otherButton = button(t('Choose another picture'), { kind: 'quiet', size: 'lg', onClick: reset });

  const zone = dropZone({
    title: t('Drop a picture here'),
    touchTitle: t('Choose a picture'),
    hint: t('A screenshot or a photo. Cover names, numbers and faces before you share it.'),
    buttonLabel: t('Choose a picture'),
    icon: 'image',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => loadFile(files[0] ?? rejected[0]),
  });
  const editor = h(
    'div',
    { class: 'hideeditor', hidden: true },
    h('div', { class: 'toolbar' }, h('div', { class: 'segmented', role: 'group', 'aria-label': t('How to cover') }, ...styleButtons), h('div', { class: 'segmented', role: 'group', 'aria-label': t('Shape of the next box') }, ...shapeButtons), h('span', { class: 'toolbar__gap' }), addButton, removeButton, clearButton),
    faces.element,
    hint,
    stage,
    status,
    notes,
    h('div', { class: 'hideactions' }, goButton, otherButton),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  const done = h('div', { class: 'hidedone', hidden: true });
  // ---------- the phone editor ----------
  const pe = createPhoneEditor({ name: t('Blur'), root, onBack: () => (made ? leaveSaving() : reset()), onSave: () => void phoneSave(), onChange: () => renderPhone(), undo: undoBoxes });
  // Two fingers zoom and move the picture; one finger still draws and moves the boxes.
  const zoom = createStageZoom({
    view: pe.view,
    stage,
    most: () => 6,
    cancel: (pointerId) => layer.element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId })),
    freeToMove: () => false,
    label: (n) => t('Zoomed to {n}%. Show the whole picture', { n }),
    enabled: phoneWindow,
  });
  pe.view.append(zoom.button);
  const facesStart = h('p', { class: 'studio__slimtext studio__facesstart', text: t('Starting the face finder…') });
  const view = h('section', { class: 'work hidework', 'aria-label': t('Blur Image') }, problems, zone, editor, done, pe.element);
  root.append(view);
  acceptDrops(view, manifest.accepts, (files, rejected) => loadFile(files[0] ?? rejected[0]));
  host.onFiles((files) => loadFile(files[0]));
  host.primary(null);

  function show(mode: 'empty' | 'edit' | 'done') {
    zone.hidden = mode !== 'empty';
    editor.hidden = mode !== 'edit';
    done.hidden = mode !== 'done';
    host.busy(mode !== 'empty');
    placeStage();
  }

  /** On a phone with a picture, the picture is in the phone editor; on a computer, in the page as before. */
  function placeStage() {
    const phone = phoneWindow() && !editor.hidden;
    if (phone && stage.parentElement !== pe.view) pe.view.prepend(stage);
    if (!phone && stage.parentElement !== editor) editor.insertBefore(stage, status);
    if (!phone && faces.element.parentElement !== editor) editor.insertBefore(faces.element, hint);
    if (!phone) zoom.reset();
    pe.show(phone);
    if (phone) renderPhone();
  }
  matchMedia('(min-width: 64rem)').addEventListener('change', () => placeStage());

  /** The phone's bar and line. */
  function renderPhone() {
    if (pe.element.hidden) return;
    const n = boxes().length;
    pe.setUndo(history.length > 0);
    if (made || preparing) {
      const file = made;
      pe.bar([
        { id: 'save-back', label: t('Back'), aria: t('Change the boxes'), icon: 'back', run: leaveSaving },
        { id: 'download', label: savedOnce ? t('Download again') : t('Download'), icon: 'download', primary: awaiting, disabled: !file, run: () => { if (file) host.save(fileName, file.bytes, outMime); savedOnce = true; awaiting = false; renderPhone(); } },
        ...(host.canShare ? [{ id: 'share', label: t('Share'), icon: 'share' as const, disabled: !file, run: () => file && host.share(fileName, file.bytes, outMime) }] : []),
      ], t('Save'));
      pe.words(file ? `${fileName} · ${W} × ${H} · ${formatBytes(file.bytes.length)}` : t('Preparing…'));
      pe.setSave(false);
      return;
    }
    pe.setSave(n > 0, !!prepared && prepared.key === boxesKey());
    pe.bar([
      { id: 'faces', label: t('Faces'), aria: t('Find faces'), icon: 'faces', run: findFaces },
      ...STYLES.map(([value, label]): Entry => ({ id: `style-${value}`, label: value === 'pixelate' ? t('Pixels') : t(label), aria: value === 'pixelate' ? t('Pixelate') : undefined, icon: value === 'black' ? 'black-box' : value === 'blur' ? 'blur' : 'pages', pressed: style === value, run: () => setStyle(value) })),
      ...SHAPES.map(([value, label]): Entry => ({ id: value === 'box' ? 'rectangle' : 'oval', label: t(label), icon: value === 'box' ? 'rectangle' : 'oval', pressed: shape === value, run: () => setShape(value) })),
      { id: 'add', label: t('Add'), aria: t('Add a box'), icon: 'plus', run: () => layer.add() },
      { id: 'remove', label: t('Remove'), aria: t('Remove box'), icon: 'trash', disabled: layer.selected < 0, run: () => layer.removeSelected() },
      { id: 'clear', label: t('Remove all'), icon: 'clear', disabled: n === 0, run: () => layer.clear() },
    ], t('How to cover'));
    if (sub === 'faces') pe.line('faces', () => [facesStart, faces.element]);
    else if (sub === 'warn') pe.words(t('For writing and numbers, use Black out. Blurred or pixelated writing can sometimes be guessed.'));
    else pe.line('');
  }

  /** A line for a while, then the picture has the room again. */
  function forAWhile(next: '' | 'faces' | 'warn', ms: number) {
    clearTimeout(subTimer);
    sub = next;
    renderPhone();
    if (next)
      subTimer = setTimeout(() => {
        if (sub === next) {
          sub = '';
          renderPhone();
        }
      }, ms) as unknown as number;
  }
  function findFaces() {
    forAWhile('faces', 0);
    clearTimeout(subTimer);
    faces.find();
  }
  // The answer stays a little while, longer when it is opened, then the picture has the room again.
  new MutationObserver(() => {
    if (faces.element.querySelector('.facefind__answer > *')) renderPhone();
    if (sub !== 'faces' || !faces.element.querySelector('.facefind__answer > *')) return;
    forAWhile('faces', faces.element.querySelector('[aria-expanded="true"]') ? 30_000 : 12_000);
  }).observe(faces.element, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });

  /** Undo: the boxes as they were before the last change. */
  function undoBoxes() {
    const previous = history.pop();
    if (!previous) return;
    lastBoxes = previous.map((b) => ({ ...b }));
    lastKey = JSON.stringify(previous);
    layer.reset(W, H, previous);
    refresh();
  }

  /** What the file is made from: the boxes and the way they cover. */
  const boxesKey = () => JSON.stringify([style, boxes().map((b) => [b.x, b.y, b.w, b.h, b.shape])]);
  /** Save on a phone: saved inside the press when the file is made; otherwise Preparing, then a bright Download. */
  async function phoneSave() {
    const key = boxesKey();
    if (prepared && prepared.key === key) {
      made = { bytes: prepared.bytes };
      host.save(fileName, made.bytes, outMime);
      savedOnce = true;
      awaiting = false;
      renderPhone();
      return;
    }
    preparing = true;
    awaiting = true;
    renderPhone();
    const bytes = await make();
    preparing = false;
    if (!bytes) awaiting = false;
    if (boxesKey() !== key) return renderPhone();
    made = bytes ? { bytes } : null;
    renderPhone();
  }
  /** On a phone, the file is made a moment after the boxes stop changing, so a press on Save saves it at once. */
  function prepareSoon() {
    clearTimeout(prepareTimer);
    prepared = null;
    if (pe.element.hidden || !boxes().length || preparing || boxesKey() === failedKey) return;
    prepareTimer = setTimeout(async () => {
      const key = boxesKey();
      if (pe.element.hidden || preparing || key === failedKey || !boxes().length) return;
      const bytes = await make();
      if (!bytes) failedKey = key;
      else if (boxesKey() === key) prepared = { key, bytes };
      renderPhone();
    }, 900) as unknown as number;
  }
  function leaveSaving() {
    made = null;
    preparing = false;
    awaiting = false;
    savedOnce = false;
    renderPhone();
  }

  function reset() {
    made = null;
    prepared = null;
    preparing = false;
    awaiting = false;
    savedOnce = false;
    failedKey = '';
    clearTimeout(prepareTimer);
    history = [];
    lastKey = '';
    lastBoxes = [];
    sub = '';
    bitmap?.close();
    bitmap = null;
    base = null;
    layer.reset(1, 1);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = '';
    done.replaceChildren();
    problems.replaceChildren();
    faces.reset();
    host.primary(null);
    show('empty');
    host.reveal();
  }

  async function loadFile(file: File | undefined) {
    if (!file) return;
    problems.replaceChildren();
    let opened: ImageBitmap;
    try {
      opened = await createImageBitmap(file);
    } catch {
      problems.replaceChildren(notice('error', t('"{name}" could not be opened as a picture. This tool takes JPG, PNG and WebP pictures.', { name: file.name })));
      return;
    }
    reset();
    bitmap = opened;
    const fit = Math.min(1, Math.sqrt(MAX_DOTS / (opened.width * opened.height)));
    W = Math.max(1, Math.floor(opened.width * fit));
    H = Math.max(1, Math.floor(opened.height * fit));
    shrunk = fit < 1;
    const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
    outMime = isJpeg ? 'image/jpeg' : 'image/png';
    const dot = file.name.lastIndexOf('.');
    fileName = cleanFileName(`${dot > 0 ? file.name.slice(0, dot) : file.name}-hidden.${isJpeg ? 'jpg' : 'png'}`, isJpeg ? 'picture-hidden.jpg' : 'picture-hidden.png');

    const scale = Math.min(1, PREVIEW_SIDE / Math.max(W, H));
    canvas.width = Math.max(1, Math.round(W * scale));
    canvas.height = Math.max(1, Math.round(H * scale));
    ctx.drawImage(opened, 0, 0, canvas.width, canvas.height);
    base = ctx.getImageData(0, 0, canvas.width, canvas.height);
    stage.style.setProperty('--ratio', (W / H).toFixed(4));
    // Shown no wider than its own dots, and no taller than about half a screen, so the page can still be scrolled past it.
    stage.style.maxWidth = `min(100%, ${canvas.width}px, calc(30rem * ${(W / H).toFixed(4)}))`;
    layer.reset(W, H);
    show('edit');
    refresh();
    host.reveal();
  }

  function setShape(next: Shape) {
    shape = next;
    shapeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(SHAPES[i][0] === shape)));
    showHint();
  }

  function showHint() {
    hint.textContent =
      shape === 'oval'
        ? host.touch
          ? t('Tap a face to put an oval on it, or drag a finger across a part. Drag an oval to move it, or its corner to resize it.')
          : t('Click a face to put an oval on it, or drag across a part. Drag an oval to move it, or its corner to resize it.')
        : host.touch
          ? t('Drag a finger across the picture to cover a part. Drag a box to move it, or its corner to resize it.')
          : t('Drag across the picture to cover a part. Drag a box to move it, or its corner to resize it.');
  }
  showHint();

  function setStyle(next: Style) {
    // On a phone the warning about blurred writing shows once, for a few seconds, when Blur or Pixelate is chosen.
    if (next !== 'black' && next !== style && !pe.element.hidden) forAWhile('warn', 7000);
    style = next;
    styleButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(STYLES[i][0] === style)));
    refresh();
  }

  /** Redraws the boxes, the words and the picture after any change. */
  function refresh() {
    const n = boxes().length;
    // Each change to the boxes can be undone. Choosing a box is not a change.
    const key = JSON.stringify(boxes().map((b) => [b.x, b.y, b.w, b.h, b.shape]));
    if (key !== lastKey) {
      if (lastKey) history.push(lastBoxes);
      if (history.length > 100) history.shift();
      lastKey = key;
      lastBoxes = layer.boxes.map((b) => ({ ...b }));
    }
    // Any change: the file made before is out of date. On a phone the new one is made in the background.
    if (made) {
      made = null;
      awaiting = false;
      savedOnce = false;
    }
    prepareSoon();
    status.textContent = n ? t('{parts} covered.', { parts: plural(n, 'part') }) : t('Nothing is covered yet. Drag across the picture, or press Add a box.');
    removeButton.disabled = layer.selected < 0;
    clearButton.disabled = n === 0;
    goButton.disabled = n === 0;
    goButton.querySelector('span')!.textContent = n > 1 ? t('Hide these {n} parts', { n }) : t('Hide this part');
    const list: HTMLElement[] = [];
    if (style !== 'black') list.push(notice('warn', t('For writing and numbers, use Black out. Blurred or pixelated writing can sometimes be guessed.')));
    // A phone shows nothing about a very large picture: the size it is saved at is on the Save bar's line.
    if (shrunk && pe.element.hidden) list.push(notice('info', t('This picture is very large. The copy is saved at {size}.', { size: `${W} × ${H}` })));
    notes.replaceChildren(...list);
    host.primary({ label: goButton.textContent ?? t('Hide'), enabled: n > 0, run: produce, element: goButton });
    void drawPreview();
    renderPhone();
  }

  async function drawPreview() {
    if (!base) return;
    const mine = ++run;
    if (!boxes().length) {
      ctx.putImageData(base, 0, 0);
      return;
    }
    const scale = canvas.width / W;
    const copy = new Uint8ClampedArray(base.data);
    try {
      const result = await engine.call<Hidden>('hide', { data: copy, width: canvas.width, height: canvas.height, boxes: boxes().map((b) => ({ x: b.x * scale, y: b.y * scale, w: b.w * scale, h: b.h * scale, shape: b.shape })), style, minCell: Math.max(2, 16 * scale) }, { transfer: [copy.buffer] });
      if (mine === run && base) ctx.putImageData(pixels(result.data, canvas.width, canvas.height), 0, 0);
    } catch (error) {
      if (mine === run) problems.replaceChildren(notice('error', messageOf(error)));
    }
  }

  // ---------- the result ----------

  async function produce() {
    const bytes = await make();
    if (bytes) showResult(bytes, new Blob([bytes as BlobPart], { type: outMime }));
  }

  /** The picture at its saved size with the parts covered, written as a file. Null when there is nothing or it failed. */
  async function make(): Promise<Uint8Array | null> {
    if (!bitmap || !boxes().length) return null;
    working(goButton, true);
    host.primary(null);
    problems.replaceChildren();
    try {
      const full = document.createElement('canvas');
      full.width = W;
      full.height = H;
      const fullCtx = full.getContext('2d', { willReadFrequently: true })!;
      fullCtx.drawImage(bitmap, 0, 0, W, H);
      const image = fullCtx.getImageData(0, 0, W, H);
      const result = await engine.call<Hidden>('hide', { data: image.data, width: W, height: H, boxes: boxes().map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, shape: b.shape })), style }, { transfer: [image.data.buffer] });
      fullCtx.putImageData(pixels(result.data, W, H), 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => full.toBlob(resolve, outMime, 0.92));
      full.width = 0;
      full.height = 0;
      if (!blob) throw new Error(t('The browser could not write the picture. Try a smaller one.'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      working(goButton, false);
      return bytes;
    } catch (error) {
      working(goButton, false);
      problems.replaceChildren(notice('error', messageOf(error)));
      if (!pe.element.hidden) pe.words(messageOf(error));
      refresh();
      return null;
    }
  }

  function showResult(bytes: Uint8Array, blob: Blob) {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    const save = () => host.save(fileName, bytes, outMime);
    const card = resultCard({
      title: t('Your picture is ready'),
      meta: `${fileName} · ${W} × ${H}`,
      size: { after: bytes.length },
      canShare: host.canShare,
      onDownload: save,
      onShare: () => host.share(fileName, bytes, outMime),
      againLabel: t('Choose another picture'),
      onAgain: reset,
    });
    const back = button(t('Change the boxes'), { kind: 'quiet', size: 'lg', icon: 'back', onClick: () => { show('edit'); refresh(); host.reveal(); } });
    card.element.querySelector('.result__actions')!.append(back);
    // The finished picture first, so it is what a phone shows on arrival; then its size and the buttons.
    done.replaceChildren(
      h('img', { class: 'hidedone__picture', src: resultUrl, alt: t('The picture with the covered parts'), decoding: 'async' }),
      card.element,
      h('p', {
        class: 'hidedone__note',
        text:
          boxes().length === 1
            ? t('1 part was replaced in the picture itself. What was under it is not in this copy. Hidden details such as the place and time of a photo are not in it either.')
            : t('{parts} were replaced in the picture itself. What was under them is not in this copy. Hidden details such as the place and time of a photo are not in it either.', { parts: plural(boxes().length, 'part') }),
      }),
    );
    show('done');
    host.primary({ label: t('Download'), enabled: true, run: save, element: card.downloadButton });
    host.reveal();
    card.downloadButton.focus();
  }
}
