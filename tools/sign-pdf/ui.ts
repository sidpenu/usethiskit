// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign PDF's screen. The person opens a PDF, makes a signature (drawn, typed, or a photo of it),
// and taps the pages where it belongs. The signature is placed as a picture on the page.
// The page view and the boxes are the ones Edit PDF uses; the PDF work happens in the worker.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, fileInput, formatBytes, h, icon, messageOf, notice, plural, progressBar, resultCard } from '@usethiskit/tool-sdk/ui';
import { JPG, PNG, WEBP } from '@usethiskit/tool-sdk/manifest';
import { createBoxLayer } from '@usethiskit/tool-sdk/boxlayer';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import type { Entry } from '@usethiskit/tool-sdk/phonebars';
import { createPhoneShell } from '@usethiskit/pdf-engine/phone-shell';
import type { EditItem, EditReport, Thumbnail } from '@usethiskit/pdf-engine';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import { createSignaturePad, HANDS, INKS, paintTyped, signatureFromPhoto, signatureFromStrokes, signatureFromTyped, type Hand, type Ink, type Signature } from '@usethiskit/tool-sdk/signature';
import { fitToShape, onPage, tapBox, toDots, toSpot, type Spot } from './place.ts';
import manifest from './manifest.ts';

const DOC = 'doc';
const MIME = 'application/pdf';
const PAGE_WIDTH = 1100;
type Way = 'draw' | 'type' | 'photo';
interface PageView {
  url: string;
  width: number;
  height: number;
}

