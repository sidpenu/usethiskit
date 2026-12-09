// SPDX-License-Identifier: AGPL-3.0-or-later
// Blur Image's screen. The person draws boxes over the parts to hide, sees the
// result on the picture at once, and saves a copy in which those parts are replaced.
// The browser opens and writes the picture file. The pixels are changed in the worker (core.ts).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, h, icon, messageOf, notice, plural, resultCard, working } from '@usethiskit/tool-sdk/ui';
import { createBoxLayer } from '@usethiskit/tool-sdk/boxlayer';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';
import type { Box, Style } from './core.ts';
import { createFaceFinder } from '@usethiskit/face-finder/ui';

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
    add: (found) => {
      setShape('oval');
      if (!found.length) return;
      layer.reset(W, H, [...layer.boxes, ...found]);
      refresh();
    },
  });
  const stage = h('div', { class: 'hidestage' }, canvas, layer.element);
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
  const view = h('section', { class: 'work hidework', 'aria-label': t('Blur Image') }, problems, zone, editor, done);
  root.append(view);
  acceptDrops(view, manifest.accepts, (files, rejected) => loadFile(files[0] ?? rejected[0]));
  host.onFiles((files) => loadFile(files[0]));
  host.primary(null);

  function show(mode: 'empty' | 'edit' | 'done') {
    zone.hidden = mode !== 'empty';
    editor.hidden = mode !== 'edit';
    done.hidden = mode !== 'done';
    host.busy(mode !== 'empty');
  }

  function reset() {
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
    style = next;
    styleButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(STYLES[i][0] === style)));
    refresh();
  }

  /** Redraws the boxes, the words and the picture after any change. */
  function refresh() {
    const n = boxes().length;
    status.textContent = n ? t('{parts} covered.', { parts: plural(n, 'part') }) : t('Nothing is covered yet. Drag across the picture, or press Add a box.');
    removeButton.disabled = layer.selected < 0;
    clearButton.disabled = n === 0;
    goButton.disabled = n === 0;
    goButton.querySelector('span')!.textContent = n > 1 ? t('Hide these {n} parts', { n }) : t('Hide this part');
    const list: HTMLElement[] = [];
    if (style !== 'black') list.push(notice('warn', t('For writing and numbers, use Black out. Blurred or pixelated writing can sometimes be guessed.')));
    if (shrunk) list.push(notice('info', t('This picture is very large. The copy is saved at {size}.', { size: `${W} × ${H}` })));
    notes.replaceChildren(...list);
    host.primary({ label: goButton.textContent ?? t('Hide'), enabled: n > 0, run: produce, element: goButton });
    void drawPreview();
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
    if (!bitmap || !boxes().length) return;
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
      showResult(bytes, blob);
    } catch (error) {
      working(goButton, false);
      problems.replaceChildren(notice('error', messageOf(error)));
      refresh();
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
