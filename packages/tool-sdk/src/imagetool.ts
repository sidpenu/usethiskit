// SPDX-License-Identifier: AGPL-3.0-or-later
// The screen shared by Resize Image, Compress Image, HEIC to JPG and Convert Image. Pictures are opened and written by the
// browser itself, so no outside code touches them. The one exception is HEIC to JPG, whose photos most
// browsers cannot open: it hands in its own way to open a file (`open`), which runs in its worker.
// The sizes come from imagemath.ts. On a phone, once a picture is chosen, the shared phone editor (phoneeditor.ts):
// the picture, "2 of 5", one bar of the tool's options, a slim line where a number or a slider is needed, and Save.
// Plain DOM, like every tool screen (docs/ARCHITECTURE.md#no-framework).

import type { FrameContext } from './frame.ts';
import { HEIC, HEIF, matchesKind, type FileKind } from './manifest.ts';
import { ToolError } from './protocol.ts';
import { acceptDrops, button, cleanFileName, dropZone, fileInput, h, icon, iconButton, notice, plural, sizeLine, type SizeLine } from './ui.ts';
import { zipStore } from './zip.ts';
import { drawable, fitLongest, qualityAt, qualityWords, scaleBy, type Size } from './imagemath.ts';
import { createCropFrame } from './cropframe.ts';
import { outputSize } from './cropmath.ts';
import { TEMPLATES, type Template } from './templates.ts';
import { t } from './i18n.ts';
import { formatBytes } from './ui.ts';
import { createPhoneEditor, phoneWindow, type Entry } from './phoneeditor.ts';

export interface ImageToolConfig {
  /** 'convert' saves each picture as another kind at its full size: a quality slider, and JPG or PNG. */
  mode: 'resize' | 'compress' | 'convert';
  name: string;
  accepts: FileKind[];
  dropHint: string;
  /** Opens a file the browser cannot open by itself. Left out, the browser opens it. */
  open?: (file: File) => Promise<ImageBitmap>;
  /** What to say about a file that was turned away. Left out, the sentence for JPG, PNG and WebP is used. */
  refused?: (name: string) => string;
  /** For 'convert': the kinds of picture offered, the first one chosen at the start. Left out: JPG and PNG. */
  kinds?: readonly PictureKind[];
  /** For 'convert': the name of the ZIP that holds several results. Left out: converted-photos.zip. */
  zipName?: string;
  /** The tool's short name, on the phone editor's top bar. Left out: `name`. */
  shortName?: string;
}

export type PictureKind = 'image/jpeg' | 'image/png' | 'image/webp';
const KIND_WORDS: Record<PictureKind, string> = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP' };


