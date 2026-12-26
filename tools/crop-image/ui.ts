// SPDX-License-Identifier: AGPL-3.0-or-later
// Crop Image's screen: one job. The picture opens with a frame on it. The person drags the frame or its corners,
// free or held to a shape, and saves the part inside. The frame is Image Studio's own (the tool SDK's cropbox.ts,
// with the arithmetic of cropmath.ts), so the two tools crop in exactly the same way. The browser opens the picture,
// copies the part in the frame dot for dot and writes the new file, so a saved file carries no hidden details.
//
// On a computer the picture is on the left and the shapes and the button beside it. On a phone, once a picture is
// chosen, the shared phone editor (phoneeditor.ts): the picture fills the screen with the frame on it, one bar of
// shapes at the bottom, and Save, which makes the file and shows the ways to save it. Plain DOM, no framework (docs/ARCHITECTURE.md#no-framework).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, formatBytes, h, icon, messageOf, notice, resultCard, working } from '@usethiskit/tool-sdk/ui';
import { drawable, type Size } from '@usethiskit/tool-sdk/imagemath';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';
import { createCropBox } from '@usethiskit/tool-sdk/cropbox';
import { createPhoneEditor, phoneWindow, type Entry } from '@usethiskit/tool-sdk/phoneeditor';
import { createStageZoom } from '@usethiskit/tool-sdk/stagezoom';
import { croppedName, ENDING, isWhole, kindOf, roomFor, SHAPES, sourcePart, type Kind } from './shapes.ts';

/** The longest side of the picture as it is drawn on the screen. The saved part is cut from the picture itself. */
const PREVIEW_SIDE = 1600;
/** How good a JPG or a WebP is written: high, so cropping costs next to nothing. A PNG keeps every dot. */
const QUALITY = 0.92;
const sizeText = (s: Size) => `${s.width} × ${s.height}`;

