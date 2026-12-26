// SPDX-License-Identifier: AGPL-3.0-or-later
// Redact PDF's screen. The person goes through the pages, draws boxes over what
// should not be read, and gets a copy with those parts removed and checked.
// The PDF work happens in the worker (the shared PDF engine).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, h, icon, messageOf, notice, plural, progressBar, resultCard } from '@usethiskit/tool-sdk/ui';
import { createBoxLayer, type Box } from '@usethiskit/tool-sdk/boxlayer';
import type { Entry } from '@usethiskit/tool-sdk/phonebars';
import { createPhoneShell } from '@usethiskit/pdf-engine/phone-shell';
import type { PdfInfo, RedactMark, RedactReport, Thumbnail } from '@usethiskit/pdf-engine';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

const DOC = 'doc';
const MIME = 'application/pdf';
/** How wide a page is drawn, in dots. Wide enough to read small print. */
const PAGE_WIDTH = 1100;

interface PageView {
  url: string;
  width: number;
  height: number;
}

export function mount({ root, host, engine }: FrameContext): void {
  let source: File | null = null;
  let pageCount = 0;
  let current = 0;
  let outName = 'redacted.pdf';
  let turn = 0;
  const views = new Map<number, PageView>();
  /** The boxes of each page, in the dots of that page's picture. */
  const marks = new Map<number, Box[]>();

  const whenEngine = (async () => {
    const wasm = await host.asset('mupdf');
    await engine.call('init', { wasm }, { transfer: [wasm] });
  })();
  whenEngine.catch(() => {});

  let shape: 'box' | 'oval' = 'box';
  const layer = createBoxLayer({ onChange: keep, onEmpty: () => addButton.focus(), noun: t('Covered part'), shape: () => shape });
  const setShape = (value: 'box' | 'oval') => {
    shape = value;
    shapeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((['box', 'oval'] as const)[i] === shape)));
  };
  const shapeButtons: HTMLElement[] = (['box', 'oval'] as const).map((value) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === shape), onclick: () => setShape(value) }, value === 'box' ? t('Rectangle') : t('Oval')));
  layer.element.classList.add('boxlayer-solid');
  const picture = h('img', { class: 'redactpage', alt: '', decoding: 'async' });
  const stage = h('div', { class: 'redactstage' }, picture, layer.element);
  const name = h('p', { class: 'redactname' });
  const where = h('span', { class: 'redactpager__where', role: 'status', 'aria-live': 'polite' });
  const status = h('p', { class: 'redactstatus', role: 'status', 'aria-live': 'polite' });
  const problems = h('div', { class: 'redactnotes' });

  const prevButton = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page'), onClick: () => showPage(current - 1) });
  const nextButton = button(t('Next'), { kind: 'secondary', size: 'sm', icon: 'forward', ariaLabel: t('Next page'), onClick: () => showPage(current + 1) });
  const pager = h('div', { class: 'redactpager' }, prevButton, where, nextButton);
  const addButton = button(t('Add a box'), { kind: 'secondary', size: 'sm', icon: 'plus', onClick: () => layer.add() });
  const removeButton = button(t('Remove box'), { kind: 'quiet', size: 'sm', icon: 'trash', onClick: () => layer.removeSelected() });
  const clearButton = button(t('Remove all on this page'), { kind: 'quiet', size: 'sm', icon: 'clear', onClick: () => layer.clear() });
  const goButton = button(t('Redact'), { kind: 'primary', size: 'lg', icon: 'check-small', onClick: produce });
  const otherButton = button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset });

  const zone = dropZone({
    title: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    hint: t('Cover names, numbers and addresses. They are removed from the file, not just hidden.'),
    buttonLabel: t('Choose a PDF'),
    icon: 'pdf',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => loadFile(files[0], rejected[0]),
  });
  const locked = h('div', { class: 'redactlocked', hidden: true });
  const editor = h(
    'div',
    { class: 'redacteditor', hidden: true },
    name,
    h('div', { class: 'toolbar' }, h('div', { class: 'segmented', role: 'group', 'aria-label': t('Shape of the next box') }, ...shapeButtons), h('span', { class: 'toolbar__gap' }), addButton, removeButton, clearButton),
    h('p', { class: 'redacthint', text: host.touch ? t('Drag a finger across the page to cover a part, as wide or as tall as you need. Drag a box to move it.') : t('Drag across the page to cover a part, as wide or as tall as you need. Drag a box to move it, or its corner to resize it.') }),
    pager,
    stage,
    status,
    h('div', { class: 'redactactions' }, goButton, otherButton),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  const working = h('div', { class: 'redactworking', hidden: true });
  const done = h('div', { class: 'redactdone', hidden: true });
  const view = h('section', { class: 'work redactwork', 'aria-label': t('Redact PDF') }, problems, zone, locked, editor, working, done);
  root.append(view);
  acceptDrops(view, manifest.accepts, (files, rejected) => loadFile(files[0], rejected[0]));
  host.onFiles((files) => loadFile(files[0]));
  host.primary(null);

  // On a phone the editor is a dark screen with the page in the middle and one bar of options (phone-shell.ts,
  // docs/DESIGN.md). The bar works the controls above; one press on Save makes and saves the redacted copy.
  const phone = createPhoneShell<RedactReport>({
    ctx: { root, host, engine },
    editor,
    name: t('Redact'),
    stage,
    pager,
    zoomCancel: (pointerId) => layer.element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId })),
    menu: [{ label: t('Choose another PDF'), icon: 'open', run: () => reset() }],
    changed: () => marks.size > 0,
    close: () => reset(),
    entries: (): Entry[] => {
      if (marks.size) phone.words('covered', status.textContent ?? '');
      return [
        { id: 'box', label: t('Rectangle'), icon: 'rectangle', pressed: shape === 'box', run: () => setShape('box') },
        { id: 'oval', label: t('Oval'), icon: 'oval', pressed: shape === 'oval', run: () => setShape('oval') },
        { id: 'add', label: t('Add'), aria: t('Add a box'), icon: 'plus', run: () => layer.add() },
        { id: 'remove', label: t('Remove'), aria: t('Remove box'), icon: 'trash', disabled: layer.selected < 0, run: () => layer.removeSelected() },
        { id: 'clear', label: t('Clear'), aria: t('Remove all on this page'), icon: 'clear', disabled: layer.boxes.length === 0, run: () => layer.clear() },
      ];
    },
    save: {
      key: () => JSON.stringify([...marks].map(([page, boxes]) => [page, boxes.map((b) => [b.x, b.y, b.w, b.h, b.shape])])),
      missing: () => (marks.size ? '' : t('Drag a finger across the part to black out.')),
      // The redacted copy is opened again and checked each time it is made: a large file is made on the press.
      cheap: () => (source?.size ?? 0) < 8_000_000,
      make: () => engine.call<RedactReport>('redact', { id: DOC, marks: markList() }),
      file: (report) => ({ name: outName, bytes: report.bytes, mime: MIME }),
      show: (report, saved) => showResult(report, saved),
      fail: (error) => problems.replaceChildren(notice('error', messageOf(error))),
    },
  });

  function show(mode: 'empty' | 'locked' | 'edit' | 'working' | 'done') {
    zone.hidden = mode !== 'empty';
    locked.hidden = mode !== 'locked';
    editor.hidden = mode !== 'edit';
    working.hidden = mode !== 'working';
    done.hidden = mode !== 'done';
    host.busy(mode !== 'empty');
    if (mode === 'edit') phone.sync();
  }

  function forget() {
    turn++;
    for (const v of views.values()) URL.revokeObjectURL(v.url);
    views.clear();
    marks.clear();
    pageCount = 0;
    current = 0;
    layer.reset(1, 1);
    picture.removeAttribute('src');
    phone.reset();
  }

  function reset() {
    forget();
    source = null;
    engine.call('reset').catch(() => {});
    problems.replaceChildren();
    done.replaceChildren();
    host.primary(null);
    show('empty');
    host.reveal();
  }

  async function loadFile(file: File | undefined, rejected?: File, password?: string) {
    if (!file) {
      if (rejected) problems.replaceChildren(notice('error', t('"{name}" is not a PDF. This tool takes PDF files.', { name: rejected.name })));
      return;
    }
    problems.replaceChildren();
    forget();
    const mine = turn;
    try {
      await whenEngine;
      const bytes = await file.arrayBuffer();
      const info = await engine.call<PdfInfo>('open', { id: DOC, bytes, password }, { transfer: [bytes] });
      if (mine !== turn) return;
      source = file;
      if (info.needsPassword) {
        askPassword(file, false);
        return;
      }
      pageCount = info.pages;
      const dot = file.name.lastIndexOf('.');
      outName = cleanFileName(`${dot > 0 ? file.name.slice(0, dot) : file.name}-redacted.pdf`, 'redacted.pdf');
      name.textContent = file.name;
      if (info.repaired) problems.replaceChildren(notice('warn', t('This file was damaged and has been repaired to open it. Check the result with extra care.')));
      await showPage(0);
      if (mine !== turn) return;
      show('edit');
      host.reveal();
    } catch (error) {
      if (mine !== turn) return;
      if ((error as { code?: string }).code === 'wrong-password') {
        askPassword(file, true);
        return;
      }
      source = null;
      show('empty');
      problems.replaceChildren(notice('error', `"${file.name}": ${messageOf(error)}`));
    }
  }

  function askPassword(file: File, wrong: boolean) {
    const input = h('input', { class: 'pwrow__input', type: 'password', autocomplete: 'off', placeholder: t('Password'), 'aria-label': t('Password for {name}', { name: file.name }) });
    const open = () => loadFile(file, undefined, input.value);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') open();
    });
    locked.replaceChildren(
      h(
        'div',
        { class: 'pwrow' },
        h('span', { class: 'tile tile-sm' }, icon('lock-key', 20)),
        h('p', { class: 'pwrow__text' }, h('strong', { text: file.name }), wrong ? ' That password did not work. Try again.' : ' is locked with a password. It is checked on this device only.'),
        input,
        button(t('Open'), { kind: 'primary', size: 'sm', onClick: open }),
      ),
      button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset }),
    );
    show('locked');
    input.focus();
  }

  /** Remembers the boxes of the page on screen, and brings the words and buttons up to date. */
  function keep() {
    if (pageCount) {
      if (layer.boxes.length) marks.set(current, layer.boxes.map((b) => ({ ...b })));
      else marks.delete(current);
    }
    refresh();
  }

  function refresh() {
    let parts = 0;
    for (const list of marks.values()) parts += list.length;
    const pages = marks.size;
    status.textContent = parts ? t('{parts} covered on {pages}.', { parts: plural(parts, 'part'), pages: plural(pages, 'page') }) : t('Nothing is covered yet. Drag across the page, or press Add a box.');
    where.textContent = t('Page {n} of {count}', { n: current + 1, count: pageCount });
    prevButton.disabled = current <= 0;
    nextButton.disabled = current >= pageCount - 1;
    removeButton.disabled = layer.selected < 0;
    clearButton.disabled = layer.boxes.length === 0;
    goButton.disabled = parts === 0;
    goButton.querySelector('span')!.textContent = parts > 1 ? t('Redact {n} parts', { n: parts }) : t('Redact this part');
    if (phone.on()) phone.paint();
    else host.primary({ label: goButton.textContent ?? t('Redact'), enabled: parts > 0, run: produce, element: goButton });
  }

  async function showPage(index: number) {
    if (index < 0 || index >= pageCount) return;
    const mine = turn;
    let page = views.get(index);
    if (!page) {
      try {
        const t = await engine.call<Thumbnail>('thumbnail', { id: DOC, page: index, width: PAGE_WIDTH });
        if (mine !== turn) return;
        page = { url: URL.createObjectURL(new Blob([t.bytes as BlobPart], { type: 'image/jpeg' })), width: t.width, height: t.height };
        views.set(index, page);
      } catch (error) {
        if (mine === turn) problems.replaceChildren(notice('error', messageOf(error)));
        return;
      }
    }
    // The page on screen changes only now, when its picture is here. Until then the boxes still belong to the page before.
    if (mine !== turn) return;
    current = index;
    picture.src = page.url;
    picture.width = page.width;
    picture.height = page.height;
    picture.alt = source ? t('Page {n} of {name}', { n: index + 1, name: source.name }) : t('Page {n} of the PDF', { n: index + 1 });
    // Shown no wider than its own dots, and not much taller than a screen, so the page around it can still be scrolled.
    stage.style.maxWidth = `min(100%, ${page.width}px, calc(44rem * ${(page.width / page.height).toFixed(4)}))`;
    layer.reset(page.width, page.height, marks.get(index) ?? []);
    phone.shape(page.width, page.height);
    refresh();
  }

  /** The covered parts of every page, as parts of the page. */
  function markList(): RedactMark[] {
    const list: RedactMark[] = [];
    for (const [page, boxes] of marks) {
      const size = views.get(page);
      if (!size) continue;
      for (const b of boxes) list.push({ page, x: b.x / size.width, y: b.y / size.height, w: b.w / size.width, h: b.h / size.height, oval: b.shape === 'oval' });
    }
    return list;
  }

  async function produce() {
    const list = markList();
    if (!list.length) return;
    host.primary(null);
    problems.replaceChildren();
    const bar = progressBar();
    working.replaceChildren(bar.element);
    show('working');
    try {
      const report = await engine.call<RedactReport>('redact', { id: DOC, marks: list }, { onProgress: (f, note) => bar.set(f, note) });
      showResult(report);
    } catch (error) {
      show('edit');
      problems.replaceChildren(notice('error', messageOf(error)));
      refresh();
    }
  }

  function showResult(report: RedactReport, saved = false) {
    const save = () => host.save(outName, report.bytes, MIME);
    const card = resultCard({
      title: saved ? t('Your PDF is saved') : t('Your PDF is ready'),
      meta: `${outName} · ${plural(pageCount, 'page')}`,
      size: { after: report.bytes.length },
      canShare: host.canShare,
      onDownload: save,
      onShare: () => host.share(outName, report.bytes, MIME),
      againLabel: t('Choose another PDF'),
      onAgain: reset,
    });
    if (saved) card.downloadButton.querySelector('span')!.textContent = t('Download again');
    const back = button(t('Change the boxes'), { kind: 'quiet', size: 'lg', icon: 'back', onClick: () => { show('edit'); refresh(); host.reveal(); } });
    card.element.querySelector('.result__actions')!.append(back);
    const also = [report.notes ? plural(report.notes, 'note') : '', report.links ? plural(report.links, 'link') : '', report.fields ? plural(report.fields, 'form box', 'form boxes') : ''].filter(Boolean);
    const said = { parts: plural(report.marks, 'part'), pages: plural(report.pages, 'page'), letters: plural(report.letters, 'letter or digit', 'letters and digits') };
    done.replaceChildren(
      card.element,
      h(
        'p',
        { class: 'redactdone__note' },
        (report.marks === 1 ? t('{parts} on {pages} was removed from the file itself, with {letters} under it.', said) : t('{parts} on {pages} were removed from the file itself, with {letters} under them.', said)) + ' ',
        also.length ? `${t('Also removed, because a box touched them: {list}.', { list: also.join(', ') })} ` : '',
        h('strong', { text: t('The saved copy was opened again and checked: nothing readable is left under the boxes.') }),
      ),
      h('p', { class: 'redactdone__note', text: t('Only what you covered was removed. The same words on another page, in a bookmark or in the title of the file are still there.') }),
    );
    show('done');
    host.primary({ label: saved ? t('Download again') : t('Download'), enabled: true, run: save, element: card.downloadButton });
    host.reveal();
    card.downloadButton.focus();
  }
}