interface Item {
  file: File;
  bitmap: ImageBitmap | null;
  /** The file being opened. Kept, so that settings changed meanwhile do not open it a second time. */
  opening: Promise<ImageBitmap> | null;
  original: Size;
  out: { bytes: Uint8Array; mime: string; size: Size; name: string; url: string } | null;
  error: string;
  /** True when the result would not be smaller, so the original is the better file. */
  kept: boolean;
  /** True while the picture is being made again with new settings. */
  busy: boolean;
  /** The row's size: the new size, the saving, the old size (docs/DESIGN.md). */
  size: SizeLine;
  row: HTMLElement;
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** The kind of picture a file is, by its type or its ending. Anything else is treated as a JPG. */
const mimeOf = (file: File) => (file.type === 'image/png' || /\.png$/i.test(file.name) ? 'image/png' : file.type === 'image/webp' || /\.webp$/i.test(file.name) ? 'image/webp' : 'image/jpeg');
const baseName = (file: File) => {
  const dot = file.name.lastIndexOf('.');
  return dot > 0 ? file.name.slice(0, dot) : file.name;
};

export function mountImageTool({ root, host }: FrameContext, config: ImageToolConfig): void {
  const resize = config.mode === 'resize';
  const convert = config.mode === 'convert';
  const openFile = config.open ?? ((file: File) => createImageBitmap(file));
  const items: Item[] = [];
  let how: 'longest' | 'percent' = 'longest';
  let longest = 1920;
  let percent = 50;
  /** Where the Compress Image slider stands, from 0 (best quality) to 100 (smallest file). */
  let step = convert ? 10 : 50;
  let format: 'same' | 'image/jpeg' | 'image/webp' | 'image/png' = resize ? 'same' : 'image/jpeg';
  let run = 0;
  let timer = 0;

  const list = h('ul', { class: 'piclist', 'aria-label': t('Your pictures') });
  const problems = h('div', { class: 'picnotes' });
  // The total, large, right above the control that changes it, so a thumb on the slider does not hide it.
  const total = sizeLine('hero');
  const totalNote = h('p', { class: 'picsettings__hint picnote', hidden: true });
  // One picture is shown large above the settings, to judge it while they change.
  const preview = h('img', { class: 'picpreview', alt: '', decoding: 'async', hidden: true });
  const addInput = fileInput(config.accepts, true, addFiles);
  const allButton = button(t('Download all'), { kind: 'primary', size: 'lg', icon: 'download', onClick: downloadAll });
  /** Bring the settings on the page up to date. Set where the settings are drawn, just below, so declared first. */
  let sync: () => void = () => {};
  let setFormat: (kind: PictureKind) => void = () => {};
  const settings = h('div', { class: 'picsettings' }, h('div', { class: 'pictotal' }, total.element, totalNote), ...(resize ? resizeSettings() : compressSettings()));
  const zone = dropZone({
    title: t('Drop pictures here'),
    touchTitle: t('Choose pictures'),
    hint: config.dropHint,
    buttonLabel: t('Choose pictures'),
    icon: 'image',
    accepts: config.accepts,
    multiple: true,
    touch: host.touch,
    onFiles: addFiles,
  });
  const filled = h(
    'div',
    { class: 'picfilled', hidden: true },
    preview,
    settings,
    list,
    h('div', { class: 'picactions' }, allButton, button(t('Add more pictures'), { kind: 'secondary', icon: 'plus', onClick: () => addInput.click() }), button(t('Start again'), { kind: 'quiet', onClick: reset }), addInput),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Made on your device. Nothing was uploaded.')),
  );
  // ---------- a size from the list (Resize Image only) ----------
  // One picture at a time: a frame of the chosen shape is laid over it, and the part in the frame is
  // saved at exactly the chosen size, or smaller when the part has fewer dots. It is never made larger.

  let template: Template | null = null;
  let single: { file: File; bitmap: ImageBitmap } | null = null;
  let singleOut: { bytes: Uint8Array; mime: string; name: string } | null = null;
  let tplRun = 0;
  let tplTimer = 0;
  const crop = createCropFrame({ onChange: () => laterTemplate(), label: t('Your picture. The bright part inside the frame is what will be saved.') });
  const tplSize = sizeLine('hero');
  const tplStatus = h('p', { class: 'picstatus', role: 'status', 'aria-live': 'polite' });
  const tplDownload = button(t('Download'), { kind: 'primary', size: 'lg', icon: 'download', onClick: saveTemplate });
  const tplShare = host.canShare ? button(t('Share'), { kind: 'secondary', size: 'lg', icon: 'share', onClick: () => singleOut && host.share(singleOut.name, singleOut.bytes, singleOut.mime) }) : null;
  const tplEditor = h(
    'div',
    { class: 'picfilled pictemplate', hidden: true },
    crop.element,
    tplSize.element,
    tplStatus,
    crop.sizeControl,
    h('p', { class: 'picsettings__hint', text: host.touch ? t('Drag the frame to the part you want to keep. The slider makes it larger or smaller.') : t('Drag the frame to the part you want to keep. Drag its corner or use the slider to make it larger or smaller.') }),
    h('div', { class: 'picactions' }, tplDownload, tplShare, button(t('Choose another picture'), { kind: 'quiet', size: 'lg', onClick: resetSingle })),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Made on your device. Nothing was uploaded.')),
  );
  const chooser = resize ? templateChooser() : null;

  // ---------- the phone editor ----------
  /** The picture shown, of several. */
  let at = 0;
  /** A bar in place of the tool's own: the sizes for social media and screens (Resize), the quality line (Convert). */
  let phoneSub: '' | 'more' | 'quality' = '';
  /** Save was tapped: the bar holds the ways to save. */
  let saving = false;
  /** Save saved this file in its press, or is waiting for it to be made (then Download is the bright one to tap). */
  let savedOnce = false;
  let awaiting = false;
  /** A change waits to be made (a short pause): the file there is for the settings before it. */
  let pending = false;
  const pe = createPhoneEditor({
    name: config.shortName ?? config.name,
    root,
    onBack: () => (saving ? leaveSaving() : template ? (resetSingle(), chooseTemplate(null), reset()) : reset()),
    onSave: () => saveNow(),
    onChange: () => renderPhone(),
    menu: [
      { label: t('Add pictures'), icon: 'plus', run: () => addInput.click(), hidden: () => !!template },
      { label: t('Remove this picture'), icon: 'trash', run: () => items[at] && remove(items[at]), hidden: () => !!template || items.length < 2 },
      { label: t('Start again'), icon: 'start-over', run: () => (template ? (resetSingle(), chooseTemplate(null), reset()) : reset()) },
    ],
    pager: { prev: () => showAt(at - 1), next: () => showAt(at + 1) },
  });
  const phonePicture = h('img', { class: 'pe__picture', alt: '', decoding: 'async' });
  pe.view.prepend(phonePicture);
  const view = h('section', { class: 'work picwork', 'aria-label': config.name }, problems, zone, chooser, filled, resize ? tplEditor : null, pe.element);
  root.append(view);
  acceptDrops(filled, config.accepts, addFiles);
  if (resize) acceptDrops(tplEditor, config.accepts, addFiles);
  host.onFiles((files) => addFiles(files));
  host.primary(null);
  matchMedia('(min-width: 64rem)').addEventListener('change', () => refresh());

  function templateChooser(): HTMLElement {
    const select = h(
      'select',
      { class: 'pickselect', id: 'pic-template' },
      h('option', { value: 'custom', text: t('Custom size, for one picture or many') }),
      ...(['Social', 'Screens'] as const).map((group) =>
        h('optgroup', { label: t(group) }, ...TEMPLATES.filter((tpl) => tpl.group === group).map((tpl) => h('option', { value: tpl.id, text: `${t(tpl.label)}, ${tpl.width} × ${tpl.height}` }))),
      ),
    );
    select.addEventListener('change', () => chooseTemplate(TEMPLATES.find((tpl) => tpl.id === select.value) ?? null));
    return h('div', { class: 'picchooser' }, h('label', { class: 'picklabel', for: 'pic-template', text: t('Choose a size') }), select);
  }

  function chooseTemplate(next: Template | null) {
    template = next;
    problems.replaceChildren();
    if (next) {
      if (single) crop.setShape(next.width / next.height);
      else if (items.length) void loadSingle(items[0].file);
    } else {
      host.primary(null);
    }
    if (!next && single && !items.length) {
      // Back to Custom: the picture that was open comes along.
      addFiles([single.file]);
    }
    refresh();
    laterTemplate(0);
  }

  async function loadSingle(file: File) {
    let opened: ImageBitmap;
    try {
      opened = await createImageBitmap(file);
    } catch {
      problems.append(notice('error', t('"{name}" could not be opened as a picture. It takes JPG, PNG and WebP.', { name: file.name })));
      return;
    }
    if (!template) {
      opened.close();
      return;
    }
    single?.bitmap.close();
    single = { file, bitmap: opened };
    crop.show(opened, template.width / template.height);
    refresh();
    host.reveal();
  }

  function resetSingle() {
    tplRun++;
    single?.bitmap.close();
    single = null;
    singleOut = null;
    problems.replaceChildren();
    refresh();
    host.reveal();
  }

  function laterTemplate(pause = 200) {
    if (!template || !single) return;
    tplRun++;
    singleOut = null;
    tplSize.waiting();
    tplStatus.textContent = '';
    tplDownload.disabled = true;
    if (tplShare) tplShare.disabled = true;
    host.primary(null);
    clearTimeout(tplTimer);
    pending = true;
    tplTimer = setTimeout(() => {
      pending = false;
      void makeTemplate();
    }, pause) as unknown as number;
    renderPhone();
  }

  /** Cuts the part in the frame out of the full picture, at the template's size or smaller. */
  async function makeTemplate() {
    const mine = ++tplRun;
    if (!single || !template) return;
    const part = crop.crop();
    const wanted = { width: template.width, height: template.height };
    const { size, smaller } = outputSize(part, wanted);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d')!;
      const mime = mimeOf(single.file);
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, size.width, size.height);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(single.bitmap, part.x, part.y, part.width, part.height, 0, 0, size.width, size.height);
      const blob = await toBlob(canvas, mime, 0.92);
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) throw new Error(t('The browser could not write this picture.'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (mine !== tplRun) return;
      const realMime = EXT[blob.type] ? blob.type : mime;
      singleOut = { bytes, mime: realMime, name: cleanFileName(`${baseName(single.file)}-${template.id}-${size.width}x${size.height}.${EXT[realMime]}`, `picture.${EXT[realMime]}`) };
      tplSize.set(bytes.length, { extra: `${size.width} × ${size.height}` });
      // Advice only when it helps a decision: the part chosen is smaller than the size asked for.
      tplStatus.textContent = smaller
        ? t('The part in the frame has {have} dots, fewer than the {want} this size asks for. It will be saved at {size}, because a picture is never made larger.', { have: `${part.width} × ${part.height}`, want: `${wanted.width} × ${wanted.height}`, size: `${size.width} × ${size.height}` })
        : '';
      tplDownload.disabled = false;
      if (tplShare) tplShare.disabled = false;
      renderPhone();
      host.primary({ label: t('Download'), enabled: true, run: saveTemplate, element: tplDownload });
    } catch (error) {
      if (mine !== tplRun) return;
      tplSize.clear();
      tplStatus.textContent = error instanceof Error ? error.message : t('This picture could not be made.');
    }
  }

