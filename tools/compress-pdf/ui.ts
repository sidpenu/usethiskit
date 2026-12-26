// SPDX-License-Identifier: AGPL-3.0-or-later
// Compress PDF's screen: one slider from "best quality" to "smallest file".
//
// Making a copy takes a moment, so the slider must not wait for it. While it is being dragged,
// the size shown is an estimate, read off sizes measured earlier at a few points. When it is let
// go, the real copy is made for exactly that point, and the estimate is replaced by its real size.
// The PDF work happens in the worker (the shared PDF engine).
//
// Two PDFs or more, chosen or dropped together or added with "Add more PDFs", go to a list with the
// same slider (batch.ts). One PDF keeps this screen.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, fileInput, formatBytes, h, icon, messageOf, notice, plural, sizeLine } from '@usethiskit/tool-sdk/ui';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import type { Entry } from '@usethiskit/tool-sdk/phonebars';
import { createPhoneShell } from '@usethiskit/pdf-engine/phone-shell';
import { pictureSetting } from '@usethiskit/pdf-engine/compress-steps';
import type { CompressMakeup, CompressReport, Thumbnail } from '@usethiskit/pdf-engine';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';
import { createBatch } from './batch.ts';
import { createPageZoom } from './zoom.ts';

const DOC = 'doc';
const MIME = 'application/pdf';
/** The slider runs from 0 to 100. The engine counts from 0 to 4. */
const levelOf = (value: number) => value / 25;
/**
 * Points measured in the background after a file is opened, so that estimates are ready before the
 * first drag. 100 first, to learn early whether any setting helps at all. 1 because the size drops
 * at once between 0 (every picture kept) and the first step above it.
 */
const ANCHORS = [100, 0, 1, 25, 75];
/** Above this size the background measuring is left out: each one would take too long. */
const ANCHOR_LIMIT = 40 * 1024 * 1024;
/** The name the engine keeps the latest compressed copy under, for the preview. */
const SMALLER = `${DOC}:smaller`;
/** How wide a preview page is drawn, in dots. Wide enough to judge small print. */
const PREVIEW_WIDTH = 1000;

/** Why a PDF cannot be made smaller, in everyday words, from what its bytes are spent on. */
function whyNoSmaller(makeup: CompressMakeup): string {
  const parts = [
    ['pictures', makeup.pictures],
    ['fonts', makeup.fonts],
    ['drawing', makeup.drawing],
    ['other', makeup.other],
  ] as const;
  const biggest = [...parts].sort((a, b) => b[1] - a[1])[0][0];
  const noPhotos = makeup.pictures < (makeup.pictures + makeup.fonts + makeup.drawing + makeup.other) * 0.02;
  if (biggest === 'pictures') return t('Its photos are already stored about as small as they can be without turning blurry.');
  if (biggest === 'fonts') return noPhotos ? t('This PDF has no photos to shrink. Its size is mostly the lettering it carries, which is needed to show its text.') : t('Its size is mostly the lettering it carries, which is needed to show its text.');
  if (biggest === 'drawing') return noPhotos ? t('This PDF has no photos to shrink. Its size is mostly its text and drawings, which are already stored tightly.') : t('Its size is mostly its text and drawings, which are already stored tightly.');
  return t('Its size is mostly parts other than its pages, such as attached files.');
}

