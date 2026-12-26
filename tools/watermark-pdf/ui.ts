// SPDX-License-Identifier: AGPL-3.0-or-later
// Watermark PDF's screen. The person opens a PDF, types the words, chooses how they look, and sees a page
// with the words on it before saving. The picture of the page comes from the PDF engine, which draws the
// watermark exactly as it will be saved. All PDF work happens in the worker (the shared PDF engine).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, formatBytes, h, icon, messageOf, notice, plural, progressBar, resultCard } from '@usethiskit/tool-sdk/ui';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import type { Entry } from '@usethiskit/tool-sdk/phonebars';
import { createPhoneShell } from '@usethiskit/pdf-engine/phone-shell';
import { canDrawAsText } from '@usethiskit/pdf-engine/edit-text';
import type { Thumbnail, WatermarkOptions, WatermarkReport } from '@usethiskit/pdf-engine';
import type { WatermarkAngle, WatermarkColour, WatermarkPosition, WatermarkSize, WatermarkStrength } from '@usethiskit/pdf-engine/watermark-place';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

const DOC = 'doc';
const MIME = 'application/pdf';
const PAGE_WIDTH = 900;

const POSITIONS: [WatermarkPosition, string][] = [['middle', msg('Middle')], ['top', msg('Top')], ['bottom', msg('Bottom')], ['all', msg('All over')]];
const ANGLES: [WatermarkAngle, string][] = [['up', msg('Slanted up')], ['flat', msg('Flat')], ['down', msg('Slanted down')]];
const SIZES: [WatermarkSize, string][] = [['small', msg('Small')], ['medium', msg('Medium')], ['large', msg('Large')]];
const STRENGTHS: [WatermarkStrength, string][] = [['light', msg('Faint')], ['medium', msg('Medium')], ['strong', msg('Strong')]];
const COLOURS: [WatermarkColour, string, string][] = [['grey', msg('Grey'), '#595961'], ['red', msg('Red'), '#c71a1a'], ['blue', msg('Blue'), '#1a40bf']];
/** Words many people want. Pressing one puts it in the box. */
const IDEAS: string[] = [msg('Copy'), msg('Draft'), msg('Confidential')];

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;
  let pageCount = 0;
  let current = 0;
  let outName = 'watermarked.pdf';
  let fileName = '';
  let fileSize = 0;
  /** Counts the files opened, so that a picture made for an earlier file is never shown for a later one. */
  let turn = 0;
  /** Counts the previews asked for, so that only the newest is shown. */
  let asked = 0;
  let timer = 0;
  let shown = '';
  const look: Omit<WatermarkOptions, 'text' | 'picture'> = { position: 'middle', angle: 'up', size: 'large', strength: 'medium', colour: 'grey' };

  const problems = h('div', { class: 'editnotes' });
  const locked = h('div', { class: 'editlocked', hidden: true });
  const working = h('div', { class: 'editworking', hidden: true });
  const done = h('div', { class: 'editdone', hidden: true });

  const words = h('input', { class: 'markwords', id: 'mark-words', type: 'text', autocomplete: 'off', maxlength: '120', placeholder: t('For example: Copy, or a name and a date') });
  const name = h('p', { class: 'editname' });
  const where = h('span', { class: 'editpager__where', role: 'status', 'aria-live': 'polite' });
  const status = h('p', { class: 'editstatus', role: 'status', 'aria-live': 'polite' });
  const pageImg = h('img', { class: 'editpage', alt: '', decoding: 'async' });
  const stage = h('div', { class: 'editstage markstage' }, pageImg);
  const prevButton = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page'), onClick: () => showPage(current - 1) });
  const nextButton = button(t('Next'), { kind: 'secondary', size: 'sm', icon: 'forward', ariaLabel: t('Next page'), onClick: () => showPage(current + 1) });
  const pager = h('div', { class: 'editpager' }, prevButton, where, nextButton);
  const goButton = button(t('Add the watermark'), { kind: 'primary', size: 'lg', icon: 'check-small', onClick: produce });

  /** A row of buttons of which one is chosen. Choosing draws the page again. */
  function choice<T extends string>(label: string, values: readonly (readonly [T, string, string?])[], get: () => T, set: (value: T) => void): HTMLElement {
    const buttons = values.map(([value, text]) =>
      h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === get()), onclick: () => {
        set(value);
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(values[i][0] === get())));
        later(0);
      } }, t(text)),
    );
    return h('div', { class: 'markchoice' }, h('span', { class: 'markchoice__name', text: t(label) }), h('div', { class: 'segmented', role: 'group', 'aria-label': t(label) }, ...buttons));
  }

  const ideas = h(
    'div',
    { class: 'markideas' },
    ...IDEAS.map((idea) =>
      button(t(idea), { kind: 'quiet', size: 'sm', ariaLabel: t('Use the word "{word}"', { word: t(idea) }), onClick: () => {
        words.value = t(idea);
        later(0);
        refresh();
      } }),
    ),
  );
  words.addEventListener('input', () => {
    later(250);
    refresh();
  });
  words.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !goButton.disabled) void produce();
  });

  const zone = dropZone({
    title: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    hint: t('Then you type the words that go across its pages, and see them before you save.'),
    buttonLabel: t('Choose a PDF'),
    icon: 'pdf',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => opener.open(files[0], rejected[0]),
  });
  const editor = h(
    'div',
    { class: 'editeditor', hidden: true },
    name,
    h('div', { class: 'markfield' }, h('label', { for: 'mark-words', text: t('Words for the watermark') }), words),
    ideas,
    // The page and the choices are side by side on a wide screen, so the page is in view while a choice is
    // made. On a phone the page comes first, small, right under the words, and the choices follow.
    h(
      'div',
      { class: 'marklayout' },
      h(
        'div',
        { class: 'markchoices' },
        choice(msg('Place'), POSITIONS, () => look.position, (v) => (look.position = v)),
        choice(msg('Slant'), ANGLES, () => look.angle, (v) => (look.angle = v)),
        choice(msg('Size'), SIZES, () => look.size, (v) => (look.size = v)),
        choice(msg('Strength'), STRENGTHS, () => look.strength, (v) => (look.strength = v)),
        choice(msg('Colour'), COLOURS, () => look.colour, (v) => (look.colour = v)),
      ),
      h('div', { class: 'markpage' }, status, pager, stage),
    ),
    h('div', { class: 'editactions' }, goButton, button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset })),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  const view = h('section', { class: 'work editwork markwork', 'aria-label': t('Watermark PDF') }, problems, zone, locked, editor, working, done);
  root.append(view);

  // On a phone the editor is a dark screen: the page with the watermark in the middle, the words as the slim line,
  // and one bar with Place, Slant, Size, Colour and Strength, each of which opens its choices in the bar, Back first
  // (phone-shell.ts, docs/DESIGN.md). A choice presses the computer's own button, so both layouts do the same thing.
  type Sub = '' | 'words' | 'position' | 'angle' | 'size' | 'colour' | 'strength';
  let sub: Sub = '';
  const SUBS: [Exclude<Sub, '' | 'words'>, string, Entry['icon'], readonly (readonly [string, string, string?])[]][] = [
    ['position', msg('Place'), 'place', POSITIONS],
    ['angle', msg('Slant'), 'straighten', ANGLES],
    ['size', msg('Size'), 'resize', SIZES],
    ['colour', msg('Colour'), 'colour', COLOURS],
    ['strength', msg('Strength'), 'contrast', STRENGTHS],
  ];
  /** Presses the computer's button for a choice, by the name of its group and the words on it. */
  const pressChoice = (group: string, words: string) => [...editor.querySelectorAll<HTMLButtonElement>(`[role="group"][aria-label="${CSS.escape(t(group))}"] button`)].find((b) => b.textContent === t(words))?.click();
  const phoneLabel = h('label', { class: 'studio__slimlabel', for: 'mark-words', text: t('Words') });
  const phone = createPhoneShell<WatermarkReport>({
    ctx,
    editor,
    name: t('Watermark'),
    stage,
    pager,
    zoomCancel: () => {},
    menu: [{ label: t('Choose another PDF'), icon: 'open', run: () => reset() }],
    changed: () => !!text(),
    close: () => reset(),
    entries: (): Entry[] => {
      phone.line('words', () => {
        phone.lend(words, phone.slim);
        return [phoneLabel, words];
      }, undefined, true);
      const back: Entry = { id: 'back', label: t('Back'), icon: 'back', run: () => { sub = ''; } };
      if (sub === 'words') return [back, ...IDEAS.map((idea): Entry => ({ id: `idea-${idea.toLowerCase()}`, label: t(idea), aria: t('Use the word "{word}"', { word: t(idea) }), icon: 'text', run: () => { words.value = t(idea); later(0); refresh(); } }))];
      const open = SUBS.find((s) => s[0] === sub);
      if (open) return [back, ...open[3].map(([value, label]): Entry => ({ id: `${open[0]}-${value}`, label: t(label), icon: open[2], pressed: look[open[0]] === value, run: () => pressChoice(open[1], label) }))];
      return [
        ...SUBS.map(([id, label, glyph]): Entry => ({ id, label: t(label), icon: glyph, run: () => { sub = id; } })),
        { id: 'words', label: t('Ideas'), aria: t('Ideas for the words'), icon: 'text', run: () => { sub = 'words'; } },
      ];
    },
    save: {
      key: () => JSON.stringify([text(), look]),
      missing: () => (text() ? '' : t('Type the words for the watermark.')),
      // The saved copy is opened again and checked each time it is made: a large file is made on the press.
      cheap: () => fileSize < 8_000_000,
      make: async () => engine.call<WatermarkReport>('watermark', { id: DOC, options: await options() }),
      file: (report) => ({ name: outName, bytes: report.bytes, mime: MIME }),
      show: (report, saved) => showResult(report, saved),
      fail: (error) => problems.replaceChildren(notice('error', messageOf(error))),
      attend: () => words.focus(),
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
    asked++;
    window.clearTimeout(timer);
    if (shown) URL.revokeObjectURL(shown);
    shown = '';
    pageCount = 0;
    current = 0;
    pageImg.removeAttribute('src');
    sub = '';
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
      outName = cleanFileName(`${dot > 0 ? file.name.slice(0, dot) : file.name}-watermarked.pdf`, 'watermarked.pdf');
      name.textContent = file.name;
      await draw();
      show('edit');
      refresh();
      host.reveal();
      if (!host.touch) words.focus();
    },
  });
  acceptDrops(view, manifest.accepts, (files, rejected) => opener.open(files[0], rejected[0]));
  host.onFiles((files) => opener.open(files[0]));
  host.primary(null);

  const text = () => words.value.replace(/\s+/g, ' ').trim();

  /** A sharp picture of words the engine has no letters for, drawn with the browser's own, in the colour chosen. */
  async function wordsAsPicture(value: string): Promise<Uint8Array | undefined> {
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d')!;
    const font = '160px Helvetica, Arial, sans-serif';
    pen.font = font;
    const measured = pen.measureText(value);
    canvas.width = Math.max(40, Math.ceil(measured.width + 40));
    canvas.height = 200;
    // Setting the size clears the pen's settings, so they are set again.
    pen.font = font;
    pen.textBaseline = 'middle';
    pen.fillStyle = COLOURS.find((c) => c[0] === look.colour)![2];
    pen.fillText(value, 20, 104);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
  }

  async function options(): Promise<WatermarkOptions> {
    const value = text();
    return { ...look, text: value, picture: canDrawAsText(value) ? undefined : await wordsAsPicture(value) };
  }

  /** Draws the page again a moment later, so that typing does not make a picture for every letter. */
  function later(ms: number) {
    window.clearTimeout(timer);
    stage.classList.add('is-waiting');
    timer = window.setTimeout(() => void draw(), ms);
  }

  /** Shows the page being looked at: with the watermark when there are words, as it is when there are none. */
  async function draw() {
    const mine = ++asked;
    const file = turn;
    try {
      const value = text();
      const picture = value
        ? await engine.call<Thumbnail & { copies: number }>('watermarkPreview', { id: DOC, options: await options(), page: current, width: PAGE_WIDTH })
        : await engine.call<Thumbnail>('thumbnail', { id: DOC, page: current, width: PAGE_WIDTH, quality: 82 });
      if (mine !== asked || file !== turn) return;
      if (shown) URL.revokeObjectURL(shown);
      shown = URL.createObjectURL(new Blob([picture.bytes as BlobPart], { type: 'image/jpeg' }));
      pageImg.src = shown;
      pageImg.width = picture.width;
      pageImg.height = picture.height;
      pageImg.alt = value ? t('Page {n} of {name} with the watermark "{words}"', { n: current + 1, name: fileName, words: value }) : t('Page {n} of {name}', { n: current + 1, name: fileName });
      stage.style.maxWidth = `min(100%, ${picture.width}px, calc(44rem * ${(picture.width / picture.height).toFixed(4)}))`;
      stage.style.setProperty('--ratio', (picture.width / picture.height).toFixed(4));
      problems.replaceChildren();
    } catch (error) {
      if (mine === asked && file === turn) problems.replaceChildren(notice('error', messageOf(error)));
    } finally {
      if (mine === asked) stage.classList.remove('is-waiting');
    }
  }

  async function showPage(index: number) {
    if (index < 0 || index >= pageCount) return;
    current = index;
    phone.zoom?.reset();
    refresh();
    await draw();
  }

  function refresh() {
    const value = text();
    where.textContent = t('Page {n} of {count}', { n: current + 1, count: pageCount });
    pager.hidden = pageCount < 2;
    prevButton.disabled = current <= 0;
    nextButton.disabled = current >= pageCount - 1;
    status.textContent = !value ? t('Type the words, and they appear on the page below.') : pageCount === 1 ? t('This is how the page will look.') : t('All {pages} get the same watermark.', { pages: plural(pageCount, 'page') });
    goButton.disabled = !value;
    if (phone.on()) phone.paint();
    else if (!editor.hidden) host.primary({ label: t('Add the watermark'), enabled: !!value, run: produce, element: goButton });
  }

  async function produce() {
    if (!text()) return;
    host.primary(null);
    problems.replaceChildren();
    const bar = progressBar();
    working.replaceChildren(bar.element);
    show('working');
    try {
      showResult(await engine.call<WatermarkReport>('watermark', { id: DOC, options: await options() }, { onProgress: (f, note) => bar.set(f, note) }));
    } catch (error) {
      show('edit');
      problems.replaceChildren(notice('error', messageOf(error)));
      refresh();
    }
  }

  function showResult(report: WatermarkReport, saved = false) {
    const save = () => host.save(outName, report.bytes, MIME);
    const card = resultCard({
      title: saved ? t('Your watermarked PDF is saved') : t('Your watermarked PDF is ready'),
      meta: `${outName} · ${plural(report.pages, 'page')} · ${formatBytes(report.bytes.length)}`,
      canShare: host.canShare,
      onDownload: save,
      onShare: () => host.share(outName, report.bytes, MIME),
      againLabel: t('Choose another PDF'),
      onAgain: reset,
    });
    if (saved) card.downloadButton.querySelector('span')!.textContent = t('Download again');
    const back = button(t('Change the watermark'), {
      kind: 'quiet',
      size: 'lg',
      icon: 'back',
      onClick: () => {
        show('edit');
        refresh();
        host.reveal();
      },
    });
    card.element.querySelector('.result__actions')!.append(back);
    done.replaceChildren(
      card.element,
      h('p', { class: 'editdone__note' }, `${report.pages === 1 ? t('The words are on the page.') : t('The words are on all {pages}.', { pages: plural(report.pages, 'page') })} `, h('strong', { text: t('The saved copy was opened again and checked.') })),
      h('p', {
        class: 'editdone__note',
        text: report.asPicture
          ? t('The words were added as a picture of them, because the tool has letters of its own only for Latin writing. They look the same but cannot be selected. Nothing under them was removed.')
          : t('The words are part of each page, as text. They lie over the page and nothing under them was removed.'),
      }),
    );
    show('done');
    host.primary({ label: saved ? t('Download again') : t('Download'), enabled: true, run: save, element: card.downloadButton });
    host.reveal();
    card.downloadButton.focus();
  }
}