export function mount({ root, host }: FrameContext): void {
  let bitmap: ImageBitmap | null = null;
  /** The picture as it was opened, and the size it is cropped at: its own, or less when it is very large. */
  let opened: Size = { width: 1, height: 1 };
  let full: Size = { width: 1, height: 1 };
  let name = 'picture';
  let kind: Kind = 'image/jpeg';
  let shape = SHAPES[0];
  let resultUrl = '';
  /** On a phone: the file Save made, while the Save bar shows. */
  let made: { bytes: Uint8Array; real: Kind; size: Size; fileName: string } | null = null;
  /** On a phone: the file for the frame as it is, made a moment after the frame stops (key: the frame). */
  let prepared: { key: string; bytes: Uint8Array; real: Kind; size: Size; fileName: string } | null = null;
  let prepareTimer = 0;
  /** The frame the file could not be made for: not tried again in the background. */
  let failedKey = '';
  /** Save was pressed before the file was made: the bar says Preparing, then offers a bright Download. */
  let preparing = false;
  let awaiting = false;
  let savedOnce = false;

  const canvas = h('canvas', { class: 'cropcanvas', role: 'img', 'aria-label': t('Your picture, with the frame on the part to keep') });
  const cropbox = createCropBox(() => refresh());
  const stage = h('div', { class: 'cropstage pe__stage' }, canvas, cropbox.element);
  const view = h('div', { class: 'cropview' }, stage);
  const status = h('p', { class: 'cropstatus', role: 'status', 'aria-live': 'polite' });
  const hint = h('p', { class: 'crophint', text: host.touch ? t('Drag the frame to move it, or a corner to resize it.') : t('Drag the frame to move it, or a corner to resize it. The arrow keys move it too.') });
  const notes = h('div', { class: 'cropnotes' });
  const problems = h('div', { class: 'cropnotes' });

  // Each shape is a small drawing of itself over its name, so the row reads at a glance and fits a phone.
  const shapeButtons = SHAPES.map((s) => {
    const art = h('span', { class: 'cropshape__art', 'aria-hidden': 'true' }, s.ratio ? drawing(s.ratio) : icon('crop', 22));
    return h('button', { class: 'cropshape', type: 'button', 'aria-pressed': String(s === shape), dataset: { shape: s.id }, onclick: () => setShape(s.id) }, art, h('span', { class: 'cropshape__name', text: s.ratio ? s.label : t(s.label) }));
  });
  const shapes = h('div', { class: 'cropshapes', role: 'group', 'aria-label': t('Shape of the frame') }, ...shapeButtons);

  const goButton = button(t('Crop picture'), { kind: 'primary', size: 'lg', icon: 'crop', onClick: produce });
  const wholeButton = button(t('Whole picture'), { kind: 'quiet', size: 'sm', icon: 'start-over', onClick: () => setShape(shape.id) });
  const otherButton = button(t('Choose another picture'), { kind: 'quiet', size: 'lg', onClick: reset });

  const zone = dropZone({
    title: t('Drop a picture here'),
    touchTitle: t('Choose a picture'),
    hint: t('A JPG, PNG or WebP picture. Drag a frame over the part to keep, then save just that part.'),
    buttonLabel: t('Choose a picture'),
    icon: 'crop',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => loadFile(files[0] ?? rejected[0]),
  });
  const side = h(
    'div',
    { class: 'cropside' },
    h('div', { class: 'cropchoice' }, h('h2', { class: 'cropchoice__name', text: t('Shape') }), shapes),
    h('div', { class: 'cropline' }, status, wholeButton),
    hint,
    notes,
    h('div', { class: 'cropactions' }, goButton, otherButton),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  const editor = h('div', { class: 'cropeditor', hidden: true }, view, side);
  const done = h('div', { class: 'cropdone', hidden: true });
  // ---------- the phone editor ----------
  const pe = createPhoneEditor({ name: t('Crop'), root, onBack: () => (made ? leaveSaving() : reset()), onSave: () => void phoneSave(), onChange: () => renderPhone() });
  // Two fingers zoom and move the picture; one finger still moves the frame and its corners.
  const zoom = createStageZoom({
    view: pe.view,
    stage,
    most: () => 4,
    cancel: (pointerId) => cropbox.element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId })),
    freeToMove: () => false,
    label: (n) => t('Zoomed to {n}%. Show the whole picture', { n }),
    enabled: phoneWindow,
  });
  pe.view.append(zoom.button);
  const work = h('section', { class: 'work cropwork', 'aria-label': t('Crop Image') }, problems, zone, editor, done, pe.element);
  root.append(work);
  acceptDrops(work, manifest.accepts, (files, rejected) => loadFile(files[0] ?? rejected[0]));
  host.onFiles((files) => loadFile(files[0]));
  host.primary(null);

  /** A small rectangle of a shape, as wide or as tall as its box allows. */
  function drawing(ratio: number): HTMLElement {
    const box = h('span', { class: 'cropshape__box' });
    // CSSOM, not style attributes: the frame's policy blocks those (docs/SECURITY-MODEL.md).
    box.style.aspectRatio = String(ratio);
    if (ratio < 1.1) box.style.width = `${Math.max(0.55, ratio) * 1.375}rem`;
    return box;
  }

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
    if (!phone && stage.parentElement !== view) view.append(stage);
    if (!phone) zoom.reset();
    pe.show(phone);
    if (phone) renderPhone();
  }
  matchMedia('(min-width: 64rem)').addEventListener('change', () => placeStage());

  /** The phone's bar and line: the shapes; after Save, the ways to save. */
  function renderPhone() {
    if (pe.element.hidden) return;
    if (made || preparing) {
      const file = made;
      pe.bar([
        { id: 'save-back', label: t('Back'), aria: t('Change the crop'), icon: 'back', run: leaveSaving },
        { id: 'download', label: savedOnce ? t('Download again') : t('Download'), icon: 'download', primary: awaiting, disabled: !file, run: () => { if (file) host.save(file.fileName, file.bytes, file.real); savedOnce = true; awaiting = false; renderPhone(); } },
        ...(host.canShare ? [{ id: 'share', label: t('Share'), icon: 'share' as const, disabled: !file, run: () => file && host.share(file.fileName, file.bytes, file.real) }] : []),
      ], t('Save'));
      pe.words(file ? `${file.fileName} · ${sizeText(file.size)} · ${formatBytes(file.bytes.length)}` : t('Preparing…'));
      pe.setSave(false);
      return;
    }
    pe.bar(SHAPES.map((s): Entry => ({ id: `shape-${s.id}`, label: s.ratio ? s.label : t(s.label), shape: s.ratio ?? undefined, icon: s.ratio ? undefined : 'crop', pressed: s === shape, run: () => setShape(s.id) })), t('Shape of the frame'));
    pe.line('');
    pe.setSave(!isWhole(cropbox.rect(), full), !!prepared && prepared.key === frameKey());
  }

  /** Save on a phone: the part in the frame is made into a file, and the Save bar shows. */
  /** What the file is made from: the frame on the picture. */
  const frameKey = () => `${name}:${JSON.stringify(cropbox.rect())}`;
  async function makeFile() {
    const out = await make();
    return out && { bytes: out.bytes, real: out.real, size: out.size, fileName: cleanFileName(croppedName(name, out.real), `picture-cropped.${ENDING[out.real]}`) };
  }
  /** Save on a phone: saved inside the press when the file is made; otherwise Preparing, then a bright Download. */
  async function phoneSave() {
    const key = frameKey();
    if (prepared && prepared.key === key) {
      made = prepared;
      host.save(made.fileName, made.bytes, made.real);
      savedOnce = true;
      awaiting = false;
      renderPhone();
      return;
    }
    preparing = true;
    awaiting = true;
    renderPhone();
    const file = await makeFile();
    preparing = false;
    if (frameKey() !== key) return renderPhone();
    made = file;
    renderPhone();
  }
  /** On a phone, the file is made a moment after the frame stops, so a press on Save saves it at once. */
  function prepareSoon() {
    clearTimeout(prepareTimer);
    prepared = null;
    if (pe.element.hidden || preparing || isWhole(cropbox.rect(), full) || frameKey() === failedKey) return;
    prepareTimer = setTimeout(async () => {
      const key = frameKey();
      if (pe.element.hidden || preparing || key === failedKey) return;
      const file = await makeFile();
      if (!file) failedKey = key;
      else if (frameKey() === key) prepared = { key, ...file };
      renderPhone();
    }, 600) as unknown as number;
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
    failedKey = '';
    clearTimeout(prepareTimer);
    bitmap?.close();
    bitmap = null;
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = '';
    done.replaceChildren();
    problems.replaceChildren();
    notes.replaceChildren();
    host.primary(null);
    show('empty');
    host.reveal();
  }

  async function loadFile(file: File | undefined) {
    if (!file) return;
    problems.replaceChildren();
    let picture: ImageBitmap;
    try {
      picture = await createImageBitmap(file);
    } catch {
      problems.replaceChildren(notice('error', t('"{name}" could not be opened as a picture. This tool takes JPG, PNG and WebP pictures.', { name: file.name })));
      return;
    }
    reset();
    bitmap = picture;
    opened = { width: picture.width, height: picture.height };
    full = drawable(opened);
    name = file.name;
    kind = kindOf(file.name, file.type);

    const scale = Math.min(1, PREVIEW_SIDE / Math.max(full.width, full.height));
    canvas.width = Math.max(1, Math.round(full.width * scale));
    canvas.height = Math.max(1, Math.round(full.height * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    stage.style.setProperty('--ratio', (full.width / full.height).toFixed(4));
    // A phone shows nothing about a very large picture: the size it is saved at is on the Save bar's line.
    notes.replaceChildren(...(full.width < opened.width && !phoneWindow() ? [notice('info', t('This picture is very large. It is cropped and saved from a copy of {size}.', { size: sizeText(full) }))] : []));
    show('edit');
    fit();
    // A new picture starts free, with the frame around all of it.
    setShape(SHAPES[0].id);
    host.reveal();
  }

  /** The picture as large as its place allows: the full width, up to a height that keeps the choices in view. */
  function fit() {
    const wide = matchMedia('(min-width: 60rem)').matches;
    const tall = roomFor(wide, innerWidth || 360, screen.availHeight || 0);
    // A small picture is drawn at up to three times its size, no more, so it stays sharp enough to place the frame.
    stage.style.maxWidth = `min(100%, ${Math.round(tall * (full.width / full.height))}px, ${Math.max(240, canvas.width * 3)}px)`;
  }
  matchMedia('(min-width: 60rem)').addEventListener('change', () => !editor.hidden && fit());

  /** Chooses a shape. The frame becomes the largest of that shape, in the middle; free, it is the whole picture. */
  function setShape(id: string) {
    shape = SHAPES.find((s) => s.id === id) ?? SHAPES[0];
    shapeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.shape === shape.id)));
    cropbox.reset(full, shape.ratio);
    refresh();
  }

  /** The words and the button after the frame moved or changed. */
  function refresh() {
    if (!bitmap) return;
    const r = cropbox.rect();
    const whole = isWhole(r, full);
    status.textContent = whole ? t('The frame is around the whole picture. Drag a corner inward, or choose a shape.') : t('The part in the frame: {size}.', { size: sizeText(r) });
    // Back to the largest frame of the shape. Nothing to go back to while the frame is still that one.
    const start = cropbox.whole() || (shape.ratio !== null && largest(r));
    wholeButton.hidden = !!start;
    wholeButton.querySelector('span')!.textContent = shape.ratio ? t('Largest frame') : t('Whole picture');
    goButton.disabled = whole;
    host.primary({ label: t('Crop picture'), enabled: !whole, run: produce, element: goButton });
    made = null;
    preparing = false;
    awaiting = false;
    savedOnce = false;
    prepareSoon();
    renderPhone();
  }

  /** True when a frame of a fixed shape is as large as the picture lets it be. */
  const largest = (r: { width: number; height: number }) => r.width === full.width || r.height === full.height;

  // ---------- the result ----------

  async function produce() {
    const out = await make();
    if (out) showResult(out.bytes, out.blob, out.real, out.size);
  }

  /** Cuts the part in the frame out of the picture and writes it. Null when there is nothing to make, or it failed. */
  async function make(): Promise<{ bytes: Uint8Array; blob: Blob; real: Kind; size: Size } | null> {
    if (!bitmap) return null;
    const r = cropbox.rect();
    if (isWhole(r, full)) return null;
    working(goButton, true);
    host.primary(null);
    problems.replaceChildren();
    const out = document.createElement('canvas');
    try {
      const from = sourcePart(r, full, opened);
      out.width = r.width;
      out.height = r.height;
      const ctx = out.getContext('2d')!;
      // A JPG has no see-through parts. Nothing is see-through in a JPG that was opened, but white is the safe ground.
      if (kind === 'image/jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, out.width, out.height);
      }
      // Dot for dot when the picture was not made smaller: nothing is smoothed.
      ctx.imageSmoothingEnabled = full.width !== opened.width;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, from.x, from.y, from.width, from.height, 0, 0, out.width, out.height);
      const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, kind, kind === 'image/png' ? undefined : QUALITY));
      if (!blob) throw new Error(t('The browser could not write the picture. Try a smaller one.'));
      // A browser that cannot write WebP writes a PNG. The file is named for what it really is.
      const real = (ENDING[blob.type as Kind] ? blob.type : 'image/png') as Kind;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      working(goButton, false);
      return { bytes, blob, real, size: { width: r.width, height: r.height } };
    } catch (error) {
      working(goButton, false);
      problems.replaceChildren(notice('error', messageOf(error)));
      if (!pe.element.hidden) pe.words(messageOf(error));
      refresh();
      return null;
    } finally {
      out.width = 0;
      out.height = 0;
    }
  }

  function showResult(bytes: Uint8Array, blob: Blob, real: Kind, size: Size) {
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    const fileName = cleanFileName(croppedName(name, real), `picture-cropped.${ENDING[real]}`);
    const save = () => host.save(fileName, bytes, real);
    const card = resultCard({
      title: t('Your cropped picture is ready'),
      meta: `${fileName} · ${sizeText(size)}`,
      size: { after: bytes.length },
      canShare: host.canShare,
      onDownload: save,
      onShare: () => host.share(fileName, bytes, real),
      againLabel: t('Choose another picture'),
      onAgain: reset,
    });
    const back = button(t('Change the crop'), { kind: 'quiet', size: 'lg', icon: 'back', onClick: () => { show('edit'); refresh(); host.reveal(); } });
    card.element.querySelector('.result__actions')!.append(back);
    const said: HTMLElement[] = [];
    if (real !== kind) said.push(notice('info', t('This browser cannot write WebP, so the picture was saved as PNG.')));
    // The finished picture first, so it is what a phone shows on arrival; then its size and the buttons.
    done.replaceChildren(
      h('img', { class: 'cropdone__picture', src: resultUrl, alt: t('The part of the picture that was kept'), decoding: 'async' }),
      card.element,
      ...said,
      h('p', { class: 'cropdone__note', text: t('Only the part inside the frame is in this file. The rest of the picture is not in it, and neither are hidden details such as the place and time of a photo.') }),
    );
    show('done');
    host.primary({ label: t('Download'), enabled: true, run: save, element: card.downloadButton });
    host.reveal();
    card.downloadButton.focus();
  }
}