function describe(value: number): string {
  const setting = pictureSetting(levelOf(value));
  if (!setting) return t('Pictures are kept as they are. Nothing is lost.');
  const use = value <= 30 ? msg('High quality.') : value <= 55 ? msg('Good for screens and ordinary printing.') : value <= 80 ? msg('Fine for reading on screen.') : msg('Small print inside a scan may get hard to read.');
  return t('Pictures up to {side} dots across. {use}', { side: setting.side, use: t(use) });
}

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;
  let outName = 'smaller.pdf';
  let pages = 0;
  let size = 0;
  let value = 50;
  let run = 0;
  let timer = 0;
  let report: CompressReport | null = null;
  /** What the open file is made of, as the engine reported it. */
  let makeup: CompressMakeup | null = null;
  /** True once even the strongest setting proved to save too little: the slider is put away. */
  let nothingToGain = false;
  /** Goes up each time a file is opened or put away, so that work for an earlier file can tell it is stale. */
  let fileTurn = 0;
  /** Sizes already measured, by slider value. */
  const measured = new Map<number, number>();

  const problems = h('div', { class: 'smallnotes' });
  const nothing = h('div', { class: 'smallnothing', hidden: true, role: 'status' });
  const locked = h('div', { class: 'smalllocked', hidden: true });
  const form = h('div', { class: 'smallform', hidden: true });
  const zone = dropZone({
    title: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    hint: t('Make it small enough to email or upload. You choose how far to go, and see the size.'),
    buttonLabel: t('Choose a PDF'),
    icon: 'pdf',
    accepts: manifest.accepts,
    multiple: true,
    touch: host.touch,
    onFiles: (files, rejected) => route(files, rejected),
  });
  const view = h('section', { class: 'work smallwork', 'aria-label': t('Compress PDF') }, problems, zone, locked, form);
  /** The file the one-file screen is showing, or asking the password of. */
  let current: File | null = null;
  root.append(view);

  const name = h('p', { class: 'smallname' });
  const slider = h('input', { type: 'range', id: 'small-step', min: '0', max: '100', step: '1', value: String(value) });
  const stepText = h('p', { class: 'smallslider__step', id: 'small-step-text' });
  slider.setAttribute('aria-describedby', 'small-step-text');
  // The new size, large; the saving in green; the old size small. A ring while the copy is being made (docs/DESIGN.md).
  const sizeNow = sizeLine('hero');
  const text = h('p', { class: 'smallresult__text' });
  const result = h('div', { class: 'smallresult' }, sizeNow.element, text);
  // The preview: a page of the compressed copy, to look at before downloading, with the original a tap away.
  let previewPage = 0;
  let previewOf: 'smaller' | 'original' = 'smaller';
  const previews = new Map<string, { url: string; width: number; height: number }>();
  const previewImg = h('img', { class: 'smallpreview__page', alt: '', decoding: 'async' });
  const previewWhere = h('span', { class: 'smallpreview__where', role: 'status', 'aria-live': 'polite' });
  const previewPrev = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page'), onClick: () => { previewPage--; zoom.toTop(); void showPreview(); } });
  const previewNext = button(t('Next'), { kind: 'secondary', size: 'sm', ariaLabel: t('Next page'), onClick: () => { previewPage++; zoom.toTop(); void showPreview(); } });
  const previewButtons = (['smaller', 'original'] as const).map((which) =>
    h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(which === previewOf), onclick: () => { previewOf = which; void showPreview(); } }, which === 'smaller' ? t('Compressed') : t('Original')),
  );
  /** Previous, the page number, Next. On a computer they lie in the toolbar as before; on a phone they go to the page's corner. */
  const previewPager = h('span', { class: 'smallpreview__pager' }, previewPrev, previewWhere, previewNext);
  // Zoom and move by hand, to judge letters and photos up close (zoom.ts).
  const zoom = createPageZoom({ image: previewImg, part: sharpPart });
  const preview = h(
    'div',
    { class: 'smallpreview', hidden: true },
    h('p', { class: 'smallpreview__title', text: t('Preview') }),
    h('div', { class: 'toolbar' }, h('div', { class: 'segmented', role: 'group', 'aria-label': t('Which version to show') }, ...previewButtons), h('span', { class: 'toolbar__gap' }), previewPager),
    zoom.element,
  );
  const sliderSlot = h('div', { class: 'smallslot' });
  const sliderBox = h('div', { class: 'smallslider' }, h('label', { for: 'small-step', text: t('Compress how much?') }), slider, h('div', { class: 'smallslider__ends', 'aria-hidden': 'true' }, h('span', { text: t('Best quality') }), h('span', { text: t('Smallest file') })), stepText);
  const save = () => report && host.save(outName, report.bytes, MIME);
  const downloadButton = button(t('Download'), { kind: 'primary', size: 'lg', icon: 'download', onClick: save });
  const shareButton = host.canShare ? button(t('Share'), { kind: 'secondary', size: 'lg', icon: 'share', onClick: () => report && host.share(outName, report.bytes, MIME) }) : null;
  const moreInput = fileInput(manifest.accepts, true, (files, rejected) => route(files, rejected));
  sliderSlot.append(sliderBox);
  // The size sits above the slider, so a thumb on the slider never covers it.
  form.append(
    name,
    result,
    sliderSlot,
    nothing,
    preview,
    h('div', { class: 'smallactions' }, downloadButton, shareButton, button(t('Add more PDFs'), { kind: 'secondary', size: 'lg', icon: 'plus', onClick: () => moreInput.click() }), button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset }), moreInput),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );

  // While the slider moves: words and an estimate, at once. No copy is made.
  slider.addEventListener('input', () => {
    value = Number(slider.value);
    words();
    // With several PDFs, the list makes the copies (batch.ts).
    if (form.hidden) return;
    run++;
    report = null;
    ready(false);
    clearTimeout(timer);
    preview.classList.add('is-stale');
    showEstimate();
    // If it is held still for a moment, or was moved with the keyboard, the copy is made without waiting for a release.
    timer = setTimeout(measure, 450) as unknown as number;
  });
  // When it is let go: the real copy for this point.
  slider.addEventListener('change', () => {
    clearTimeout(timer);
    if (form.hidden) return;
    if (!report) void measure();
  });

  // On a phone, with one PDF open, the form is a dark editor (phone-shell.ts, docs/DESIGN.md): the page of the
  // compressed copy in the middle, the slider with the new size and the saving as the slim line, and Compressed,
  // Original and Zoom in the bar. The slider and the zoom are the computer's own. One press on Save saves the copy,
  // which is made each time the slider is let go; the bar then has Download again and Share.
  let measuring = false;
  let savedOnce = false;
  const phoneSize = h('span', { class: 'studio__slimvalue', role: 'status' });
  const zoomButton = (name: string) => zoom.element.querySelector<HTMLButtonElement>(`.zoombar button[aria-label="${CSS.escape(name)}"]`);
  const phone = createPhoneShell<CompressReport>({
    ctx,
    editor: form,
    name: t('Compress'),
    stage: zoom.element,
    pager: previewPager,
    menu: [
      { label: t('Add more PDFs'), icon: 'add-file', run: () => moreInput.click() },
      { label: t('Choose another PDF'), icon: 'open', run: () => reset() },
    ],
    changed: () => false,
    close: () => reset(),
    entries: (): Entry[] => {
      // A PDF that cannot be made smaller: what the screen says about it takes the page's place.
      if (nothingToGain) phone.lend(nothing, phone.over);
      phone.cover(nothingToGain);
      if (nothingToGain) return [];
      phone.line(
        'slider',
        () => {
          phone.lend(slider, phone.slim);
          return [h('label', { class: 'studio__slimlabel', for: 'small-step', text: t('Smaller') }), slider, phoneSize];
        },
        () => {
          const after = report?.after ?? estimate();
          const saving = after !== null && after <= size * 0.98 ? Math.round((1 - after / size) * 100) : 0;
          phoneSize.textContent = after === null ? t('Working…') : `${report ? '' : '≈ '}${formatBytes(after)}${saving ? ` · −${saving}%` : ''}`;
        },
        true,
      );
      const fit = zoom.element.querySelector<HTMLButtonElement>('.zoombar__fit');
      return [
        { id: 'smaller', label: t('Compressed'), icon: 'stack', pressed: previewOf === 'smaller', disabled: !report, run: () => { previewOf = 'smaller'; void showPreview(); } },
        { id: 'original', label: t('Original'), icon: 'pdf', pressed: previewOf === 'original', disabled: !report, run: () => { previewOf = 'original'; void showPreview(); } },
        { id: 'zoom', label: t('Zoom'), aria: t('Zoom in'), icon: 'zoom-in', disabled: !report || !!zoomButton(t('Zoom in'))?.disabled, run: () => zoomButton(t('Zoom in'))?.click() },
        { id: 'fit', label: t('Fit'), aria: t('Fit: the whole page'), icon: 'zoom-out', disabled: !report || !!fit?.disabled, run: () => fit?.click() },
        ...(savedOnce && report ? [{ id: 'again', label: t('Again'), aria: t('Download again'), icon: 'download' as const, run: () => void save() }] : []),
        ...(savedOnce && report && host.canShare ? [{ id: 'share', label: t('Share'), icon: 'share' as const, run: () => report && host.share(outName, report.bytes, MIME) }] : []),
      ];
    },
    save: {
      key: () => `${fileTurn}:${value}:${report ? 'made' : ''}`,
      missing: () => (nothingToGain ? t('This PDF cannot be made noticeably smaller.') : !report && !measuring ? text.textContent ?? '' : ''),
      // The copy is made by the slider itself, each time it is let go: nothing more to make ahead.
      cheap: () => !!report,
      make: async () => {
        if (!report) await measure();
        if (!report) throw new Error(text.textContent || t('This setting did not work'));
        return report;
      },
      file: (made) => ({ name: outName, bytes: made.bytes, mime: MIME }),
      show: () => {
        savedOnce = true;
      },
      fail: (error) => problems.replaceChildren(notice('error', messageOf(error))),
      stay: true,
    },
  });

  function show(mode: 'empty' | 'locked' | 'form' | 'many') {
    zone.hidden = mode !== 'empty';
    locked.hidden = mode !== 'locked';
    form.hidden = mode !== 'form';
    batch.element.hidden = mode !== 'many';
    // The slider goes back into its box before the box is moved: on a phone the editor had it in its slim line.
    if (mode !== 'form') phone.release();
    // One slider, in whichever screen is showing.
    (mode === 'many' ? batch.sliderSlot : sliderSlot).append(sliderBox);
    host.busy(mode !== 'empty');
    if (mode === 'form') phone.sync();
  }

  /** One PDF opens this screen. Two or more, or one more while a PDF is open, go to the list. */
  function route(files: File[], rejected: File[] = []) {
    if (!batch.element.hidden) {
      batch.add(files, rejected);
      return;
    }
    const open = current && (!form.hidden || !locked.hidden) ? [current] : [];
    if (files.length + open.length < 2) {
      current = files[0] ?? current;
      opener.open(files[0], rejected[0]);
      return;
    }
    forget();
    problems.replaceChildren();
    engine.call('reset').catch(() => {});
    current = null;
    // The line under the slider says what this setting does, as on the one-file screen.
    words();
    show('many');
    host.reveal();
    batch.add([...open, ...files], rejected);
  }
  /** Forgets the drawn pages. Those of the compressed copy go each time a new copy is made. */
  function dropPreviews(all: boolean) {
    for (const [key, url] of previews) {
      if (!all && !key.startsWith('smaller')) continue;
      URL.revokeObjectURL(url.url);
      previews.delete(key);
    }
  }

  async function showPreview() {
    if (!report) {
      preview.hidden = true;
      return;
    }
    preview.hidden = false;
    preview.classList.remove('is-stale');
    previewPage = Math.min(Math.max(0, previewPage), pages - 1);
    previewButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((['smaller', 'original'] as const)[i] === previewOf)));
    previewWhere.textContent = t('Page {n} of {count}', { n: previewPage + 1, count: pages });
    previewPrev.disabled = previewPage <= 0;
    previewNext.disabled = previewPage >= pages - 1;
    previewPrev.hidden = previewNext.hidden = pages < 2;
    const key = `${previewOf}:${previewPage}`;
    const mine = run;
    let drawn = previews.get(key);
    if (!drawn) {
      try {
        const thumb = await engine.call<Thumbnail>('thumbnail', { id: previewOf === 'smaller' ? SMALLER : DOC, page: previewPage, width: PREVIEW_WIDTH, quality: 92 });
        // A newer copy was started meanwhile. This picture belongs to the one before.
        if (mine !== run) return;
        drawn = { url: URL.createObjectURL(new Blob([thumb.bytes as BlobPart], { type: 'image/jpeg' })), width: thumb.width, height: thumb.height };
        previews.set(key, drawn);
      } catch {
        return;
      }
    }
    if (key !== `${previewOf}:${previewPage}`) return;
    // In the phone editor the page is as wide as its shape lets it be in the room there is.
    zoom.element.style.setProperty('--ratio', (drawn.width / drawn.height).toFixed(4));
    zoom.show(drawn.url, drawn.width, drawn.height);
    previewImg.alt = previewOf === 'smaller' ? t('Page {n}, compressed', { n: previewPage + 1 }) : t('Page {n}, original', { n: previewPage + 1 });
  }

  /** The part of the page on screen, sharp at the zoomed size, from the version and page shown now. */
  async function sharpPart(fullWidth: number, x: number, y: number, w: number, hh: number) {
    const which = previewOf;
    const page = previewPage;
    const mine = run;
    const got = await engine.call<Thumbnail & { x: number; y: number }>('pagePart', { id: which === 'smaller' ? SMALLER : DOC, page, width: fullWidth, x, y, w, h: hh, quality: 90 });
    if (mine !== run || which !== previewOf || page !== previewPage) return null;
    return { url: URL.createObjectURL(new Blob([got.bytes as BlobPart], { type: 'image/jpeg' })), x: got.x, y: got.y, width: got.width, height: got.height };
  }

  function forget() {
    zoom.fit();
    dropPreviews(true);
    previewPage = 0;
    previewOf = 'smaller';
    preview.hidden = true;
    fileTurn++;
    run++;
    clearTimeout(timer);
    report = null;
    measured.clear();
    makeup = null;
    nothingToGain = false;
    sliderBox.hidden = false;
    nothing.hidden = true;
    result.hidden = false;
    savedOnce = false;
    measuring = false;
    phone.reset();
  }

  /**
   * When even the strongest setting saves less than the 2% a second file is worth, the slider would
   * do nothing anywhere. It is put away, and the screen says so and why. Download stays off.
   */
  function checkNothingToGain() {
    const strongest = measured.get(100);
    if (nothingToGain || strongest === undefined || !makeup || strongest <= size * 0.98) return;
    nothingToGain = true;
    run++;
    clearTimeout(timer);
    report = null;
    ready(false);
    sliderBox.hidden = true;
    preview.hidden = true;
    result.hidden = true;
    nothing.replaceChildren(
      h('p', { class: 'smallnothing__title', text: t('This PDF cannot be made noticeably smaller.') }),
      h('p', { text: t('Even the strongest setting saves less than 2%.') + ' ' + whyNoSmaller(makeup) }),
      h('p', { text: t('Keep your original. It is already about as small as it can be.') }),
    );
    nothing.hidden = false;
    phone.paint();
  }
  function reset() {
    current = null;
    forget();
    engine.call('reset').catch(() => {});
    problems.replaceChildren();
    host.primary(null);
    show('empty');
    host.reveal();
  }

  const opener = oneFile({
    ctx,
    id: DOC,
    problems,
    locked,
    onStart: () => {
      forget();
      host.primary(null);
    },
    onLocked: () => show('locked'),
    onFail: () => show('empty'),
    onAnother: reset,
    onOpen: async (file, info) => {
      pages = info.pages;
      size = file.size;
      const dot = file.name.lastIndexOf('.');
      outName = cleanFileName(`${dot > 0 ? file.name.slice(0, dot) : file.name}-smaller.pdf`, 'smaller.pdf');
      name.replaceChildren(file.name, h('small', { text: plural(pages, 'page') }));
      value = 50;
      slider.value = '50';
      words();
      show('form');
      host.reveal();
      const mine = fileTurn;
      await measure();
      // Then, quietly, the sizes at a few other points, so that dragging can show an estimate.
      if (size > ANCHOR_LIMIT) return;
      for (const point of ANCHORS) {
        if (mine !== fileTurn) return;
        if (measured.has(point)) continue;
        try {
          const out = await engine.call<{ before: number; after: number; makeup: CompressMakeup }>('compressSize', { id: DOC, level: levelOf(point) });
          if (mine !== fileTurn) return;
          measured.set(point, out.after);
          makeup = out.makeup;
          checkNothingToGain();
          if (nothingToGain) return;
          if (!report) showEstimate();
        } catch {
          return;
        }
      }
    },
  });
  const batch = createBatch({ ctx, accepts: manifest.accepts, ready: opener.ready, slider, levelOf, onEmpty: reset });
  view.append(batch.element);
  acceptDrops(view, manifest.accepts, (files, rejected) => route(files, rejected));
  host.onFiles((files) => route(files));
  host.primary(null);

  function words() {
    stepText.textContent = describe(value);
    slider.setAttribute('aria-valuetext', t('{step} of 100. {words}', { step: value, words: describe(value) }));
  }

  function ready(on: boolean) {
    downloadButton.disabled = !on;
    if (shareButton) shareButton.disabled = !on;
    if (phone.on()) phone.paint();
    else host.primary(on ? { label: t('Download'), enabled: true, run: save, element: downloadButton } : null);
  }

  /** The size at this point, read off the nearest points measured so far. Null when there are none on both sides. */
  function estimate(): number | null {
    if (measured.has(value)) return measured.get(value)!;
    let below = -1;
    let above = 101;
    for (const point of measured.keys()) {
      if (point < value && point > below) below = point;
      if (point > value && point < above) above = point;
    }
    if (below < 0 || above > 100) return null;
    const a = measured.get(below)!;
    const b = measured.get(above)!;
    return Math.round(a + ((b - a) * (value - below)) / (above - below));
  }

  /** The size: exact, or an estimate read off earlier measurements, shown paler with the ring beside it. */
  function paint(after: number | null, exact: boolean) {
    if (after === null) {
      sizeNow.waiting();
      return;
    }
    // Less than one part in fifty saved is not shown as a saving.
    const smaller = after <= size * 0.98;
    sizeNow.set(after, { before: smaller ? size : undefined, estimate: !exact, working: !exact });
  }

  function showEstimate() {
    paint(estimate(), false);
    text.textContent = '';
    savedOnce = false;
    if (phone.on()) phone.paint();
  }

  async function measure() {
    const mine = ++run;
    const at = value;
    report = null;
    measuring = true;
    savedOnce = false;
    ready(false);
    paint(estimate(), false);
    text.textContent = '';
    problems.replaceChildren();
    try {
      const out = await engine.call<CompressReport>('compress', { id: DOC, level: levelOf(at) });
      measured.set(at, out.after);
      makeup = out.makeup;
      if (mine !== run) return;
      measuring = false;
      size = out.before;
      checkNothingToGain();
      if (nothingToGain) return;
      paint(out.after, true);
      // Less than one part in fifty saved is not worth a second file.
      if (out.after > out.before * 0.98) {
        preview.hidden = true;
        text.textContent = at < 100 ? t('This setting does not make the file smaller. Move the slider to the right, or keep your original.') : t('This PDF is already about as small as it can be. Keep your original.');
        if (phone.on()) phone.paint();
        return;
      }
      report = out;
      text.textContent = t('Checked after saving: same pages, same text, and every page looks the same.');
      ready(true);
      dropPreviews(false);
      void showPreview();
    } catch (error) {
      if (mine !== run) return;
      measuring = false;
      sizeNow.clear();
      text.textContent = t('This setting did not work');
      if (phone.on()) phone.paint();
      problems.replaceChildren(notice('error', messageOf(error)));
    }
  }
}
