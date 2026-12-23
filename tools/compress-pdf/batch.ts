// SPDX-License-Identifier: AGPL-3.0-or-later
// Compress PDF with several PDFs at once: one slider for all of them, and a row for each file with
// its new size, its own Download and a cross to take it off the list. "Download all" saves one ZIP.
// It follows Compress Image ("Move one slider and see how small each picture gets"), so the two feel the same.
//
// Phones first: the files are done one at a time. Each is opened in the engine, made smaller and closed
// again before the next, so the engine holds one PDF at a time. Only the small copies are kept, for the
// downloads. When the slider moves, every copy is made again the same way.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { button, cleanFileName, fileInput, h, icon, iconButton, messageOf, notice, plural, sizeLine, type SizeLine } from '@usethiskit/tool-sdk/ui';
import { zipStore } from '@usethiskit/tool-sdk/zip';
import type { CompressReport, PdfInfo } from '@usethiskit/pdf-engine';
import type { FileKind } from '@usethiskit/tool-sdk/manifest';
import { t } from '@usethiskit/tool-sdk/i18n';

const MIME = 'application/pdf';

interface Item {
  file: File;
  /** The name the file is kept under in the engine while it is worked on. It is closed again right after. */
  id: string;
  /** The name the smaller copy is saved under. */
  outName: string;
  pages: number;
  password: string | undefined;
  /** The smaller copy at the slider's current setting. */
  out: Uint8Array | null;
  /** True when the copy is not at least 2% smaller: the original is the better file. */
  kept: boolean;
  /** Set when the file needs a password: 'ask' at first, 'wrong' after a password that did not work. */
  locked: 'ask' | 'wrong' | null;
  error: string;
  repaired: boolean;
  busy: boolean;
  size: SizeLine;
  row: HTMLElement;
}

export interface Batch {
  element: HTMLElement;
  /** Puts files on the list and makes their copies. */
  add(files: File[], rejected?: File[]): void;
  /** Empties the list. */
  clear(): void;
  /** Where the slider goes while the list is shown. */
  sliderSlot: HTMLElement;
}

export interface BatchOptions {
  ctx: FrameContext;
  accepts: FileKind[];
  /** Resolves once the engine is started (oneFile's `ready`). */
  ready: Promise<void>;
  /** The slider, with its words, shared with the one-file screen. It is moved into `sliderSlot` while the list is shown. */
  slider: HTMLInputElement;
  /** The engine's level for a slider value. */
  levelOf: (value: number) => number;
  /** Everything was taken off the list. */
  onEmpty: () => void;
}