const WAYS: [Way, string][] = [['draw', msg('Draw')], ['type', msg('Type')], ['photo', msg('Photo')]];

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;
  let pageCount = 0;
  let current = 0;
  let outName = 'signed.pdf';
  let fileName = '';
  let fileSize = 0;
  let turn = 0;
  let way: Way = 'draw';
  let ink: Ink = 'black';
  let hand: Hand = 'script';
  let signature: Signature | null = null;
  const views = new Map<number, PageView>();
  /** Where the signature was put on each page, as parts of the page. */
  const spots = new Map<number, Spot[]>();

  const problems = h('div', { class: 'editnotes' });
  const locked = h('div', { class: 'editlocked', hidden: true });
  const working = h('div', { class: 'editworking', hidden: true });
  const done = h('div', { class: 'editdone', hidden: true });

  // ---------- making the signature (signature.ts) ----------

  const pad = createSignaturePad({ label: t('Drawing area. Draw your signature here with a finger or a mouse.'), hint: t('Sign here'), ink: () => ink, onStroke: () => refreshMaker() });
  const typed = h('input', { class: 'signname', id: 'sign-name', type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '60' });
  const typedPreview = h('canvas', { class: 'signpreview', role: 'img', 'aria-label': t('How your typed signature will look') });
  const photoInput = fileInput([JPG, PNG, WEBP], false, (files, rejected) => usePhoto(files[0], rejected[0]));
  const useButton = button(t('Use this signature'), { kind: 'primary', size: 'lg', icon: 'check-small', onClick: useMade });
  const clearPad = button(t('Clear'), { kind: 'quiet', size: 'sm', icon: 'clear', ariaLabel: t('Clear the drawing'), onClick: () => pad.clear() });
  const wayButtons = WAYS.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === way), onclick: () => setWay(value) }, t(label)));
  const inkButtons = INKS.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === ink), onclick: () => setInk(value) }, t(label)));
  const handButtons = HANDS.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === hand), onclick: () => setHand(value) }, t(label)));

  const drawPanel = h('div', { class: 'signway' }, pad.element, h('div', { class: 'toolbar' }, clearPad));
  const typePanel = h(
    'div',
    { class: 'signway', hidden: true },
    h('div', { class: 'signfield' }, h('label', { for: 'sign-name', text: t('Your name') }), typed),
    h('div', { class: 'segmented', role: 'group', 'aria-label': t('Style of the letters') }, ...handButtons),
    h('div', { class: 'signpad is-preview' }, typedPreview),
  );
  const photoPanel = h(
    'div',
    { class: 'signway', hidden: true },
    h('p', { class: 'edithint', text: t('Sign a sheet of clean white paper, take a photo of it up close, and choose that photo. It is placed as it is, with its paper.') }),
    h('div', { class: 'toolbar' }, button(t('Choose a photo of your signature'), { kind: 'primary', size: 'lg', icon: 'image', onClick: () => photoInput.click() }), photoInput),
  );
  const makerActions = h('div', { class: 'editactions' }, useButton, button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset }));
  const backToPage = button(t('Back to the page'), { kind: 'quiet', size: 'lg', icon: 'back', onClick: () => showPlacing() });
  const maker = h(
    'div',
    { class: 'editeditor signmaker', hidden: true },
    h('p', { class: 'editname signmaker__name' }),
    h('h2', { class: 'signhead', text: t('Make your signature') }),
    h('div', { class: 'segmented editkinds', role: 'group', 'aria-label': t('How to make the signature') }, ...wayButtons),
    h('div', { class: 'segmented signinks', role: 'group', 'aria-label': t('Colour of the signature') }, ...inkButtons),
    drawPanel,
    typePanel,
    photoPanel,
    makerActions,
    h('p', { class: 'lockline' }, icon('lock', 14), t('Your PDF and your signature stay on this device.')),
  );

  /** The typed name as it will be placed. */
  const paintTypedPreview = () => paintTyped(typedPreview, typed.value, hand, ink);
  typed.addEventListener('input', refreshMaker);
  typed.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !useButton.disabled) void useMade();
  });

  function setWay(next: Way) {
    way = next;
    wayButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(WAYS[i][0] === way)));
    refreshMaker();
    if (way === 'type') typed.focus();
  }
  function setInk(next: Ink) {
    ink = next;
    inkButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(INKS[i][0] === ink)));
    pad.paint();
    refreshMaker();
  }
  function setHand(next: Hand) {
    hand = next;
    handButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(HANDS[i][0] === hand)));
    refreshMaker();
  }
  function refreshMaker() {
    drawPanel.hidden = way !== 'draw';
    typePanel.hidden = way !== 'type';
    photoPanel.hidden = way !== 'photo';
    // A photo has its own colours, and is used the moment it is chosen.
    (maker.querySelector('.signinks') as HTMLElement).hidden = way === 'photo';
    useButton.hidden = way === 'photo';
    const ready = way === 'draw' ? pad.strokes.length > 0 : way === 'type' ? paintTypedPreview() : false;
    useButton.disabled = !ready;
    backToPage.hidden = !signature;
    if (phone.on()) phone.paint();
    else host.primary(way === 'photo' ? null : { label: t('Use this signature'), enabled: ready, run: () => void useMade(), element: useButton });
  }

  async function keepSignature(made: Signature) {
    if (signature) URL.revokeObjectURL(signature.url);
    signature = made;
    await showPlacing();
    // On a phone the new signature goes in the middle of the page at once: a finger moves it from there.
    if (phone.on() && !layer.boxes.length) {
      layer.add();
      // The new box took the signature's shape from its top edge (keep): its middle goes back on the page's middle.
      const page = views.get(current);
      const box = layer.boxes[0];
      if (page && box) {
        box.y = Math.round((page.height - box.h) / 2);
        layer.redraw();
        keep();
      }
    }
  }
  async function useMade() {
    problems.replaceChildren();
    try {
      const made = way === 'draw' ? await signatureFromStrokes(pad.strokes, ink) : await signatureFromTyped(typed.value, hand, ink);
      if (made) await keepSignature(made);
    } catch {
      problems.replaceChildren(notice('error', t('The signature could not be made into a picture. Try again.')));
    }
  }
  async function usePhoto(file: File | undefined, rejected?: File) {
    if (!file) {
      if (rejected) problems.replaceChildren(notice('error', t('"{name}" is not a picture this tool takes. Use a JPG, PNG or WebP.', { name: rejected.name })));
      return;
    }
    problems.replaceChildren();
    try {
      await keepSignature(await signatureFromPhoto(file));
    } catch {
      problems.replaceChildren(notice('error', t('"{name}" could not be opened as a picture.', { name: file.name })));
    }
  }

  // ---------- placing it ----------

  const layer = createBoxLayer({
    noun: t('Signature'),
    onChange: keep,
    onEmpty: () => addButton.focus(),
    decorate: (el) => {
      el.classList.add('is-picture', 'is-signature');
      if (signature) el.style.backgroundImage = `url("${signature.url}")`;
    },
    onTap: (x, y) => {
      const page = views.get(current);
      return page && signature ? { ...tapBox(x, y, page, signature.ratio), kind: 'picture' } : null;
    },
  });
  const pageImg = h('img', { class: 'editpage', alt: '', decoding: 'async' });
  const stage = h('div', { class: 'editstage' }, pageImg, layer.element);
  const name = h('p', { class: 'editname' });
  const where = h('span', { class: 'editpager__where', role: 'status', 'aria-live': 'polite' });
  const status = h('p', { class: 'editstatus', role: 'status', 'aria-live': 'polite' });
  const hint = h('p', { class: 'edithint' });
  const sample = h('img', { class: 'signsample', alt: t('Your signature') });
  const addButton = button(t('Add in the middle'), { kind: 'secondary', size: 'sm', icon: 'plus', onClick: () => layer.add() });
  const everyButton = button(t('Put on every page'), { kind: 'secondary', size: 'sm', icon: 'copy', onClick: onEveryPage });
  const removeButton = button(t('Remove'), { kind: 'quiet', size: 'sm', icon: 'trash', ariaLabel: t('Remove the chosen signature'), onClick: () => layer.removeSelected() });
  const prevButton = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page'), onClick: () => showPage(current - 1) });
  const nextButton = button(t('Next'), { kind: 'secondary', size: 'sm', icon: 'forward', ariaLabel: t('Next page'), onClick: () => showPage(current + 1) });
  const goButton = button(t('Save the signed PDF'), { kind: 'primary', size: 'lg', icon: 'check-small', onClick: produce });
  const changeButton = button(t('Change the signature'), { kind: 'quiet', size: 'sm', icon: 'edit', onClick: showMaker });
  const pager = h('div', { class: 'editpager' }, prevButton, where, nextButton);
  const placer = h(
    'div',
    { class: 'editeditor', hidden: true },
    name,
    h('div', { class: 'signmine' }, sample, changeButton),
    hint,
    pager,
    h('div', { class: 'toolbar edititems' }, addButton, everyButton, removeButton),
    stage,
    status,
    h('div', { class: 'editactions' }, goButton, button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset })),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Your PDF and your signature stay on this device.')),
  );

  const zone = dropZone({
    title: t('Drop the PDF to sign here'),
    touchTitle: t('Choose the PDF to sign'),
    hint: t('Then you draw or type your signature and tap the page where it goes.'),
    buttonLabel: t('Choose a PDF'),
    icon: 'signature',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => opener.open(files[0], rejected[0]),
  });
  makerActions.append(backToPage);
  const view = h('section', { class: 'work editwork signwork', 'aria-label': t('Sign PDF') }, problems, zone, locked, maker, placer, working, done);
  root.append(view);

  // On a phone the page is the screen from the start (phone-shell.ts, docs/DESIGN.md): the bar has Draw, Type, Photo
  // and Every page. Draw and Type show the pad or the typed name over the page, with the inks, the kinds of letters,
  // Clear and Use in the bar and the name as the slim line; Use puts the signature in the middle of the page. The pad,
  // the name and the buttons are the computer's own, lent to the phone's bars.
  let making: '' | 'draw' | 'type' = '';
  const typedBox = typedPreview.parentElement as HTMLElement;
  const typedLabel = h('label', { class: 'studio__slimlabel', for: 'sign-name', text: t('Your name') });
  function startMaking(next: 'draw' | 'type') {
    making = next;
    setWay(next);
    phone.lend(next === 'draw' ? pad.element : typedBox, phone.over);
    pad.element.hidden = next !== 'draw';
    typedBox.hidden = next !== 'type';
    phone.cover(true);
    if (next === 'draw') pad.paint();
    else paintTypedPreview();
    phone.paint();
    if (next === 'type') typed.focus();
  }
  function stopMaking() {
    making = '';
    pad.element.hidden = false;
    typedBox.hidden = false;
    phone.cover(false);
  }
  const phone = createPhoneShell<EditReport>({
    ctx,
    editor: placer,
    name: t('Sign'),
    stage,
    pager,
    zoomCancel: (pointerId) => layer.element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId })),
    menu: [{ label: t('Choose another PDF'), icon: 'open', run: () => reset() }],
    changed: () => spots.size > 0,
    close: () => reset(),
    entries: (): Entry[] => {
      const back: Entry = { id: 'back', label: t('Back'), icon: 'back', run: () => stopMaking() };
      const inks = INKS.map(([value, label]): Entry => ({ id: `ink-${value}`, label: t(label), icon: 'colour', pressed: ink === value, run: () => setInk(value) }));
      if (making === 'draw') {
        return [back, ...inks, { id: 'clear', label: t('Clear'), aria: t('Clear the drawing'), icon: 'clear', disabled: !pad.strokes.length, run: () => pad.clear() }, { id: 'use', label: t('Use'), aria: t('Use this signature'), icon: 'check-small', primary: pad.strokes.length > 0, disabled: !pad.strokes.length, run: () => void useMade() }];
      }
      if (making === 'type') {
        phone.line('name', () => {
          phone.lend(typed, phone.slim);
          return [typedLabel, typed];
        }, undefined, true);
        const ready = !!typed.value.trim();
        return [back, ...inks, ...HANDS.map(([value, label]): Entry => ({ id: `hand-${value}`, label: t(label), icon: 'text', pressed: hand === value, run: () => setHand(value) })), { id: 'use', label: t('Use'), aria: t('Use this signature'), icon: 'check-small', primary: ready, disabled: !ready, run: () => void useMade() }];
      }
      if (signature && !layer.boxes.length && !spots.size) phone.words('tap', t('Tap the page where your signature goes.'));
      else if (spots.size) phone.words('on', status.textContent ?? '');
      return [
        { id: 'draw', label: t('Draw'), aria: t('Draw your signature'), icon: 'signature', run: () => startMaking('draw') },
        { id: 'type', label: t('Type'), aria: t('Type your name as a signature'), icon: 'text', run: () => startMaking('type') },
        { id: 'photo', label: t('Photo'), aria: t('Photo of your signature'), icon: 'image', run: () => photoInput.click() },
        ...(pageCount > 1 ? [{ id: 'every', label: t('Every page'), aria: t('Put on every page'), icon: 'copy' as const, disabled: layer.boxes.length === 0, run: onEveryPage }] : []),
        { id: 'add', label: t('Add'), aria: t('Add in the middle'), icon: 'plus', disabled: !signature, run: () => layer.add() },
        { id: 'remove', label: t('Remove'), aria: t('Remove the chosen signature'), icon: 'trash', disabled: layer.selected < 0, run: () => layer.removeSelected() },
      ];
    },
    save: {
      key: () => JSON.stringify([signature?.url, [...spots]]),
      missing: () => (!signature ? t('Make your signature first: Draw, Type or Photo.') : spots.size ? '' : t('Tap the page where your signature goes.')),
      // The saved copy is opened again and checked each time it is made: a large file is made on the press.
      cheap: () => fileSize < 8_000_000,
      make: async () => engine.call<EditReport>('edit', { id: DOC, items: await signList() }),
      file: (report) => ({ name: outName, bytes: report.bytes, mime: MIME }),
      show: (report, saved) => showResult(report, saved),
      fail: (error) => problems.replaceChildren(notice('error', messageOf(error))),
    },
  });

  function show(mode: 'empty' | 'locked' | 'make' | 'place' | 'working' | 'done') {
    zone.hidden = mode !== 'empty';
    locked.hidden = mode !== 'locked';
    maker.hidden = mode !== 'make';
    placer.hidden = mode !== 'place';
    working.hidden = mode !== 'working';
    done.hidden = mode !== 'done';
    host.busy(mode !== 'empty');
    if (mode === 'place') phone.sync();
  }

  /** Forgets the PDF. The signature is kept, so the next PDF can be signed with the same one. */
  function forget() {
    turn++;
    for (const v of views.values()) URL.revokeObjectURL(v.url);
    views.clear();
    spots.clear();
    pageCount = 0;
    current = 0;
    layer.reset(1, 1);
    pageImg.removeAttribute('src');
    if (making) stopMaking();
    phone.reset();
  }
  function reset() {
    forget();
    engine.call('reset').catch(() => {});
    problems.replaceChildren();
    done.replaceChildren();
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
      pageCount = info.pages;
      fileName = file.name;
      fileSize = file.size;
      const dot = file.name.lastIndexOf('.');
      outName = cleanFileName(`${dot > 0 ? file.name.slice(0, dot) : file.name}-signed.pdf`, 'signed.pdf');
      name.textContent = file.name;
      (maker.querySelector('.signmaker__name') as HTMLElement).textContent = file.name;
      // A phone shows the page at once, and the signature is made from its bar.
      if (signature || phone.wants()) await showPlacing();
      else showMaker();
    },
  });
  acceptDrops(view, manifest.accepts, (files, rejected) => opener.open(files[0], rejected[0]));
  host.onFiles((files) => opener.open(files[0]));
  host.primary(null);

  function showMaker() {
    problems.replaceChildren();
    show('make');
    pad.paint();
    refreshMaker();
    host.reveal();
  }

  async function showPlacing() {
    if (!signature && !phone.wants()) return;
    if (making) stopMaking();
    if (signature) sample.src = signature.url;
    hint.textContent = t(host.touch ? msg('Tap the page where your signature should go. Drag it to move it, or its corner to change its size.') : msg('Click the page where your signature should go. Drag it to move it, or its corner to change its size.'));
    await showPage(current);
    show('place');
    refresh();
    host.reveal();
  }

  /** Gives every box the signature's shape, and remembers where the signatures of this page are. */
  function keep() {
    const page = views.get(current);
    if (!page || !signature) return;
    let reshaped = false;
    for (const box of layer.boxes) {
      const fit = fitToShape(box, signature.ratio);
      if (Math.abs(fit.w - box.w) > 0.01 || Math.abs(fit.h - box.h) > 0.01 || box.kind !== 'picture') {
        Object.assign(box, fit, { kind: 'picture' });
        reshaped = true;
      }
    }
    if (reshaped) layer.redraw();
    if (layer.boxes.length) spots.set(current, layer.boxes.map((b) => toSpot(b, page)));
    else spots.delete(current);
    refresh();
  }

  /** Puts this page's signatures on every other page too, in the same spot. */
  function onEveryPage() {
    const mine = spots.get(current);
    if (!mine?.length) return;
    for (let i = 0; i < pageCount; i++) if (i !== current) spots.set(i, mine.map((s) => ({ ...s })));
    refresh();
    status.focus();
  }

  function refresh() {
    let count = 0;
    for (const list of spots.values()) count += list.length;
    status.textContent = count ? t('Your signature is on {pages}.', { pages: plural(spots.size, 'page') }) : t('Your signature is not on a page yet.');
    where.textContent = t('Page {n} of {count}', { n: current + 1, count: pageCount });
    pager.hidden = pageCount < 2;
    everyButton.hidden = pageCount < 2;
    hint.hidden = layer.boxes.length > 0;
    prevButton.disabled = current <= 0;
    nextButton.disabled = current >= pageCount - 1;
    removeButton.disabled = layer.selected < 0;
    everyButton.disabled = layer.boxes.length === 0;
    goButton.disabled = count === 0;
    if (phone.on()) phone.paint();
    else if (!placer.hidden) host.primary({ label: t('Save the signed PDF'), enabled: count > 0, run: produce, element: goButton });
  }

  async function showPage(index: number) {
    if (index < 0 || index >= pageCount) return;
    const mine = turn;
    let page = views.get(index);
    if (!page) {
      try {
        const thumb = await engine.call<Thumbnail>('thumbnail', { id: DOC, page: index, width: PAGE_WIDTH });
        if (mine !== turn) return;
        page = { url: URL.createObjectURL(new Blob([thumb.bytes as BlobPart], { type: 'image/jpeg' })), width: thumb.width, height: thumb.height };
        views.set(index, page);
      } catch (error) {
        if (mine === turn) problems.replaceChildren(notice('error', messageOf(error)));
        return;
      }
    }
    if (mine !== turn) return;
    current = index;
    pageImg.src = page.url;
    pageImg.width = page.width;
    pageImg.height = page.height;
    pageImg.alt = fileName ? t('Page {n} of {name}', { n: index + 1, name: fileName }) : t('Page {n} of the PDF', { n: index + 1 });
    stage.style.maxWidth = `min(100%, ${page.width}px, calc(44rem * ${(page.width / page.height).toFixed(4)}))`;
    const ratio = signature?.ratio ?? 1;
    layer.reset(page.width, page.height, (spots.get(index) ?? []).map((s) => ({ ...toDots(s, page!, ratio), kind: 'picture' })));
    phone.shape(page.width, page.height);
    refresh();
  }

  /** The signature on every page it was put on, for the engine. */
  async function signList(): Promise<EditItem[]> {
    const list: EditItem[] = [];
    if (!signature) return list;
    for (const [page, list0] of spots) {
      // A page that was never looked at ("Put on every page") is measured now, so the signature keeps its shape on it.
      const size = views.get(page) ?? (await engine.call<{ width: number; height: number }>('pageSize', { id: DOC, page }));
      for (const spot of list0) list.push({ page, kind: 'picture', picture: signature.bytes, ...onPage(spot, size, signature.ratio) });
    }
    return list.sort((a, b) => a.page - b.page);
  }

  async function produce() {
    if (!signature) return;
    host.primary(null);
    problems.replaceChildren();
    const bar = progressBar();
    working.replaceChildren(bar.element);
    show('working');
    try {
      const list = await signList();
      showResult(await engine.call<EditReport>('edit', { id: DOC, items: list }, { onProgress: (f, note) => bar.set(f, note) }));
    } catch (error) {
      show('place');
      problems.replaceChildren(notice('error', messageOf(error)));
      refresh();
    }
  }

  function showResult(report: EditReport, saved = false) {
    const save = () => host.save(outName, report.bytes, MIME);
    const card = resultCard({
      title: saved ? t('Your signed PDF is saved') : t('Your signed PDF is ready'),
      meta: `${outName} · ${plural(pageCount, 'page')} · ${formatBytes(report.bytes.length)}`,
      canShare: host.canShare,
      onDownload: save,
      onShare: () => host.share(outName, report.bytes, MIME),
      againLabel: t('Sign another PDF'),
      onAgain: reset,
    });
    if (saved) card.downloadButton.querySelector('span')!.textContent = t('Download again');
    const back = button(t('Move the signature'), {
      kind: 'quiet',
      size: 'lg',
      icon: 'back',
      onClick: () => {
        show('place');
        refresh();
        host.reveal();
      },
    });
    card.element.querySelector('.result__actions')!.append(back);
    done.replaceChildren(
      card.element,
      h('p', { class: 'editdone__note' }, `${t('Your signature was placed on {pages}.', { pages: plural(report.pages, 'page') })} `, h('strong', { text: t('The saved copy was opened again and checked.') })),
      h('p', { class: 'editdone__note', text: t('The signature is a picture on the page, as if you had signed a printed copy and scanned it. Everything else in the PDF is as it was.') }),
    );
    show('done');
    host.primary({ label: saved ? t('Download again') : t('Download'), enabled: true, run: save, element: card.downloadButton });
    host.reveal();
    card.downloadButton.focus();
  }
}
