// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit PDF's screen. The person goes through the pages and puts text, pictures and white boxes on them.
// The PDF work happens in the worker (the shared PDF engine).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, fileInput, formatBytes, h, icon, messageOf, notice, plural, progressBar, resultCard } from '@usethiskit/tool-sdk/ui';
import { JPG, PNG, WEBP } from '@usethiskit/tool-sdk/manifest';
import { createBoxLayer, type Box } from '@usethiskit/tool-sdk/boxlayer';
import type { Entry } from '@usethiskit/tool-sdk/phonebars';
import { createPhoneShell } from '@usethiskit/pdf-engine/phone-shell';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import { canDrawAsText } from '@usethiskit/pdf-engine/edit-text';
import { dressTextBox, fitTextBox } from '@usethiskit/pdf-engine/text-box';
import type { EditItem, EditReport, Thumbnail } from '@usethiskit/pdf-engine';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

const DOC = 'doc';
const MIME = 'application/pdf';
const PAGE_WIDTH = 1100;
type Kind = 'text' | 'picture' | 'white';
type Colour = 'black' | 'blue' | 'red';
interface TextData {
  text: string;
  size: number;
  colour: Colour;
}
interface PictureData {
  bytes: Uint8Array;
  url: string;
  /** Height divided by width. */
  ratio: number;
}
interface PageView {
  url: string;
  width: number;
  height: number;
  /** The page's size in points, which is what letter sizes are measured in. */
  points: { width: number; height: number };
}