export function createBatch(options: BatchOptions): Batch {
  const { host, engine } = options.ctx;
  const items: Item[] = [];
  let run = 0;
  let timer = 0;
  let made = 0;
  const sliderSlot = h('div', { class: 'manyslider' });

  const problems = h('div', { class: 'manynotes' });
  // The total, large, right above the slider, so a thumb on the slider does not hide it.
  const total = sizeLine('hero');
  const totalNote = h('p', { class: 'manytotal__note', hidden: true });
  const list = h('ul', { class: 'manylist', 'aria-label': t('Your PDFs') });
  const addInput = fileInput(options.accepts, true, (files, rejected) => add(files, rejected));
  const allButton = button(t('Download all'), { kind: 'primary', size: 'lg', icon: 'download', onClick: downloadAll });
  const element = h(
    'div',
    { class: 'smallform manyform', hidden: true },
    problems,
    h('div', { class: 'manytotal' }, total.element, totalNote),
    sliderSlot,
    list,
    h('div', { class: 'smallactions' }, allButton, button(t('Add more PDFs'), { kind: 'secondary', size: 'lg', icon: 'plus', onClick: () => addInput.click() }), button(t('Start again'), { kind: 'quiet', size: 'lg', onClick: () => clear(true) }), addInput),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );

  options.slider.addEventListener('input', () => {
    if (element.hidden) return;
    run++;
    clearTimeout(timer);
    // The numbers stay, paler, with a ring, until the new copies are made.
    for (const item of items) if (item.out || item.kept) { item.busy = true; draw(item); }
    refresh();
    timer = setTimeout(() => void redo(), 450) as unknown as number;
  });
  options.slider.addEventListener('change', () => {
    if (element.hidden) return;
    clearTimeout(timer);
    void redo();
  });

  function add(files: File[], rejected: File[] = []) {
    for (const file of rejected) problems.append(notice('warn', t('"{name}" is not a PDF. This tool takes PDF files.', { name: file.name })));
    for (const file of files) {
      const dot = file.name.lastIndexOf('.');
      const item: Item = {
        file,
        id: `many:${++made}`,
        outName: cleanFileName(`${dot > 0 ? file.name.slice(0, dot) : file.name}-smaller.pdf`, 'smaller.pdf'),
        pages: 0,
        password: undefined,
        out: null,
        kept: false,
        locked: null,
        error: '',
        repaired: false,
        busy: true,
        size: sizeLine('row'),
        row: h('li', { class: 'manyrow' }),
      };
      items.push(item);
      list.append(item.row);
      draw(item);
    }
    element.hidden = items.length === 0;
    host.busy(items.length > 0);
    refresh();
    void redo();
  }

  function remove(item: Item) {
    items.splice(items.indexOf(item), 1);
    item.row.remove();
    item.out = null;
    if (!items.length) {
      clear(false);
      return;
    }
    refresh();
    // Keyboard focus goes to the list, not back to the top of the page.
    (list.querySelector<HTMLElement>('.iconbtn') ?? allButton).focus();
  }

  function clear(reset: boolean) {
    run++;
    clearTimeout(timer);
    for (const item of items) item.out = null;
    items.length = 0;
    list.replaceChildren();
    problems.replaceChildren();
    total.clear();
    element.hidden = true;
    host.primary(null);
    engine.call('reset').catch(() => {});
    if (reset) options.onEmpty();
  }

  /** Makes every copy again at the slider's setting, one file at a time. Stops when a newer run starts. */
  async function redo() {
    const mine = ++run;
    const level = options.levelOf(Number(options.slider.value));
    for (const item of items) if (!item.error && !item.locked) { item.busy = true; draw(item); }
    refresh();
    try {
      await options.ready;
    } catch {
      for (const item of items) Object.assign(item, { busy: false, error: t('The tool could not load its engine. Check your connection and reload the page.') });
      items.forEach(draw);
      refresh();
      return;
    }
    for (const item of [...items]) {
      if (mine !== run) return;
      if (item.error || item.locked || !items.includes(item)) continue;
      await makeOne(item, level, mine);
      if (mine !== run) return;
    }
  }

  async function makeOne(item: Item, level: number, mine: number) {
    try {
      // Read from the file each time, and closed right after, so the engine holds one PDF at a time.
      const bytes = await item.file.arrayBuffer();
      const info = await engine.call<PdfInfo>('open', { id: item.id, bytes, password: item.password }, { transfer: [bytes] });
      if (info.needsPassword) {
        item.locked = item.password === undefined ? 'ask' : 'wrong';
      } else {
        item.pages = info.pages;
        item.repaired = info.repaired;
        const out = await engine.call<CompressReport>('compress', { id: item.id, level, preview: false });
        if (mine === run && items.includes(item)) {
          // Less than one part in fifty saved is not worth a second file.
          item.kept = out.after > out.before * 0.98;
          item.out = item.kept ? null : out.bytes;
          item.error = '';
        }
      }
    } catch (error) {
      if ((error as { code?: string }).code === 'wrong-password') item.locked = 'wrong';
      else if (mine === run) item.error = messageOf(error);
    } finally {
      await engine.call('close', { id: item.id }).catch(() => {});
    }
    if (mine !== run && !item.locked) return;
    item.busy = false;
    draw(item);
    refresh();
  }

  function unlock(item: Item, password: string) {
    item.password = password;
    item.locked = null;
    item.busy = true;
    draw(item);
    // The others keep their copies: only this file is made now, unless a full run is already under way.
    const mine = run;
    void (async () => {
      await options.ready.catch(() => {});
      await makeOne(item, options.levelOf(Number(options.slider.value)), mine);
    })();
  }

  function draw(item: Item) {
    const name = h('p', { class: 'manyrow__name' }, h('span', { class: 'manyrow__file', text: item.file.name }), item.pages ? h('small', { text: plural(item.pages, 'page') }) : null);
    const removeButton = iconButton('x', t('Remove {name} from the list', { name: item.file.name }), () => remove(item));
    const thumb = h('span', { class: 'manyrow__icon' }, icon(item.error ? 'warning' : item.locked ? 'lock-key' : 'pdf', 22));
    // A row whose only button is the cross keeps it beside the name, so it takes no line of its own on a phone.
    item.row.classList.toggle('is-short', !!item.error || (!item.locked && !item.out));
    if (item.error) {
      item.row.replaceChildren(thumb, h('div', { class: 'manyrow__body' }, name, h('p', { class: 'manyrow__problem', role: 'alert', text: item.error })), h('div', { class: 'manyrow__actions' }, removeButton));
      return;
    }
    if (item.locked) {
      const input = h('input', { class: 'pwrow__input', type: 'password', autocomplete: 'off', placeholder: t('Password'), 'aria-label': t('Password for {name}', { name: item.file.name }) });
      const open = () => input.value && unlock(item, input.value);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') open();
      });
      const say = item.locked === 'wrong' ? t('That password did not work. Try again.') : t('is locked with a password. It is checked on this device only.');
      item.row.replaceChildren(
        thumb,
        h('div', { class: 'manyrow__body' }, name, h('p', { class: 'manyrow__meta', text: say })),
        h('div', { class: 'manyrow__actions manyrow__unlock' }, input, button(t('Open'), { kind: 'primary', size: 'sm', onClick: open }), removeButton),
      );
      return;
    }
    const out = item.out;
    if (item.kept) item.size.set(item.file.size, { working: item.busy });
    else if (out) item.size.set(out.length, { before: item.file.size, working: item.busy });
    else item.size.waiting();
    const meta = item.kept
      ? h('p', { class: 'manyrow__meta', text: t('Already about as small as it can be. Keep your original.') })
      : item.repaired
        ? h('p', { class: 'manyrow__meta', text: t('This file was damaged and has been repaired to open it. Check the result with extra care.') })
        : null;
    item.row.replaceChildren(
      thumb,
      h('div', { class: 'manyrow__body' }, name, item.size.element, meta),
      h(
        'div',
        { class: 'manyrow__actions' },
        out && !item.kept ? button(t('Download'), { kind: 'secondary', size: 'sm', icon: 'download', ariaLabel: t('Download {name}', { name: item.outName }), onClick: () => host.save(item.outName, out, MIME) }) : null,
        removeButton,
      ),
    );
  }

  function refresh() {
    const ready = items.filter((i) => i.out && !i.kept);
    const pending = items.some((i) => i.busy);
    const kept = items.filter((i) => i.kept).length;
    allButton.hidden = ready.length < 1;
    allButton.disabled = pending;
    host.primary(ready.length && !pending ? { label: t('Download all'), enabled: true, run: downloadAll, element: allButton } : null);
    totalNote.hidden = true;
    if (!items.length) total.clear();
    else if (!ready.length && !pending) {
      total.clear();
      totalNote.hidden = false;
      totalNote.textContent = kept ? t('None of these PDFs got smaller at this setting. Move the slider to the right, or keep your originals.') : '';
      totalNote.hidden = !kept;
    } else if (!ready.length) total.waiting();
    else {
      const before = ready.reduce((sum, i) => sum + i.file.size, 0);
      const after = ready.reduce((sum, i) => sum + i.out!.length, 0);
      total.set(after, { before, extra: plural(ready.length, 'file'), working: pending });
      if (kept && !pending) {
        totalNote.hidden = false;
        totalNote.textContent = t('A PDF that does not get smaller is left out of the ZIP. Keep your original of it.');
      }
    }
  }

  function downloadAll() {
    const ready = items.filter((i) => i.out && !i.kept);
    if (!ready.length || items.some((i) => i.busy)) return;
    host.save('smaller-pdfs.zip', zipStore(ready.map((i) => ({ name: i.outName, bytes: i.out! }))), 'application/zip');
  }

  return { element, add, clear: () => clear(false), sliderSlot };
}
