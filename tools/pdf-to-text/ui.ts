// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF to Text's screen: open a PDF and its words are in a box at once, all pages or one page at a time,
// to copy or to save as a text file. A PDF that is pictures of pages (a scan) has no words in it, and
// the screen says so calmly. The words are read by the worker (the shared PDF engine).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, h, icon, messageOf, notice, plural, progressBar } from '@usethiskit/tool-sdk/ui';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import type { Entry } from '@usethiskit/tool-sdk/phonebars';
import { createPhoneShell, type ReadyFile } from '@usethiskit/pdf-engine/phone-shell';
import { formatNumber, msg, t } from '@usethiskit/tool-sdk/i18n';
import { countWords, joinPages, kindOf, listPages, picturePages, textFile, type PageWords } from './words.ts';
import manifest from './manifest.ts';

const DOC = 'doc';
type View = 'all' | 'one';

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;
  let pages: PageWords[] = [];
  let baseName = 'document';
  let view: View = 'all';
  let current = 0;
  let marks = true;

  const problems = h('div', { class: 'wordsnotes' });
  const locked = h('div', { class: 'wordslocked', hidden: true });
  const working = h('div', { class: 'wordsworking', hidden: true });

  const name = h('p', { class: 'wordsname' });
  const summary = h('p', { class: 'wordssummary', role: 'status', 'aria-live': 'polite' });
  const remark = h('div', { class: 'wordsnotes' });
  const box = h('textarea', { class: 'codearea wordsbox', id: 'pdf-words', readOnly: true, spellcheck: 'false', rows: '16', 'aria-label': t('The words of the PDF') });
  const where = h('span', { class: 'wordspager__where', role: 'status', 'aria-live': 'polite' });
  const prevButton = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page'), onClick: () => showPage(current - 1) });
  const nextButton = button(t('Next'), { kind: 'secondary', size: 'sm', icon: 'forward', ariaLabel: t('Next page'), onClick: () => showPage(current + 1) });
  const pager = h('div', { class: 'wordspager', hidden: true }, prevButton, where, nextButton);
  const viewButtons = ([['all', msg('All pages')], ['one', msg('One page at a time')]] as [View, string][]).map(([value, label]) =>
    h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === view), onclick: () => setView(value) }, t(label)),
  );
  const views = h('div', { class: 'segmented wordsviews', role: 'group', 'aria-label': t('How much to show') }, ...viewButtons);
  const marksBox = h('input', { type: 'checkbox', id: 'words-marks', checked: true });
  const marksRow = h('label', { class: 'check', for: 'words-marks' }, marksBox, h('span', { text: t('Show where each page starts') }));
  marksBox.addEventListener('change', () => {
    marks = marksBox.checked;
    refresh();
  });
  const copyButton = button(t('Copy'), { kind: 'primary', size: 'lg', icon: 'copy', onClick: copy });
  const saveButton = button(t('Download as a text file'), { kind: 'secondary', size: 'lg', icon: 'download', onClick: save });
  const another = () => button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset });
  const actions = h('div', { class: 'wordsactions' }, copyButton, saveButton, another());

  const zone = dropZone({
    title: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    hint: t('Its words appear in a box, ready to copy or to save as a text file.'),
    buttonLabel: t('Choose a PDF'),
    icon: 'text',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => opener.open(files[0], rejected[0]),
  });
  const reader = h(
    'div',
    { class: 'wordsreader', hidden: true },
    name,
    summary,
    remark,
    h('div', { class: 'wordschoices' }, views, marksRow),
    pager,
    box,
    actions,
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  const view_ = h('section', { class: 'work wordswork', 'aria-label': t('PDF to Text') }, problems, zone, locked, working, reader);
  root.append(view_);

  // On a phone the reader is a dark screen: the words fill it, and one bar has All pages, One page, Marks and Copy
  // (phone-shell.ts, docs/DESIGN.md). One press on Save saves the text file; the editor stays, and says what was saved.
  let savedAs = '';
  const phone = createPhoneShell<ReadyFile>({
    ctx,
    editor: reader,
    name: t('To text'),
    stage: box,
    pager,
    fill: true,
    menu: [{ label: t('Choose another PDF'), icon: 'open', run: () => reset() }],
    changed: () => false,
    close: () => reset(),
    entries: (): Entry[] => {
      const kind = kindOf(pages);
      const several = pages.length > 1;
      // A PDF of pictures has no words to show: what the screen says about it takes the place of the words.
      const none = kind === 'all-pictures' || kind === 'empty';
      if (none) phone.lend(remark, phone.over);
      phone.cover(none);
      if (none) return [];
      if (savedAs) phone.words('saved', t('Saved as {name}.', { name: savedAs }));
      else phone.words('summary', kind === 'some-pictures' ? `${summary.textContent} ${remark.textContent}` : summary.textContent ?? '');
      return [
        ...(several
          ? [
              { id: 'all', label: t('All pages'), icon: 'pages' as const, pressed: view === 'all', run: () => setView('all') },
              { id: 'one', label: t('One page'), aria: t('One page at a time'), icon: 'blank' as const, pressed: view === 'one', run: () => setView('one') },
            ]
          : []),
        ...(several && view === 'all' ? [{ id: 'marks', label: t('Marks'), aria: t('Show where each page starts'), icon: 'text' as const, pressed: marks, run: () => { marksBox.checked = !marks; marks = marksBox.checked; savedAs = ''; refresh(); } }] : []),
        { id: 'copy', label: copyButton.textContent ?? t('Copy'), icon: 'copy', disabled: !shown(), run: () => void copy() },
      ];
    },
    save: {
      key: () => `${view}:${current}:${marks}`,
      // Page marks alone are not words: a PDF of pictures has nothing to save.
      missing: () => (kindOf(pages) !== 'all-pictures' && kindOf(pages) !== 'empty' && shown() ? '' : t('There are no words to save.')),
      make: async () => textNow(),
      instant: () => textNow(),
      file: (made) => made,
      show: (made) => (savedAs = made.name),
      fail: (error) => problems.replaceChildren(notice('error', messageOf(error))),
      stay: true,
    },
  });

  function show(mode: 'empty' | 'locked' | 'working' | 'read') {
    zone.hidden = mode !== 'empty';
    locked.hidden = mode !== 'locked';
    working.hidden = mode !== 'working';
    reader.hidden = mode !== 'read';
    host.busy(mode !== 'empty');
    if (mode === 'read') phone.sync();
  }
  function reset() {
    pages = [];
    box.value = '';
    savedAs = '';
    phone.reset();
    engine.call('reset').catch(() => {});
    problems.replaceChildren();
    remark.replaceChildren();
    host.primary(null);
    show('empty');
    host.reveal();
  }

  const opener = oneFile({
    ctx,
    id: DOC,
    problems,
    locked,
    onStart: () => host.primary(null),
    onLocked: () => show('locked'),
    onFail: () => show('empty'),
    onAnother: reset,
    onOpen: async (file) => {
      const dot = file.name.lastIndexOf('.');
      baseName = dot > 0 ? file.name.slice(0, dot) : file.name;
      name.textContent = file.name;
      const bar = progressBar();
      working.replaceChildren(bar.element);
      show('working');
      try {
        pages = (await engine.call<{ pages: PageWords[] }>('words', { id: DOC }, { onProgress: (f, note) => bar.set(f, note) })).pages;
      } catch (error) {
        show('empty');
        problems.replaceChildren(notice('error', `"${file.name}": ${messageOf(error)}`));
        return;
      }
      current = 0;
      view = 'all';
      viewButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === 0)));
      show('read');
      refresh();
      host.reveal();
    },
  });
  acceptDrops(view_, manifest.accepts, (files, rejected) => opener.open(files[0], rejected[0]));
  host.onFiles((files) => opener.open(files[0]));
  host.primary(null);

  const pageLabel = (n: number) => t('Page {n}', { n });
  /** What is in the box now, and so what Copy and Download take. */
  const shown = () => (view === 'one' ? pages[current]?.text ?? '' : joinPages(pages, marks && pages.length > 1, pageLabel));

  function setView(next: View) {
    view = next;
    savedAs = '';
    viewButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0 ? 'all' : 'one') === view)));
    refresh();
  }
  function showPage(index: number) {
    if (index < 0 || index >= pages.length) return;
    current = index;
    savedAs = '';
    refresh();
  }

  function refresh() {
    const kind = kindOf(pages);
    const all = pages.map((p) => p.text).join('\n');
    const several = pages.length > 1;
    summary.textContent = kind === 'all-pictures' || kind === 'empty' ? plural(pages.length, 'page') : t('{words} on {pages}.', { words: plural(countWords(all), 'word'), pages: plural(pages.length, 'page') });

    // One calm line about pages that are pictures. A scan has no words in it: nothing went wrong.
    const scans = picturePages(pages);
    if (kind === 'all-pictures') {
      remark.replaceChildren(
        notice('info', several ? t('This PDF is made of pictures of pages, as a scanner or a phone camera makes them. A picture holds no words, so there are none to take out.') : t('This page is a picture, as a scanner or a phone camera makes one. A picture holds no words, so there are none to take out.')),
        h('p', { class: 'wordshint', text: t('This tool takes out words that are stored in a PDF as text. It does not read writing off a picture.') }),
      );
    } else if (kind === 'empty') {
      remark.replaceChildren(notice('info', t('This PDF has no words in it.')));
    } else if (kind === 'some-pictures') {
      const list = listPages(scans, t('and'), (count) => t('and {count} more', { count: formatNumber(count) }));
      remark.replaceChildren(notice('info', scans.length === 1 ? t('Page {list} is a picture and holds no words. The words of the other pages are below.', { list }) : t('Pages {list} are pictures and hold no words. The words of the other pages are below.', { list })));
    } else remark.replaceChildren();

    const hasWords = kind === 'words' || kind === 'some-pictures';
    views.hidden = !hasWords || !several;
    marksRow.hidden = !hasWords || !several || view !== 'all';
    pager.hidden = !hasWords || !several || view !== 'one';
    box.hidden = !hasWords;
    copyButton.hidden = !hasWords;
    saveButton.hidden = !hasWords;
    where.textContent = t('Page {n} of {count}', { n: current + 1, count: pages.length });
    prevButton.disabled = current <= 0;
    nextButton.disabled = current >= pages.length - 1;

    const text = shown();
    box.value = text;
    box.placeholder = view === 'one' && pages[current]?.picture ? t('This page is a picture. It holds no words.') : view === 'one' ? t('This page has no words.') : '';
    box.scrollTop = 0;
    copyButton.disabled = !text;
    saveButton.disabled = !text;
    const label = copyButton.querySelector('span')!;
    label.textContent = view === 'one' && several ? t('Copy this page') : t('Copy');
    if (phone.on()) phone.paint();
    else host.primary(hasWords ? { label: label.textContent, enabled: !!text, run: () => void copy(), element: copyButton } : null);
  }

  async function copy() {
    const text = shown();
    if (!text) return;
    const ok = await host.copy(text);
    const label = copyButton.querySelector('span')!;
    const usual = label.textContent ?? t('Copy');
    label.textContent = ok ? t('Copied') : t('Select and copy');
    if (!ok) {
      box.focus();
      box.select();
    }
    if (phone.on()) phone.paint();
    setTimeout(() => {
      label.textContent = usual;
      if (phone.on()) phone.paint();
    }, 1600);
  }

  /** The text file of what is in the box now. */
  const textNow = (): ReadyFile => ({ name: cleanFileName(view === 'one' && pages.length > 1 ? `${baseName}-page-${current + 1}.txt` : `${baseName}.txt`, 'document.txt'), bytes: textFile(shown()), mime: 'text/plain' });

  function save() {
    if (!shown()) return;
    const file = textNow();
    host.save(file.name, file.bytes, file.mime);
  }
}