  function saveTemplate() {
    if (singleOut) host.save(singleOut.name, singleOut.bytes, singleOut.mime);
  }

  // ---------- settings ----------

  function later(pause = 250) {
    clearTimeout(timer);
    // A short pause, so that typing a number or sliding quickly does not start the work over and over.
    pending = true;
    timer = setTimeout(() => {
      pending = false;
      void redo();
    }, pause) as unknown as number;
    renderPhone();
  }

  // The phone sets the same settings as the page's controls do; the page's controls follow (sync).
  function setHow(next: 'longest' | 'percent') {
    how = next;
    sync();
    later();
    renderPhone();
  }
  function setNumber(v: number, draw = true) {
    if (how === 'longest') longest = Math.min(20000, v);
    else percent = Math.min(100, v);
    sync();
    later();
    if (draw) renderPhone();
  }
  function setStep(v: number) {
    step = v;
    sync();
    later(120);
  }

  function resizeSettings(): HTMLElement[] {
    const number = h('input', { class: 'picnumber', id: 'pic-number', type: 'number', inputMode: 'numeric', min: '1', max: '20000', value: String(longest) });
    const label = h('label', { class: 'picsettings__label', for: 'pic-number', text: t('Longest side, in dots') });
    const presets = h('div', { class: 'picsettings__row' });
    const describe = () => {
      label.textContent = how === 'longest' ? t('Longest side, in dots') : t('Percent of the original size');
      number.max = how === 'longest' ? '20000' : '100';
      number.value = String(how === 'longest' ? longest : percent);
      presets.replaceChildren(
        ...(how === 'longest' ? [640, 1080, 1920, 2560] : [75, 50, 25]).map((v) =>
          button(how === 'longest' ? String(v) : `${v}%`, { kind: 'secondary', size: 'sm', ariaLabel: how === 'longest' ? t('{n} dots', { n: v }) : t('{n} percent', { n: v }), onClick: () => { number.value = String(v); number.dispatchEvent(new Event('input')); } }),
        ),
      );
    };
    const modes = (['longest', 'percent'] as const).map((value) =>
      h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === how), onclick: () => { how = value; modes.forEach((b, i) => b.setAttribute('aria-pressed', String((['longest', 'percent'] as const)[i] === how))); describe(); later(); } }, value === 'longest' ? t('By size') : t('By percent')),
    );
    number.addEventListener('input', () => {
      const v = Math.round(Number(number.value));
      if (!(v >= 1)) return;
      if (how === 'longest') longest = Math.min(20000, v);
      else percent = Math.min(100, v);
      later();
    });
    // Tapping into the box selects the number in it, so typing replaces it.
    number.addEventListener('focus', () => number.select());
    describe();
    sync = () => {
      modes.forEach((b, i) => b.setAttribute('aria-pressed', String((['longest', 'percent'] as const)[i] === how)));
      describe();
    };
    return [h('div', { class: 'picsettings__row' }, h('div', { class: 'segmented', role: 'group', 'aria-label': t('How to set the new size') }, ...modes)), h('div', { class: 'picsettings__row' }, label, number), presets];
  }

  function compressSettings(): HTMLElement[] {
    const slider = h('input', { class: 'picslider', id: 'pic-step', type: 'range', min: '0', max: '100', step: '1', value: String(step) });
    const hint = h('p', { class: 'picsettings__hint', id: 'pic-step-text' });
    slider.setAttribute('aria-describedby', 'pic-step-text');
    const describe = () => {
      // Said in words only where it helps decide: at the far end, where the picture can suffer.
      hint.textContent = step > 85 ? t(qualityWords(step)) : '';
      hint.hidden = step <= 85;
      slider.setAttribute('aria-valuetext', t('{step} of 100. {words}', { step, words: t(qualityWords(step)) }));
    };
    // The pictures are made again while the slider moves, a moment after each move, and the sizes follow.
    // The rows keep their last numbers meanwhile, so nothing jumps.
    slider.addEventListener('input', () => {
      step = Number(slider.value);
      describe();
      later(120);
    });
    // HEIC to JPG offers PNG, which stores every dot exactly, in place of WebP. The slider does nothing for a PNG, so it steps aside.
    // Convert Image offers all three.
    const offered: readonly PictureKind[] = convert ? (config.kinds ?? ['image/jpeg', 'image/png']) : ['image/jpeg', 'image/webp'];
    const kinds = offered.map((kind) => [kind, KIND_WORDS[kind]] as const);
    const ends = h('div', { class: 'picslider__ends', 'aria-hidden': 'true' }, h('span', { text: t('Best quality') }), h('span', { text: t('Smallest file') }));
    const stepLabel = h('label', { class: 'picsettings__label', for: 'pic-step', text: convert ? t('Quality') : t('Compress how much?') });
    const exact = h('p', { class: 'picsettings__hint', hidden: true, text: t('A PNG stores every dot exactly, so there is no quality to choose. The files are much larger.') });
    const choose = (value: (typeof kinds)[number][0]) => {
      format = value;
      formats.forEach((b, i) => b.setAttribute('aria-pressed', String(kinds[i][0] === format)));
      const png = format === 'image/png';
      for (const part of [stepLabel, slider, ends]) part.hidden = png;
      exact.hidden = !png;
      hint.hidden = png || step <= 85;
      later();
    };
    const formats = kinds.map(([value, word]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === format), onclick: () => choose(value) }, word));
    describe();
    sync = () => {
      slider.value = String(step);
      describe();
    };
    setFormat = (kind) => {
      choose(kind);
      renderPhone();
    };
    return [
      stepLabel,
      slider,
      ends,
      hint,
      exact,
      h('div', { class: 'picsettings__row' }, h('span', { class: 'picsettings__hint', text: t('Save as') }), h('div', { class: 'segmented', role: 'group', 'aria-label': t('Kind of picture to save') }, ...formats)),
    ];
  }

  // ---------- pictures ----------

  function reset() {
    run++;
    at = 0;
    saving = false;
    phoneSub = '';
    for (const item of items) {
      item.bitmap?.close();
      if (item.out) URL.revokeObjectURL(item.out.url);
    }
    items.length = 0;
    list.replaceChildren();
    problems.replaceChildren();
    refresh();
    host.reveal();
  }

  /** What to say about a file that was turned away. An iPhone's HEIC photo is sent to the tool that opens it. */
  function refusal(file: File): string {
    if (config.refused) return config.refused(file.name);
    // The photos an iPhone saves, which Resize Image and Compress Image cannot open. HEIC to JPG can.
    if (matchesKind(file, [HEIC, HEIF])) return t('"{name}" is a HEIC photo, which this tool cannot open. Change it to JPG first with the HEIC to JPG tool.', { name: file.name });
    return t('"{name}" is not a picture this tool takes, so it was not added. It takes JPG, PNG and WebP.', { name: file.name });
  }

  function addFiles(files: File[], rejected: File[] = []) {
    for (const file of rejected) problems.append(notice('warn', refusal(file)));
    if (template) {
      if (!files.length) return;
      if (files.length > 1) problems.append(notice('info', t('A size from the list works on one picture at a time, so only "{name}" was opened.', { name: files[0].name })));
      void loadSingle(files[0]);
      return;
    }
    for (const file of files) {
      const item: Item = { file, bitmap: null, opening: null, original: { width: 0, height: 0 }, out: null, error: '', kept: false, busy: true, size: sizeLine('row'), row: h('li', { class: 'picrow' }) };
      items.push(item);
      list.append(item.row);
      draw(item);
    }
    refresh();
    void redo();
  }

  function remove(item: Item) {
    item.bitmap?.close();
    if (item.out) URL.revokeObjectURL(item.out.url);
    items.splice(items.indexOf(item), 1);
    item.row.remove();
    at = Math.min(at, items.length - 1);
    refresh();
  }

  const toBlob = (canvas: HTMLCanvasElement, mime: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

  /** Makes every picture again with the settings as they are now. */
  async function redo() {
    const mine = ++run;
    for (const item of items) {
      if (item.error && !item.bitmap) continue;
      item.busy = true;
      item.size.waiting();
    }
    refresh();
    for (const item of [...items]) {
      if (mine !== run) return;
      try {
        if (!item.bitmap) {
          item.opening ??= openFile(item.file);
          let opened: ImageBitmap;
          try {
            opened = await item.opening;
          } finally {
            item.opening = null;
          }
          if (!items.includes(item)) {
            // Taken off the list while it was being opened.
            opened.close();
            return;
          }
          item.bitmap ??= opened;
          item.original = { width: item.bitmap.width, height: item.bitmap.height };
          // The settings changed meanwhile: the newer round makes the picture, from what was just opened.
          if (mine !== run) return;
        }
        const wanted = resize ? (how === 'longest' ? fitLongest(item.original, longest) : scaleBy(item.original, percent)) : item.original;
        const size = drawable(wanted);
        const canvas = document.createElement('canvas');
        canvas.width = size.width;
        canvas.height = size.height;
        const ctx = canvas.getContext('2d')!;
        const mime = format === 'same' ? mimeOf(item.file) : format;
        if (mime === 'image/jpeg') {
          // A JPG has no see-through parts. They become white, not black.
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, size.width, size.height);
        }
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(item.bitmap, 0, 0, size.width, size.height);
        // A browser that cannot write the kind asked for (WebP in some) writes a PNG. The file is named for what it really is.
        const blob = await toBlob(canvas, mime, resize ? 0.9 : qualityAt(step));
        canvas.width = 0;
        canvas.height = 0;
        if (mine !== run) return;
        if (!blob) throw new Error(t('The browser could not write this picture. It may be too large.'));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (mine !== run) return;
        if (item.out) URL.revokeObjectURL(item.out.url);
        const realMime = EXT[blob.type] ? blob.type : mime;
        // A converted photo keeps its name and changes only its ending.
        const name = cleanFileName(`${baseName(item.file)}${convert ? '' : `-${resize ? `${size.width}x${size.height}` : 'small'}`}.${EXT[realMime]}`, `picture.${EXT[realMime]}`);
        // Nothing to offer when the result would be no better than the original: a picture that needed no
        // resizing, or one that did not get smaller.
        // A converted photo is always offered: a JPG is larger than the HEIC it came from, and that is expected.
        item.kept = convert ? false : resize ? size.width === item.original.width && size.height === item.original.height : bytes.length >= item.file.size;
        item.out = { bytes, mime: realMime, size, name, url: URL.createObjectURL(blob) };
        item.error = '';
      } catch (error) {
        if (mine !== run) return;
        item.out = null;
        // A tool that opens the file itself says why it could not, in its own words.
        item.error = item.bitmap ? (error instanceof Error ? error.message : t('This picture could not be made.')) : config.open && error instanceof ToolError ? error.message : t('"{name}" could not be opened as a picture.', { name: item.file.name });
      }
      item.busy = false;
      draw(item);
      refresh();
    }
  }

  function draw(item: Item) {
    const removeButton = iconButton('x', t('Remove {name} from the list', { name: item.file.name }), () => remove(item));
    const name = h('p', { class: 'picrow__name', text: item.file.name });
    if (item.error) {
      item.row.replaceChildren(h('span', { class: 'picrow__thumb' }, icon('warning', 22)), h('div', { class: 'picrow__body' }, name, h('p', { class: 'picrow__problem', role: 'alert', text: item.error })), h('div', { class: 'picrow__actions' }, removeButton));
      return;
    }
    const out = item.out;
    if (!out) {
      item.size.waiting();
      item.row.replaceChildren(h('span', { class: 'picrow__thumb' }, icon('image', 22)), h('div', { class: 'picrow__body' }, name, item.size.element), h('div', { class: 'picrow__actions' }, removeButton));
      return;
    }
    // Dimensions only where they change: in Resize Image.
    // A converted photo shows its size in dots, so it is plain that nothing was made smaller. Only a photo
    // with more dots than a browser can write (docs/ARCHITECTURE.md#opening-heic-photos) shows two sizes.
    const full = out.size.width === item.original.width && out.size.height === item.original.height;
    const dims = (resize && !item.kept) || (convert && !full) ? `${item.original.width} × ${item.original.height} → ${out.size.width} × ${out.size.height}` : convert ? `${out.size.width} × ${out.size.height}` : undefined;
    if (item.kept) item.size.set(item.file.size, { extra: resize ? `${item.original.width} × ${item.original.height}` : undefined, working: item.busy });
    else item.size.set(out.bytes.length, { before: convert ? undefined : item.file.size, extra: dims, working: item.busy });
    const meta = item.kept ? h('p', { class: 'picrow__meta', text: t('Keep your original: this one is no better.') }) : null;
    item.row.replaceChildren(
      h('img', { class: 'picrow__thumb', src: out.url, alt: '', width: '64', height: '64', decoding: 'async' }),
      h('div', { class: 'picrow__body' }, name, item.size.element, meta),
      h(
        'div',
        { class: 'picrow__actions' },
        item.kept ? null : button(t('Download'), { kind: 'secondary', size: 'sm', icon: 'download', ariaLabel: t('Download {name}', { name: out.name }), onClick: () => host.save(out.name, out.bytes, out.mime) }),
        !item.kept && host.canShare ? button(t('Share'), { kind: 'secondary', size: 'sm', icon: 'share', ariaLabel: t('Share {name}', { name: out.name }), onClick: () => host.share(out.name, out.bytes, out.mime) }) : null,
        removeButton,
      ),
    );
  }

  function refresh() {
    if (template) {
      zone.hidden = !!single;
      filled.hidden = true;
      tplEditor.hidden = !single;
      host.busy(!!single);
      renderPhone();
      return;
    }
    tplEditor.hidden = true;
    const ready = items.filter((i) => i.out && !i.kept);
    const pending = items.filter((i) => i.busy).length;
    zone.hidden = items.length > 0;
    filled.hidden = items.length === 0;
    allButton.hidden = ready.length < 2;
    allButton.disabled = pending > 0;
    host.busy(items.length > 0);
    const one = items.length === 1 ? items[0] : null;
    list.classList.toggle('is-one', !!one);
    preview.hidden = !one?.out;
    if (one?.out && preview.getAttribute('src') !== one.out.url) preview.src = one.out.url;
    totalNote.hidden = true;
    if (!items.length) total.clear();
    else if (!ready.length && !pending) {
      // Nothing to offer at these settings: no number to show, one short line on what to do.
      total.clear();
      totalNote.hidden = false;
      totalNote.textContent = resize ? t('These pictures are already this size or smaller. Set a smaller size.') : t('None of these pictures got smaller at this step.');
    } else if (!ready.length) total.waiting();
    else {
      const before = ready.reduce((sum, i) => sum + i.file.size, 0);
      const after = ready.reduce((sum, i) => sum + i.out!.bytes.length, 0);
      const dims = one && (resize || convert) ? `${one.out!.size.width} × ${one.out!.size.height}` : items.length > 1 ? plural(ready.length, 'picture') : undefined;
      total.set(after, { before: convert ? undefined : before, extra: dims, working: pending > 0 });
      // Some browsers (Safari) cannot write WebP and hand back a PNG. The files are named for what they are; this says why.
      if (convert && format === 'image/webp' && !pending && ready.some((i) => i.out!.mime !== 'image/webp')) {
        totalNote.hidden = false;
        totalNote.textContent = t('This browser cannot write WebP, so these pictures were saved as PNG.');
      }
    }
    renderPhone();
  }

  // ---------- the phone editor: the picture, its bar and its line ----------

  function showAt(n: number) {
    at = Math.max(0, Math.min(items.length - 1, n));
    saving = false;
    savedOnce = false;
    awaiting = false;
    renderPhone();
  }
  function leaveSaving() {
    saving = false;
    savedOnce = false;
    awaiting = false;
    renderPhone();
  }

  /** Save: this picture is saved inside the press when it is made; otherwise the Save bar says Preparing, then offers Download. */
  function saveNow() {
    const item = template ? null : items[at];
    const out = pending ? null : template ? singleOut : item?.out && !item.kept && !item.busy ? item.out : null;
    saving = true;
    if (out) {
      host.save(out.name, out.bytes, out.mime);
      savedOnce = true;
      awaiting = false;
    } else awaiting = true;
    renderPhone();
  }
  const sizeOf = (out: { size: Size }) => `${out.size.width} × ${out.size.height}`;

  function renderPhone() {
    const on = phoneWindow() && (template ? !!single : items.length > 0);
    // In a size from the list, the picture with its frame is in the editor; otherwise in the page.
    const framed = on && !!template && !!single;
    if (framed && crop.element.parentElement !== pe.view) pe.view.prepend(crop.element);
    if (!framed && crop.element.parentElement !== tplEditor) tplEditor.prepend(crop.element);
    if (!(on && framed && !saving) && crop.sizeControl.parentElement !== tplEditor) tplEditor.insertBefore(crop.sizeControl, tplEditor.querySelector('.picsettings__hint'));
    pe.show(on);
    if (!on) {
      saving = false;
      phoneSub = '';
      return;
    }
    at = Math.max(0, Math.min(items.length - 1, at));
    const item = template ? null : items[at];
    phonePicture.hidden = framed;
    if (item?.out && phonePicture.getAttribute('src') !== item.out.url) phonePicture.src = item.out.url;
    if (!item?.out && !item?.busy) phonePicture.removeAttribute('src');
    pe.pager(at, template ? 1 : items.length);
    // Save is on for a picture that can be saved, made or still being made: pressed early, it says Preparing.
    pe.setSave(template ? !!single : !!item && !item.kept && !item.error, !pending && (template ? !!singleOut : !!item?.out && !item.busy && !item.kept));
    if (saving) return renderSaving(item);
    if (item?.error) pe.words(item.error);

    if (resize && template) {
      // A size from the list: Custom first, then the sizes; the line says the size and how large the file is.
      pe.bar([
        { id: 'custom', label: t('Custom'), aria: t('Custom size, for one picture or many'), icon: 'back', run: () => chooseTemplate(null) },
        ...TEMPLATES.map((tpl): Entry => ({ id: `tpl-${tpl.id}`, label: t(tpl.label), glyph: `${tpl.width}×${tpl.height}`, aria: `${tpl.width}×${tpl.height} ${t(tpl.label)}`, pressed: tpl === template, run: () => chooseTemplate(tpl) })),
      ], t('Choose a size'));
      // The frame's size slider, moved from the page, with the size it makes at its right.
      pe.line(
        'template',
        () => [crop.sizeControl, h('span', { class: 'studio__slimvalue pe__result', role: 'status' })],
        () => (pe.slim.querySelector('.pe__result')!.textContent = singleOut ? (tplSize.element.querySelector('.sizeline__extra')?.textContent ?? '') : '…'),
      );
    } else if (resize && phoneSub === 'more') {
      pe.bar([
        { id: 'more-back', label: t('Back'), aria: t('Back to the sizes'), icon: 'back', run: () => (phoneSub = '') },
        ...TEMPLATES.map((tpl): Entry => ({ id: `tpl-${tpl.id}`, label: t(tpl.label), glyph: `${tpl.width}×${tpl.height}`, aria: `${tpl.width}×${tpl.height} ${t(tpl.label)}`, run: () => { phoneSub = ''; chooseTemplate(tpl); } })),
      ], t('Choose a size'));
      if (!item?.error) pe.line('');
    } else if (resize) {
      const presets = how === 'longest' ? [640, 1080, 1920, 2560] : [75, 50, 25];
      pe.bar([
        { id: 'longest', label: t('Side'), aria: t('Longest side, in dots'), icon: 'ruler', pressed: how === 'longest', run: () => setHow('longest') },
        { id: 'percent', label: t('Percent'), aria: t('By percent'), icon: 'percent', pressed: how === 'percent', run: () => setHow('percent') },
        ...presets.map((v): Entry => ({ id: `preset-${v}`, label: how === 'longest' ? String(v) : `${v}%`, aria: how === 'longest' ? t('{n} dots', { n: v }) : t('{n} percent', { n: v }), icon: 'resize', pressed: (how === 'longest' ? longest : percent) === v, run: () => setNumber(v) })),
        { id: 'more', label: t('More'), aria: t('Sizes for social media and screens'), icon: 'menu', run: () => (phoneSub = 'more') },
      ], t('How to set the new size'));
      if (!item?.error) numberLine(item);
    } else if (convert) {
      const offered: readonly PictureKind[] = config.kinds ?? ['image/jpeg', 'image/png'];
      pe.bar([
        ...offered.map((kind): Entry => ({ id: `kind-${EXT[kind]}`, label: KIND_WORDS[kind], icon: EXT[kind] as Entry['icon'], pressed: format === kind, run: () => setFormat(kind) })),
        { id: 'quality', label: t('Quality'), icon: 'quality', pressed: phoneSub === 'quality', disabled: format === 'image/png', run: () => (phoneSub = phoneSub === 'quality' ? '' : 'quality') },
      ], t('Kind of picture to save'));
      if (!item?.error) {
        if (phoneSub === 'quality' && format !== 'image/png') qualityLine(item, t('Quality'));
        else pe.line('');
      }
    } else {
      // Compress: no bar, one slider.
      pe.bar([]);
      if (!item?.error) qualityLine(item, t('Smaller'));
    }
  }

  /** The ways to save: Download and Share for this picture, All as a ZIP, and the kinds (Compress). */
  function renderSaving(item: Item | null) {
    const out = template ? singleOut : item?.out ?? null;
    const name = template ? singleOut?.name : item?.out?.name;
    const ready = items.filter((i) => i.out && !i.kept);
    const kept = !!item?.kept;
    pe.bar([
      { id: 'save-back', label: t('Back'), icon: 'back', run: leaveSaving },
      { id: 'download', label: savedOnce ? t('Download again') : t('Download'), icon: 'download', primary: awaiting, disabled: !out || kept || !!item?.busy || pending, run: () => { if (out && name) host.save(name, out.bytes, out.mime); savedOnce = true; awaiting = false; renderPhone(); } },
      ...(host.canShare ? [{ id: 'share', label: t('Share'), icon: 'share' as const, disabled: !out || kept, run: () => out && name && host.share(name, out.bytes, out.mime) }] : []),
      ...(!template && ready.length > 1 ? [{ id: 'all', label: t('All'), aria: t('Save all as one ZIP'), icon: 'zip' as const, run: downloadAll }] : []),
      ...(!resize && !convert ? (['image/jpeg', 'image/webp'] as const).map((kind): Entry => ({ id: `kind-${EXT[kind]}`, label: KIND_WORDS[kind], icon: EXT[kind] as Entry['icon'], pressed: format === kind, run: () => setFormat(kind) })) : []),
    ], t('Save'));
    if (kept) pe.words(t('Keep your original: this one is no better.'));
    else if (out && name && !item?.busy && !pending) pe.words(`${name} · ${'size' in out ? sizeOf(out as { size: Size }) + ' · ' : ''}${formatBytes(out.bytes.length)}`);
    else pe.words(t('Preparing…'));
  }

  /** Resize's line: the number, its unit, and the size it makes. */
  function numberLine(item: Item | null) {
    pe.line(
      `number-${how}`,
      () => {
        const input = h('input', { class: 'picnumber studio__slimnumber', id: 'pe-number', type: 'number', inputMode: 'numeric', min: '1', max: how === 'longest' ? '20000' : '100' });
        input.addEventListener('input', () => {
          const v = Math.round(Number(input.value));
          if (v >= 1) setNumber(v, false);
        });
        input.addEventListener('focus', () => input.select());
        return [h('label', { class: 'studio__slimlabel', for: 'pe-number', text: how === 'longest' ? t('Longest side') : t('Percent') }), input, h('span', { class: 'studio__slimunit', text: how === 'longest' ? t('dots') : '%' }), h('span', { class: 'studio__slimvalue pe__result', role: 'status' })];
      },
      () => {
        const input = pe.slim.querySelector<HTMLInputElement>('#pe-number')!;
        if (document.activeElement !== input) input.value = String(how === 'longest' ? longest : percent);
        pe.slim.querySelector('.pe__result')!.textContent = item?.out ? (item.kept ? `${item.original.width} × ${item.original.height}` : sizeOf(item.out)) : '…';
      },
    );
  }

  /** The quality slider (Compress, Convert), with the new file's size at its right. */
  function qualityLine(item: Item | null, label: string) {
    pe.line(
      'quality',
      () => {
        const input = h('input', { class: 'studio__slider', id: 'pe-step', type: 'range', min: '0', max: '100', step: '1' });
        input.addEventListener('input', () => setStep(Number(input.value)));
        return [h('label', { class: 'studio__slimlabel', for: 'pe-step', text: label }), input, h('span', { class: 'studio__slimvalue pe__result', role: 'status' })];
      },
      () => {
        const input = pe.slim.querySelector<HTMLInputElement>('#pe-step')!;
        if (document.activeElement !== input) input.value = String(step);
        input.setAttribute('aria-valuetext', t('{step} of 100. {words}', { step, words: t(qualityWords(step)) }));
        const out = item?.out;
        const less = out && !convert && item!.file.size > 0 ? Math.round((1 - out.bytes.length / item!.file.size) * 100) : 0;
        pe.slim.querySelector('.pe__result')!.textContent = !out ? '…' : item!.kept ? t('No smaller') : convert ? formatBytes(out.bytes.length) : `${formatBytes(out.bytes.length)} · −${less}%`;
      },
    );
  }

  function downloadAll() {
    const ready = items.filter((i) => i.out && !i.kept);
    if (!ready.length) return;
    host.save(resize ? 'resized-pictures.zip' : convert ? (config.zipName ?? 'converted-photos.zip') : 'smaller-pictures.zip', zipStore(ready.map((i) => ({ name: i.out!.name, bytes: i.out!.bytes }))), 'application/zip');
  }
}