const KINDS: [Kind, string][] = [['text', msg('Text')], ['picture', msg('Picture')], ['white', msg('White box')]];
const SIZES: [number, string][] = [[10, msg('Small')], [14, msg('Medium')], [20, msg('Large')]];
const COLOURS: [Colour, string, string][] = [['black', msg('Black'), '#000'], ['blue', msg('Blue'), '#1a40bf'], ['red', msg('Red'), '#c21a1a']];
const HINTS: Record<Kind, [string, string]> = {
  text: [msg('Tap the page where the text should start, then type. Your words appear on the page as you type.'), msg('Click the page where the text should start, then type. Your words appear on the page as you type.')],
  picture: [msg('Tap the page where the picture should go. Drag it to move it, or its corner to resize it.'), msg('Click the page where the picture should go. Drag it to move it, or its corner to resize it.')],
  white: [msg('Drag a finger across the part to cover.'), msg('Drag across the part to cover.')],
};

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;
  let pageCount = 0;
  let current = 0;
  let outName = 'edited.pdf';
  let fileName = '';
  let fileSize = 0;
  let turn = 0;
  let kind: Kind = 'text';
  let lastText: TextData = { text: '', size: 14, colour: 'black' };
  let picture: PictureData | null = null;
  const views = new Map<number, PageView>();
  /** What was added to each page, in the dots of that page's picture. */
  const items = new Map<number, Box[]>();

  const problems = h('div', { class: 'editnotes' });
  const locked = h('div', { class: 'editlocked', hidden: true });
  const working = h('div', { class: 'editworking', hidden: true });
  const done = h('div', { class: 'editdone', hidden: true });

  const layer = createBoxLayer({
    noun: t('Added item'),
    onChange: keep,
    onEmpty: () => addButton.focus(),
    decorate,
    // A tap places a text or the chosen picture. A white box has to be dragged, since it needs a size.
    onTap: (x, y) => {
      const page = views.get(current);
      if (!page) return null;
      if (kind === 'text') {
        // Typing starts at once, on the page. `keep` moves the focus once the layer has drawn the new box.
        placed = true;
        return { x, y, w: page.width * 0.3, h: page.width * 0.03, kind: 'text', data: { ...lastText, text: '' } };
      }
      if (kind === 'picture' && picture) return { x, y, w: page.width * 0.25, h: page.width * 0.25 * picture.ratio, kind: 'picture', data: picture };
      return null;
    },
  });
  const pageImg = h('img', { class: 'editpage', alt: '', decoding: 'async' });
  const stage = h('div', { class: 'editstage' }, pageImg, layer.element);
  const name = h('p', { class: 'editname' });
  const where = h('span', { class: 'editpager__where', role: 'status', 'aria-live': 'polite' });
  const status = h('p', { class: 'editstatus', role: 'status', 'aria-live': 'polite' });
  const hint = h('p', { class: 'edithint' });

  const kindButtons = KINDS.map(([value, label]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === kind), onclick: () => setKind(value, true) }, t(label)));
  const pictureInput = fileInput([JPG, PNG, WEBP], false, (files, rejected) => loadPicture(files[0], rejected[0]));
  const addButton = button(t('Add in the middle'), { kind: 'secondary', size: 'sm', icon: 'plus', onClick: addInMiddle });
  const removeButton = button(t('Remove'), { kind: 'quiet', size: 'sm', icon: 'trash', ariaLabel: t('Remove the chosen item'), onClick: () => layer.removeSelected() });
  const clearButton = button(t('Remove all on this page'), { kind: 'quiet', size: 'sm', icon: 'clear', ariaLabel: t('Remove all on this page'), onClick: () => layer.clear() });
  const prevButton = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page'), onClick: () => showPage(current - 1) });
  const nextButton = button(t('Next'), { kind: 'secondary', size: 'sm', icon: 'forward', ariaLabel: t('Next page'), onClick: () => showPage(current + 1) });
  const goButton = button(t('Save changes'), { kind: 'primary', size: 'lg', icon: 'check-small', onClick: produce });
  const pager = h('div', { class: 'editpager' }, prevButton, where, nextButton);

  // The words of the chosen text box are typed on the page, in this box. How they look is chosen under the page.
  const words = h('textarea', { rows: '1', spellcheck: 'true', autocapitalize: 'sentences', 'aria-label': t('Your text'), wrap: 'off' });
  /** True when a tap just placed a new text box, or chose another one: the words are then typed at once. */
  let placed = false;
  let chosenBefore = -1;
  // Small, round buttons, so that the size and the colour fit in one row above the page on a phone: a letter
  // in three sizes and three spots of colour. Their names are said by screen readers and shown on pointing.
  const sizeButtons = SIZES.map(([value, label], i) => h('button', { class: 'segmented__item textlook', type: 'button', 'aria-label': t(label), title: t(label), onclick: () => changeText({ size: value }) }, h('span', { class: `textlook__a is-${i}`, 'aria-hidden': 'true', text: 'A' })));
  const colourButtons = COLOURS.map(([value, label]) => h('button', { class: 'segmented__item textlook', type: 'button', 'aria-label': t(label), title: t(label), onclick: () => changeText({ colour: value }) }, h('span', { class: `textlook__dot is-${value}`, 'aria-hidden': 'true' })));
  const textPanel = h(
    'div',
    { class: 'edittext', hidden: true },
    h('div', { class: 'edittext__row' }, h('div', { class: 'segmented', role: 'group', 'aria-label': t('Size of the letters') }, ...sizeButtons), h('div', { class: 'segmented', role: 'group', 'aria-label': t('Colour of the letters') }, ...colourButtons)),
  );
  words.addEventListener('input', () => changeText({ text: words.value }));
  // Keys typed in the words are words: arrows move the caret, not the box. Escape goes back to the box.
  words.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') (words.parentElement as HTMLElement | null)?.focus();
  });
  layer.element.addEventListener('pointerup', () => (placed = true), { capture: true });
  // After the phone is turned, the typed words are sized again for the page's new width.
  new ResizeObserver(() => refit()).observe(stage);

  const zone = dropZone({
    title: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    hint: t('Type on it, add a picture or your signature, and white out what should not show.'),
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
    // Every control is above the page: what to add, one line on how, which page, how the chosen text looks, and
    // the buttons for what was added. Under the page are only the count and Save. So on a phone the page is in
    // view while the words are typed, and the site's floating Save button never covers a control.
    h('div', { class: 'segmented editkinds', role: 'group', 'aria-label': t('What to add') }, ...kindButtons),
    hint,
    pager,
    h('div', { class: 'toolbar edititems' }, addButton, removeButton, clearButton, pictureInput),
    textPanel,
    stage,
    status,
    h('div', { class: 'editactions' }, goButton, button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset })),
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  const view = h('section', { class: 'work editwork', 'aria-label': t('Edit PDF') }, problems, zone, locked, editor, working, done);
  root.append(view);

  // On a phone the editor is a dark screen with the page in the middle and one bar of options (phone-shell.ts,
  // docs/DESIGN.md). The bar works the controls above; the size and colour of a chosen text are the slim line.
  const PHONE_KINDS: [Kind, string, string, Entry['icon']][] = [['text', msg('Text'), msg('Text'), 'text'], ['picture', msg('Picture'), msg('Picture or signature'), 'image'], ['white', msg('White out'), msg('White box'), 'white-box']];
  const phone = createPhoneShell<EditReport>({
    ctx,
    editor,
    name: t('Edit'),
    stage,
    pager,
    zoomCancel: (pointerId) => layer.element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId })),
    menu: [{ label: t('Choose another PDF'), icon: 'open', run: () => reset() }],
    changed: () => items.size > 0,
    close: () => reset(),
    entries: (): Entry[] => {
      if (chosenText()) {
        phone.line('text', () => {
          phone.lend(textPanel, phone.slim);
          return [textPanel];
        });
      }
      return [
        ...PHONE_KINDS.map(([value, label, aria, glyph]): Entry => ({ id: `kind-${value}`, label: t(label), aria: t(aria), icon: glyph, pressed: kind === value, run: () => setKind(value, true) })),
        { id: 'add', label: t('Add'), aria: t('Add in the middle'), icon: 'plus', disabled: !views.get(current), run: addInMiddle },
        { id: 'remove', label: t('Remove'), aria: t('Remove the chosen item'), icon: 'trash', disabled: layer.selected < 0, run: () => layer.removeSelected() },
        { id: 'clear', label: t('Clear'), aria: t('Remove all on this page'), icon: 'clear', disabled: layer.boxes.length === 0, run: () => layer.clear() },
      ];
    },
    save: {
      key: () => JSON.stringify([...items].map(([page, boxes]) => [page, boxes.map((b) => [b.x, b.y, b.w, b.h, b.kind, b.kind === 'picture' ? (b.data as PictureData).url : b.data])])),
      missing: () => (!items.size ? t('Nothing is added yet.') : hasWords() ? '' : t('The text boxes are still empty. Type something in them, or remove them.')),
      // The saved copy is opened again and checked each time it is made: a large file is made on the press.
      cheap: () => fileSize < 8_000_000,
      make: async () => engine.call<EditReport>('edit', { id: DOC, items: await editList() }),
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
    items.clear();
    if (picture) URL.revokeObjectURL(picture.url);
    picture = null;
    pageCount = 0;
    current = 0;
    layer.reset(1, 1);
    pageImg.removeAttribute('src');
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
      outName = cleanFileName(`${dot > 0 ? file.name.slice(0, dot) : file.name}-edited.pdf`, 'edited.pdf');
      name.textContent = file.name;
      setKind('text', false);
      await showPage(0);
      show('edit');
      host.reveal();
    },
  });
  acceptDrops(view, manifest.accepts, (files, rejected) => opener.open(files[0], rejected[0]));
  host.onFiles((files) => opener.open(files[0]));
  host.primary(null);

  /** `ask` is true when the person pressed the button: only then may the picture chooser open. */
  function setKind(next: Kind, ask: boolean) {
    kind = next;
    kindButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(KINDS[i][0] === kind)));
    hint.textContent = kind === 'picture' && !picture ? t('Choose the picture first. A photo of your signature works too.') : t(HINTS[kind][host.touch ? 0 : 1]);
    // A picture is chosen once, then placed as often as needed.
    if (ask && kind === 'picture' && !picture) pictureInput.click();
    refresh();
  }

  async function loadPicture(file: File | undefined, rejected?: File) {
    if (!file) {
      if (rejected) problems.replaceChildren(notice('error', t('"{name}" is not a picture this tool takes. Use a JPG, PNG or WebP.', { name: rejected.name })));
      return;
    }
    problems.replaceChildren();
    try {
      const bitmap = await createImageBitmap(file);
      // A photo straight from a phone is far larger than a page needs.
      const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, isJpeg ? 'image/jpeg' : 'image/png', 0.9));
      if (!blob) throw new Error('unreadable');
      if (picture) URL.revokeObjectURL(picture.url);
      picture = { bytes: new Uint8Array(await blob.arrayBuffer()), url: URL.createObjectURL(blob), ratio: canvas.height / canvas.width };
      setKind('picture', false);
    } catch {
      problems.replaceChildren(notice('error', t('"{name}" could not be opened as a picture.', { name: file.name })));
    }
  }

  /** Dresses a box as what it stands for: a white cover, a picture, or words. */
  function decorate(el: HTMLElement, box: Box, index: number) {
    const page = views.get(current);
    if (box.kind === 'white') el.classList.add('is-white');
    else if (box.kind === 'picture') {
      el.classList.add('is-picture');
      el.style.backgroundImage = `url("${(box.data as PictureData).url}")`;
    } else if (box.kind === 'text' && page) {
      const data = box.data as TextData;
      // The frame is worked out from the words, as the saved box is, so it always fits them.
      dressTextBox(el, box, look(data), page, t('Your text'), index === layer.selected ? { element: words, stageWidth: stage.getBoundingClientRect().width } : undefined);
    }
  }

  const look = (data: TextData) => ({ text: data.text, size: data.size, colour: COLOURS.find((c) => c[0] === data.colour)?.[2] ?? '#000' });

  /** Fits the chosen text box to its words again, without drawing the boxes again, so the typing goes on. */
  function refit() {
    const box = chosenText();
    const page = views.get(current);
    const el = layer.element.children[layer.selected] as HTMLElement | undefined;
    if (box && page && el && words.parentElement === el) fitTextBox(el, box, look(box.data as TextData), page, t('Your text'), words, stage.getBoundingClientRect().width);
  }

  /** The chosen box, when it is a text box. */
  const chosenText = (): Box | null => {
    const box = layer.boxes[layer.selected];
    return box && box.kind === 'text' ? box : null;
  };

  function changeText(change: Partial<TextData>) {
    const box = chosenText();
    if (!box) return;
    box.data = { ...(box.data as TextData), ...change };
    lastText = { ...(box.data as TextData) };
    if ('size' in change || 'colour' in change) layer.redraw();
    else refit();
    keep();
  }

  function addInMiddle() {
    if (kind === 'picture' && !picture) {
      pictureInput.click();
      return;
    }
    layer.add();
  }

  /** Gives new boxes their kind, remembers the page's boxes, and brings the words and buttons up to date. */
  function keep() {
    const page = views.get(current);
    if (page) {
      let fresh = false;
      for (const box of layer.boxes) {
        if (box.kind) continue;
        fresh = true;
        if (kind === 'text') Object.assign(box, { kind: 'text', data: { ...lastText, text: '' } });
        else if (kind === 'picture' && picture) Object.assign(box, { kind: 'picture', data: picture, h: box.w * picture.ratio });
        else Object.assign(box, { kind: 'white' });
      }
      if (fresh) layer.redraw();
      // A new text is ready to be typed at once. This runs inside the tap, so a phone may open its keyboard.
      // A new text, or a text just tapped, is typed in at once. This runs inside the tap, so a phone opens its keyboard.
      const tapped = placed && layer.selected !== chosenBefore;
      placed = false;
      chosenBefore = layer.selected;
      if ((fresh || tapped) && chosenText() && words.isConnected) {
        textPanel.hidden = false;
        words.focus({ preventScroll: true });
      }
      if (layer.boxes.length) items.set(current, layer.boxes.map((b) => ({ ...b })));
      else items.delete(current);
    }
    refresh();
  }

  function refresh() {
    let count = 0;
    for (const list of items.values()) count += list.length;
    status.textContent = count ? t('{items} added on {pages}.', { items: plural(count, 'item'), pages: plural(items.size, 'page') }) : t('Nothing is added yet.');
    where.textContent = t('Page {n} of {count}', { n: current + 1, count: pageCount });
    // Once something is on the page the person knows how; the line goes, so the page moves up.
    hint.hidden = layer.boxes.length > 0 && !(kind === 'picture' && !picture);
    prevButton.disabled = current <= 0;
    nextButton.disabled = current >= pageCount - 1;
    removeButton.disabled = layer.selected < 0;
    clearButton.disabled = layer.boxes.length === 0;
    goButton.disabled = count === 0;
    const box = chosenText();
    textPanel.hidden = !box;
    if (box) {
      const data = box.data as TextData;
      if (document.activeElement !== words) words.value = data.text;
      sizeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(SIZES[i][0] === data.size)));
      colourButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(COLOURS[i][0] === data.colour)));
    }
    if (phone.on()) phone.paint();
    else host.primary({ label: t('Save changes'), enabled: count > 0, run: produce, element: goButton });
  }

  async function showPage(index: number) {
    if (index < 0 || index >= pageCount) return;
    const mine = turn;
    let page = views.get(index);
    if (!page) {
      try {
        const [t, points] = await Promise.all([engine.call<Thumbnail>('thumbnail', { id: DOC, page: index, width: PAGE_WIDTH }), engine.call<{ width: number; height: number }>('pageSize', { id: DOC, page: index })]);
        if (mine !== turn) return;
        page = { url: URL.createObjectURL(new Blob([t.bytes as BlobPart], { type: 'image/jpeg' })), width: t.width, height: t.height, points };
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
    layer.reset(page.width, page.height, items.get(index) ?? []);
    phone.shape(page.width, page.height);
    refresh();
  }

  /** A sharp picture of words the engine has no letters for, drawn with the browser's own. Four dots to the point. */
  async function wordsAsPicture(data: TextData): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
    const scale = 4;
    const lines = data.text.split('\n');
    const canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d')!;
    const font = `${data.size * scale}px Helvetica, Arial, sans-serif`;
    pen.font = font;
    const widest = Math.max(1, ...lines.map((line) => pen.measureText(line).width));
    canvas.width = Math.ceil(widest + data.size * scale * 0.4);
    canvas.height = Math.ceil(lines.length * data.size * scale * 1.25 + data.size * scale * 0.3);
    // Setting the size clears the pen's settings, so they are set again.
    pen.font = font;
    pen.textBaseline = 'top';
    pen.fillStyle = COLOURS.find((c) => c[0] === data.colour)?.[2] ?? '#000';
    lines.forEach((line, i) => pen.fillText(line, data.size * scale * 0.2, (i * 1.25 + 0.15) * data.size * scale));
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width / scale, height: canvas.height / scale };
  }

  /** True when something that will be saved is on a page: a picture, a white box, or a text with words in it. */
  const hasWords = () => [...items.values()].some((boxes) => boxes.some((b) => b.kind !== 'text' || (b.data as TextData).text.trim()));

  /** Everything that was added, as parts of its page, for the engine. */
  async function editList(): Promise<EditItem[]> {
    const list: EditItem[] = [];
    for (const [page, boxes] of items) {
      const size = views.get(page);
      if (!size) continue;
      for (const b of boxes) {
        const base = { page, x: b.x / size.width, y: b.y / size.height, w: b.w / size.width, h: b.h / size.height };
        if (b.kind === 'white') list.push({ ...base, kind: 'white' });
        else if (b.kind === 'picture') list.push({ ...base, kind: 'picture', picture: (b.data as PictureData).bytes });
        else if (b.kind === 'text') {
          const data = b.data as TextData;
          if (!data.text.trim()) continue;
          const item: EditItem = { ...base, kind: 'text', text: data.text, size: data.size, colour: data.colour };
          if (!canDrawAsText(data.text)) {
            const drawn = await wordsAsPicture(data);
            if (drawn) Object.assign(item, { picture: drawn.bytes, w: drawn.width / size.points.width, h: drawn.height / size.points.height });
          }
          list.push(item);
        }
      }
    }
    return list;
  }

  async function produce() {
    const list = await editList();
    if (!list.length) {
      problems.replaceChildren(notice('warn', t('The text boxes are still empty. Type something in them, or remove them.')));
      return;
    }
    host.primary(null);
    problems.replaceChildren();
    const bar = progressBar();
    working.replaceChildren(bar.element);
    show('working');
    try {
      showResult(await engine.call<EditReport>('edit', { id: DOC, items: list }, { onProgress: (f, note) => bar.set(f, note) }));
    } catch (error) {
      show('edit');
      problems.replaceChildren(notice('error', messageOf(error)));
      refresh();
    }
  }

  function showResult(report: EditReport, saved = false) {
    const save = () => host.save(outName, report.bytes, MIME);
    const card = resultCard({
      title: saved ? t('Your PDF is saved') : t('Your PDF is ready'),
      meta: `${outName} · ${plural(pageCount, 'page')} · ${formatBytes(report.bytes.length)}`,
      canShare: host.canShare,
      onDownload: save,
      onShare: () => host.share(outName, report.bytes, MIME),
      againLabel: t('Choose another PDF'),
      onAgain: reset,
    });
    if (saved) card.downloadButton.querySelector('span')!.textContent = t('Download again');
    const back = button(t('Change what was added'), {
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
    const parts = [report.texts ? plural(report.texts, 'text') : '', report.pictures ? plural(report.pictures, 'picture') : '', report.whites ? plural(report.whites, 'white box', 'white boxes') : ''].filter(Boolean);
    const notes: HTMLElement[] = [h('p', { class: 'editdone__note' }, `${t('Added to {pages}: {parts}.', { pages: plural(report.pages, 'page'), parts: parts.join(', ') })} `, h('strong', { text: t('The saved copy was opened again and checked.') }))];
    if (report.textsAsPictures) {
      const texts = plural(report.textsAsPictures, 'text');
      notes.push(h('p', { class: 'editdone__note', text: report.textsAsPictures === 1 ? t('{texts} was added as a picture of the words, because the tool has letters of its own only for Latin writing. It looks the same but cannot be selected.', { texts }) : t('{texts} were added as a picture of the words, because the tool has letters of its own only for Latin writing. It looks the same but cannot be selected.', { texts }) }));
    }
    if (report.whites) notes.push(h('p', { class: 'editdone__note', text: t('A white box covers what is under it. The words underneath are still in the file. To remove them for good, use Redact PDF.') }));
    done.replaceChildren(card.element, ...notes);
    show('done');
    host.primary({ label: saved ? t('Download again') : t('Download'), enabled: true, run: save, element: card.downloadButton });
    host.reveal();
    card.downloadButton.focus();
  }
}
