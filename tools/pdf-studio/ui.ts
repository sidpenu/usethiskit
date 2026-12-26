// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF Studio's screen: one workspace for every PDF job the product really does (docs/ARCHITECTURE.md#the-two-studios), laid out after
// the owner's mock-ups. On a computer: a top bar, a rail of tools on the left, the pages on a dark canvas with a
// toolbar above and a bar of tools below, and a right panel with "Pages" and "Document" tabs. On a phone, once a PDF
// is open: a dark editor that fills the screen (docs/DESIGN.md), with a bar on top (Back, Undo, Redo, a menu,
// Export), the pages or the page being edited, at most one slim line, a second bar with the open tool's options and
// the row of tools at the bottom, as in Image Studio (phonebars.ts). Nothing here reads a PDF: the worker does all
// PDF work (packages/pdf-engine/src/api.ts). This screen shows pages, collects choices and sends them over.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import type { FrameIcon } from '@usethiskit/tool-sdk/icons';
import { JPG, PDF, PNG, WEBP } from '@usethiskit/tool-sdk/manifest';
import { acceptDrops, button, cleanFileName, dropZone, fileInput, formatBytes, h, icon, iconButton, messageOf, notice, plural, progressBar, replaceExtension } from '@usethiskit/tool-sdk/ui';
import { createMenu, createOptionBar, rovingFocus, type Entry } from '@usethiskit/tool-sdk/phonebars';
import { createStageZoom } from '@usethiskit/tool-sdk/stagezoom';
import { createSignaturePad, HANDS, INKS, paintTyped, signatureFromStrokes, signatureFromTyped, type Hand, type Ink } from '@usethiskit/tool-sdk/signature';
import { createBoxLayer, type Box } from '@usethiskit/tool-sdk/boxlayer';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import type { FinishOptions, PdfInfo, StudioItem, StudioMark, StudioPick, Thumbnail, Turn } from '@usethiskit/pdf-engine';
import { pictureSetting } from '@usethiskit/pdf-engine/compress-steps';
import { dressTextBox, fitTextBox } from '@usethiskit/pdf-engine/text-box';
import { canDrawAsText } from '@usethiskit/pdf-engine/edit-text';

/** The tools of the rail on a computer. Each one is something the studio really does. */
type Tool = 'organize' | 'edit' | 'sign' | 'redact' | 'compress' | 'protect' | 'clean';
/** The row of tools on a phone, and Export from the bar on top. */
type PhoneTool = 'pages' | 'edit' | 'sign' | 'shrink' | 'lock' | 'clean' | 'export';
type Kind = 'text' | 'picture' | 'white' | 'black';
type Colour = 'black' | 'blue' | 'red';

interface FileItem {
  id: string;
  name: string;
  size: number;
  pages: number;
  repaired: boolean;
  /** True when the file needed a password to open. It is saved without one unless it is locked again. */
  hadPassword: boolean;
}
interface PageItem {
  key: number;
  /** Id of the file this page comes from. Empty for a blank page. */
  file: string;
  /** Page number inside its file, from 0. -1 for a blank page. */
  index: number;
  turn: Turn;
  /** A blank page copies its size from this page. */
  like?: { doc: string; page: number };
}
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
  points: { width: number; height: number };
}
/** What was added on one page card, in the dots of its large picture. */
interface PageEdits {
  width: number;
  height: number;
  points: { width: number; height: number };
  boxes: Box[];
}
interface Locked {
  file: File;
  wrong: boolean;
}
interface ExportReport {
  bytes: Uint8Array;
  pages: number;
  marks: number;
  added: number;
  whites: number;
  textsAsPictures: number;
  cleaned: boolean;
  sizeBefore: number;
  sizeAfter: number;
  locked: boolean;
}

const PDF_KINDS = [PDF];
const PAGE_WIDTH = 1100;
const ZOOMS: [string, string][] = [['s', '75%'], ['m', '100%'], ['l', '150%']];
const TOOLS: [Tool, string, FrameIcon][] = [
  ['organize', msg('Organize Pages'), 'pages'],
  ['edit', msg('Edit PDF'), 'text'],
  ['sign', msg('Sign'), 'signature'],
  ['redact', msg('Redact'), 'black-box'],
  ['compress', msg('Compress'), 'stack'],
  ['protect', msg('Protect'), 'lock-key'],
  ['clean', msg('Remove details'), 'broom'],
];
const KINDS: [Kind, string, FrameIcon][] = [
  ['text', msg('Text'), 'text'],
  ['picture', msg('Picture or signature'), 'signature'],
  ['white', msg('White box'), 'white-box'],
  ['black', msg('Black out'), 'black-box'],
];
/** The row of tools on a phone: one word each. */
const PHONE_TOOLS: [PhoneTool, string, FrameIcon][] = [
  ['pages', msg('Pages'), 'pages'],
  ['edit', msg('Edit'), 'edit'],
  ['sign', msg('Sign'), 'signature'],
  ['shrink', msg('Compress'), 'stack'],
  ['lock', msg('Lock'), 'lock-key'],
  ['clean', msg('Clean'), 'broom'],
];
/** What to add to a page, in the phone's second bar: one or two short words each. */
const PHONE_KINDS: [Kind, string, FrameIcon][] = [
  ['text', msg('Text'), 'text'],
  ['picture', msg('Picture'), 'image'],
  ['white', msg('White out'), 'white-box'],
  ['black', msg('Black out'), 'black-box'],
];
const SIZES: [number, string][] = [[10, msg('Small')], [14, msg('Medium')], [20, msg('Large')]];
const COLOURS: [Colour, string, string][] = [['black', msg('Black'), '#000'], ['blue', msg('Blue'), '#1a40bf'], ['red', msg('Red'), '#c21a1a']];
const HINTS: Record<Kind, [string, string]> = {
  text: [msg('Tap the page where the text should start, then type. Your words appear on the page as you type.'), msg('Click the page where the text should start, then type. Your words appear on the page as you type.')],
  picture: [msg('Tap the page where the picture should go. Drag it to move it, or its corner to resize it.'), msg('Click the page where the picture should go. Drag it to move it, or its corner to resize it.')],
  white: [msg('Drag a finger across the part to cover.'), msg('Drag across the part to cover.')],
  black: [msg('Drag a finger across what should not be read. It is removed from the file when you export, not just hidden.'), msg('Drag across what should not be read. It is removed from the file when you export, not just hidden.')],
};

const baseName = (name: string) => cleanFileName(name.replace(/\.[a-z0-9]{2,5}$/i, ''), 'document');
const letter = (n: number): string => (n < 26 ? String.fromCharCode(65 + n) : letter(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26)));
const nextTurn = (turn: Turn, by: number): Turn => ((((turn + by) % 360) + 360) % 360) as Turn;
const isEditTool = (tool: Tool) => tool === 'edit' || tool === 'sign' || tool === 'redact';

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;
  const wideQuery = matchMedia('(min-width: 64rem)');
  const wide = () => wideQuery.matches;

  // ---------- state ----------
  let files: FileItem[] = [];
  let pages: PageItem[] = [];
  let nextKey = 1;
  let nextFile = 1;
  let problems: string[] = [];
  let locked: Locked[] = [];
  let tool: Tool = 'organize';
  let phoneTool: PhoneTool = 'pages';
  /** On a phone: the open tool's bar and slim line are showing. A second tap on the open tool hides them. */
  let barsOpen = true;
  /** On a phone: a bar in place of the open tool's (the question on Back). */
  let sheet: '' | 'leave' = '';
  /** On a phone: Sort is on, so a tap on a page picks it up and the arrows show where it can go. */
  let sorting = false;
  /** On a phone the password shows as it is typed, until the eye hides it: there is no second field to catch a typo. */
  let lockShown = false;
  /** On a phone, in Sign: the signature being drawn or typed, its ink and letters, and a note after Every page. */
  let signMaking: '' | 'draw' | 'type' = '';
  let signInk: Ink = 'black';
  let signHand: Hand = 'script';
  let signNote = '';
  let panelTab: 'pages' | 'document' = 'pages';
  const selected = new Set<number>();
  /** The page last pressed: the start of a Shift-click run, and the page Edit opens on. */
  let anchor = 0;
  /** True while the selected pages are being moved with taps: the places to put them are shown. */
  let placing = false;
  let zoom = 1;
  let undoList: PageItem[][] = [];
  let redoList: PageItem[][] = [];
  let outName = '';
  let nameEdited = false;
  let busy = false;
  const edits = new Map<number, PageEdits>();
  /** level 0 means "do not compress". */
  const finish = { level: 0, clean: false, lock: false, password: '', again: '', show: false };
  const open = { compress: true, protect: false };
  const studioSize = { key: '', size: '', saved: '', turn: 0, timer: 0 };
  const preview = { open: false, page: 0, pages: 0, turn: 0, urls: new Map<number, string>() };
  let kind: Kind = 'text';
  let lastText: TextData = { text: '', size: 14, colour: 'black' };
  let picture: PictureData | null = null;
  const views = new Map<string, PageView>();
  let editKey = 0;
  let editTurn = 0;
  const thumbs = new Map<string, string>();
  const waiting: { page: PageItem; img: HTMLImageElement }[] = [];
  let drawing = false;
  let dragKey = 0;

  const fileOf = (id: string) => files.find((f) => f.id === id);
  const smaller = () => finish.level > 0;
  /** True when the page editor is what the centre shows. */
  const editing = () => (wide() ? isEditTool(tool) : phoneTool === 'edit' || phoneTool === 'sign');

  // ---------- the engine ----------
  let engineReady = false;
  const whenEngine = (async () => {
    const wasm = await host.asset('mupdf');
    await engine.call('init', { wasm }, { transfer: [wasm] });
    engineReady = true;
  })();
  whenEngine.catch(() => {});

  // ---------- the parts of the screen, made once ----------
  const notes = h('div', { class: 'st-notes' });
  const zone = dropZone({
    title: t('Drop one or more PDFs here'),
    touchTitle: t('Choose your PDFs'),
    hint: t('Arrange, edit, sign, compress and lock your pages, then export once.'),
    buttonLabel: t('Choose PDF files'),
    icon: 'pdf',
    accepts: PDF_KINDS,
    multiple: true,
    touch: host.touch,
    onFiles: (list, rejected) => addFiles(list, rejected),
  });
  const more = fileInput(PDF_KINDS, true, (list, rejected) => addFiles(list, rejected, true));

  // The top bar.
  const titleName = h('p', { class: 'st-title__name' });
  const titleMeta = h('p', { class: 'st-title__meta' });
  const undoButton = iconAction('undo', t('Undo'), t('Undo the last page change'), undo);
  const redoButton = iconAction('redo', t('Redo'), t('Redo the page change'), redo);
  const zoomOut = iconAction('zoom-out', t('Smaller'), t('Show the pages smaller'), () => setZoom(-1));
  const zoomIn = iconAction('zoom-in', t('Larger'), t('Show the pages larger'), () => setZoom(1));
  const zoomLabel = h('span', { class: 'st-zoom__value', 'aria-live': 'polite' });
  const topExport = button(t('Export PDF'), { kind: 'primary', icon: 'export', onClick: () => exportAll() });
  topExport.classList.add('st-export');
  const top = h(
    'div',
    { class: 'st-top' },
    h('span', { class: 'st-chip only-wide', text: t('PDF Studio') }),
    h('span', { class: 'tile tile-sm st-top__tile' }, icon('pdf', 20)),
    h('div', { class: 'st-title' }, titleName, titleMeta),
    h('div', { class: 'st-top__group', role: 'group', 'aria-label': t('Page changes') }, undoButton, redoButton),
    h('div', { class: 'st-top__group st-zoom only-wide', role: 'group', 'aria-label': t('Size of the pages') }, zoomOut, zoomLabel, zoomIn),
    topExport,
  );

  // The rail of tools (computer) and the tabs (phone).
  const toolButtons = new Map<Tool, HTMLButtonElement>();
  const rail = h(
    'nav',
    { class: 'st-rail only-wide', 'aria-label': t('Tools') },
    ...TOOLS.map(([value, label, glyph]) => {
      const b = h('button', { class: 'st-railitem', type: 'button', onclick: () => pickTool(value) }, icon(glyph, 20), h('span', { text: t(label) }));
      toolButtons.set(value, b);
      return b;
    }),
    h('span', { class: 'st-rail__line', 'aria-hidden': 'true' }),
    h('button', { class: 'st-railitem', type: 'button', onclick: () => more.click() }, icon('add-file', 20), h('span', { text: t('Add files') })),
    h('button', { class: 'st-railitem', type: 'button', onclick: () => addBlank() }, icon('blank', 20), h('span', { text: t('Blank page') })),
  );
  // Pages: the toolbar over the canvas (computer), the grid.
  const countPill = h('span', { class: 'st-count', role: 'status', 'aria-live': 'polite' });
  const selectAllBox = h('input', { type: 'checkbox', id: 'st-all' });
  selectAllBox.addEventListener('change', () => toggleAll(selectAllBox.checked));
  const toolbarActions = [
    barButton(t('Rotate Left'), 'rotate-left', () => turnSelected(270)),
    barButton(t('Rotate Right'), 'rotate-right', () => turnSelected(90)),
    barButton(t('Duplicate'), 'copy', duplicateSelected),
    barButton(t('Delete'), 'trash', deleteSelected),
    barButton(t('Extract'), 'extract', extractSelected),
  ];
  const toolbar = h(
    'div',
    { class: 'st-toolbar' },
    countPill,
    h('div', { class: 'st-toolbar__actions only-wide', role: 'group', 'aria-label': t('What to do with the selected pages') }, ...toolbarActions),
    h('label', { class: 'st-selectall', for: 'st-all' }, selectAllBox, h('span', { text: t('Select All') })),
  );
  const placingBanner = h('div', { class: 'notice st-placing', role: 'status' }, icon('move', 18), h('span', { class: 'st-placing__text' }), button(t('Cancel'), { kind: 'secondary', size: 'sm', onClick: () => stopPlacing() }));
  const pageHint = h('p', { class: 'st-hint' });
  const grid = h('ol', { class: 'pagegrid st-grid', 'aria-label': t('Pages, in the order they will be saved') });
  const floatBar = h(
    'div',
    { class: 'st-float only-wide', role: 'group', 'aria-label': t('More tools') },
    barButton(t('Merge / Add Files'), 'add-file', () => more.click()),
    barButton(t('Split PDF'), 'scissors', splitPages),
    barButton(t('Compress'), 'stack', () => pickTool('compress')),
    barButton(t('Protect'), 'lock-key', () => pickTool('protect')),
    barButton(t('Sign'), 'signature', () => pickTool('sign')),
  );
  const canvas = h('div', { class: 'st-canvas' }, placingBanner, pageHint, grid);
  const pagesPart = h('section', { class: 'st-pages', 'aria-label': t('Pages') }, toolbar, canvas, floatBar);

  // Edit: one page at a time.
  const editTitle = h('p', { class: 'st-edit__title' });
  const editWhere = h('span', { class: 'st-pager__where', role: 'status', 'aria-live': 'polite' });
  const editPrev = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page'), onClick: () => showEditPage(editPosition() - 1) });
  const editNext = button(t('Next'), { kind: 'secondary', size: 'sm', icon: 'forward', ariaLabel: t('Next page'), onClick: () => showEditPage(editPosition() + 1) });
  const layer = createBoxLayer({
    noun: t('Added item'),
    onChange: keepEdits,
    onEmpty: () => addMiddle.focus(),
    decorate,
    onTap: (x, y) => {
      const v = currentView();
      if (!v) return null;
      if (kind === 'text') {
        // Typing starts at once, on the page. `keepEdits` moves the focus once the layer has drawn the new box.
        placed = true;
        return { x, y, w: v.width * 0.3, h: v.width * 0.03, kind: 'text', data: { ...lastText, text: '' } };
      }
      if (kind === 'picture' && picture) return { x, y, w: v.width * 0.25, h: v.width * 0.25 * picture.ratio, kind: 'picture', data: picture };
      return null;
    },
  });
  const pageImg = h('img', { class: 'st-edit__page', alt: '', decoding: 'async' });
  const stage = h('div', { class: 'st-stage' }, pageImg, layer.element);
  const kindButtons = KINDS.map(([value, label, glyph]) => h('button', { class: 'st-kind', type: 'button', 'aria-pressed': String(value === kind), onclick: () => setKind(value, true) }, icon(glyph, 20), h('span', { text: t(label) })));
  const pictureInput = fileInput([JPG, PNG, WEBP], false, (list, rejected) => loadPicture(list[0], rejected[0]));
  const addMiddle = button(t('Add in the middle'), { kind: 'secondary', size: 'sm', icon: 'plus', onClick: addInMiddle });
  const removeItem = button(t('Remove'), { kind: 'quiet', size: 'sm', icon: 'trash', ariaLabel: t('Remove the chosen item'), onClick: () => layer.removeSelected() });
  const clearItems = button(t('Remove all on this page'), { kind: 'quiet', size: 'sm', icon: 'clear', ariaLabel: t('Remove all on this page'), onClick: () => layer.clear() });
  const editHint = h('p', { class: 'st-hint' });
  const editStatus = h('p', { class: 'st-edit__status', role: 'status', 'aria-live': 'polite' });
  // The words of the chosen text box are typed on the page, in this box.
  const words = h('textarea', { rows: '1', spellcheck: 'true', autocapitalize: 'sentences', 'aria-label': t('Your text'), wrap: 'off' });
  /** True after a tap on the page: a new or newly chosen text box is then typed in at once. */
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
  const kindsBox = h('div', { class: 'st-kinds', role: 'group', 'aria-label': t('What to add') }, ...kindButtons);
  const editBlank = h('p', { class: 'st-hint st-edit__blank', text: t('A blank page has nothing to edit. Choose another page.') });
  const editButtons = h('div', { class: 'st-edit__buttons' }, addMiddle, removeItem, clearItems, pictureInput);
  const editTools = h(
    'div',
    { class: 'st-edit__tools' },
    h('p', { class: 'st-panel__title', text: t('Add to this page') }),
    kindsBox,
    editHint,
    editButtons,
    textPanel,
    editStatus,
  );
  // The page in a view of its own: on a phone two fingers zoom and move it, and one finger still places and moves things
  // on it (stagezoom.ts). On a computer the page is as before.
  const editView = h('div', { class: 'st-view' }, stage);
  const pageZoom = createStageZoom({
    view: editView,
    stage,
    most: () => 4,
    cancel: (pointerId) => layer.element.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId })),
    freeToMove: () => false,
    label: (n) => t('Zoomed to {n}%. Show the whole page', { n }),
    enabled: () => !wide(),
  });
  const signPad = createSignaturePad({ label: t('Drawing area. Draw your signature here with a finger or a mouse.'), hint: t('Sign here'), ink: () => signInk, onStroke: () => renderPhone() });
  const signTyped = h('input', { class: 'studio__slimname', id: 'studio-m-signname', type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '60' });
  const signPreview = h('canvas', { class: 'signpreview', role: 'img', 'aria-label': t('How your typed signature will look') }) as HTMLCanvasElement;
  const signPreviewBox = h('div', { class: 'signpad is-preview' }, signPreview);
  const signMaker = h('div', { class: 'st-signmaker', hidden: true }, signPad.element, signPreviewBox);
  signTyped.addEventListener('input', () => {
    paintTyped(signPreview, signTyped.value, signHand, signInk);
    renderPhone();
  });
  signTyped.addEventListener('keydown', (e) => e.stopPropagation());
  const signSample = h('img', { class: 'st-signsample', alt: t('Your signature') });
  const pager = h('div', { class: 'st-pager' }, editPrev, h('div', { class: 'st-pager__mid' }, editTitle, editWhere), editNext);
  const editPart = h('section', { class: 'st-edit', 'aria-label': t('Edit') }, pager, editBlank, editView, signMaker, pageZoom.button);

  // The settings that apply to the whole file: Compress, Remove hidden details, Password protect.
  const sizeLine = h('p', { class: 'studiosize', id: 'studio-size', role: 'status', 'aria-live': 'polite' });
  const levelChip = h('span', { class: 'st-levelchip' });
  const slider = h('input', { class: 'studioslider', id: 'studio-level', type: 'range', min: '0', max: '100', step: '1', value: String(finish.level), 'aria-label': t('Compress how much'), 'aria-describedby': 'studio-level-text' });
  const sliderText = h('p', { class: 'st-card__help', id: 'studio-level-text' });
  slider.addEventListener('input', () => {
    finish.level = Number(slider.value);
    describeLevel();
    closePreview();
    measure(450);
  });
  slider.addEventListener('change', () => measure(0));
  const compressBody = h('div', { class: 'st-card__body' }, h('div', { class: 'st-slider' }, slider, levelChip), h('div', { class: 'studioslider__ends', 'aria-hidden': 'true' }, h('span', { text: t('Off') }), h('span', { text: t('Smallest file') })), sliderText, sizeLine);
  const compressCard = foldCard('compress', 'stack', t('Compress'), t('Make the file smaller for email and upload limits.'), compressBody);

  const cleanBox = h('input', { type: 'checkbox', id: 'studio-clean', class: 'st-switch', role: 'switch' });
  cleanBox.addEventListener('change', () => {
    finish.clean = cleanBox.checked;
    closePreview();
    measure(0);
  });
  const cleanRow = h('label', { class: 'st-row', for: 'studio-clean' }, icon('broom', 20), h('span', { class: 'st-row__text' }, h('strong', { text: t('Remove hidden details') }), h('small', { text: t('Author, dates, program names and attached files.') })), cleanBox);

  const lockBox = h('input', { type: 'checkbox', id: 'studio-lock', class: 'st-switch', role: 'switch' });
  const pwFirst = h('input', { class: 'pwrow__input', id: 'studio-pw', type: 'password', autocomplete: 'new-password', spellcheck: 'false', placeholder: t('Password'), 'aria-label': t('Password') });
  const pwSecond = h('input', { class: 'pwrow__input', id: 'studio-pw2', type: 'password', autocomplete: 'new-password', spellcheck: 'false', placeholder: t('Type it again'), 'aria-label': t('Type the password again') });
  const reveal = h('input', { type: 'checkbox', id: 'studio-show' });
  const pwFields = h('div', { class: 'studiopw' }, pwFirst, pwSecond, h('label', { class: 'check', for: 'studio-show' }, reveal, h('span', { text: t('Show the password') })));
  const lockedNote = h('p', { class: 'st-lockednote' });
  lockBox.addEventListener('change', () => {
    finish.lock = lockBox.checked;
    pwFields.hidden = !finish.lock;
    refreshFinish();
    if (finish.lock) pwFirst.focus();
  });
  pwFirst.addEventListener('input', () => { finish.password = pwFirst.value; refreshFinish(); });
  pwSecond.addEventListener('input', () => { finish.again = pwSecond.value; refreshFinish(); });
  for (const input of [pwFirst, pwSecond]) input.addEventListener('keydown', (e) => e.stopPropagation());
  reveal.addEventListener('change', () => { finish.show = reveal.checked; pwFirst.type = pwSecond.type = finish.show ? 'text' : 'password'; });
  pwFields.hidden = true;
  const protectBody = h('div', { class: 'st-card__body' }, h('label', { class: 'st-row st-row-plain', for: 'studio-lock' }, h('span', { class: 'st-row__text' }, h('strong', { text: t('Lock with a password') }), h('small', { text: t('Nobody can open the PDF without it.') })), lockBox), pwFields, lockedNote);
  const protectCard = foldCard('protect', 'lock-key', t('Password Protect'), t('Lock the file, or save a locked file without its password.'), protectBody);
  const finishHint = h('p', { class: 'st-finishhint', role: 'status' });
  const settings = h('div', { class: 'st-settings' }, compressCard, h('div', { class: 'st-box st-card-row' }, cleanRow), protectCard, finishHint);

  // The right panel on a computer: Pages and Document.
  const panelTabs = h(
    'div',
    { class: 'st-paneltabs', role: 'group', 'aria-label': t('Panel') },
    h('button', { class: 'st-paneltab', type: 'button', dataset: { tab: 'pages' }, onclick: () => { panelTab = 'pages'; render(); } }),
    h('button', { class: 'st-paneltab', type: 'button', dataset: { tab: 'document' }, onclick: () => { panelTab = 'document'; render(); } }, t('Document')),
  );
  const pageActions = h(
    'div',
    { class: 'st-pageactions' },
    h('p', { class: 'st-panel__title', text: t('Page Actions') }),
    h(
      'div',
      { class: 'st-actiongrid' },
      panelButton(t('Rotate Left'), 'rotate-left', () => turnSelected(270), true),
      panelButton(t('Rotate Right'), 'rotate-right', () => turnSelected(90), true),
      panelButton(t('Duplicate'), 'copy', duplicateSelected, true),
      panelButton(t('Delete'), 'trash', deleteSelected, true),
      panelButton(t('Extract Pages'), 'extract', extractSelected, true),
      panelButton(t('Blank Page'), 'blank', addBlank, false),
    ),
    h('div', { class: 'st-box st-card-row st-reorder' }, icon('grip', 20), h('span', { class: 'st-row__text' }, h('strong', { text: t('Reorder Pages') }), h('small', { text: t('Drag and drop thumbnails to rearrange pages. With the keyboard: select pages, then Alt and an arrow key.') }))),
  );

  // Document: the file name, the preview and the export.
  const nameInput = h('input', { id: 'outname', autocomplete: 'off', spellcheck: 'false', enterKeyHint: 'done' });
  nameInput.addEventListener('input', () => {
    outName = nameInput.value;
    nameEdited = true;
  });
  nameInput.addEventListener('keydown', (e) => e.stopPropagation());
  const fileList = h('ul', { class: 'st-files' });
  const previewButton = button(t('Preview'), { kind: 'secondary', size: 'lg', icon: 'eye', onClick: () => openPreview() });
  const docExport = button(t('Export PDF'), { kind: 'primary', size: 'lg', icon: 'export', onClick: () => exportAll() });
  const previewImg = h('img', { class: 'studiopreview__page', alt: '', decoding: 'async' });
  const previewWhere = h('span', { class: 'studiopreview__where', role: 'status', 'aria-live': 'polite' });
  const previewMeta = h('p', { class: 'studiopreview__meta' });
  const previewPrev = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page of the preview'), onClick: () => showPreviewPage(preview.page - 1) });
  const previewNext = button(t('Next'), { kind: 'secondary', size: 'sm', ariaLabel: t('Next page of the preview'), onClick: () => showPreviewPage(preview.page + 1) });
  const previewBox = h(
    'section',
    { class: 'studiopreview', 'aria-label': t('Preview'), hidden: true },
    h('div', { class: 'toolbar' }, h('p', { class: 'studiopreview__title', text: t('Preview') }), h('span', { class: 'toolbar__gap' }), previewPrev, previewWhere, previewNext, button(t('Close'), { kind: 'quiet', size: 'sm', icon: 'x', ariaLabel: t('Close the preview'), onClick: () => closePreview() })),
    previewMeta,
    previewImg,
  );
  const startAgainButton = button(t('Start again'), { kind: 'quiet', size: 'sm', onClick: startAgain });
  const documentPart = h(
    'div',
    { class: 'st-document' },
    h('p', { class: 'st-panel__title', text: t('Your files') }),
    fileList,
    h('div', { class: 'field' }, h('label', { for: 'outname', text: t('File name') }), nameInput),
    h('div', { class: 'st-doc__buttons' }, previewButton, docExport),
    previewBox,
    startAgainButton,
  );
  const sidePages = h('div', { class: 'st-sidepages' }, pageActions);
  const side = h('aside', { class: 'st-side', 'aria-label': t('Panel') }, panelTabs, sidePages, documentPart, editTools);

  // ---------- the phone: a dark editor that fills the screen (docs/DESIGN.md) ----------
  // The bar on top: Back, Undo, Redo, a menu of what is rarely needed, and a bright Export at the right.
  const phoneBack = iconButton('back', t('Close the editor'), () => leave(), 20);
  const phoneUndo = iconButton('undo', t('Undo the last page change'), undo, 20);
  const phoneRedo = iconButton('redo', t('Redo the page change'), redo, 20);
  const phoneMenu = createMenu(t('More'), [
    // Export makes the PDF at once: the preview and the file name are here, in the Export bar they open.
    { label: t('Preview'), icon: 'eye', run: () => { openPhone('export', true); void openPreview(); } },
    { label: t('File name'), icon: 'text', run: () => openPhone('export', true) },
    { label: t('Add files'), icon: 'add-file', run: () => more.click() },
    { label: t('Blank page'), icon: 'blank', run: () => addBlank() },
    { label: t('Split PDF'), icon: 'scissors', run: () => splitPages() },
    { label: t('Start again'), icon: 'start-over', run: () => startAgain() },
  ]);
  // One press makes the PDF and shows it ready to download and share (the owner: one press on Save saves).
  const phoneExport = button(t('Export'), { kind: 'primary', size: 'sm', icon: 'export', ariaLabel: t('Export PDF'), onClick: () => void exportAll() });
  phoneExport.classList.add('st-pexport');
  const phoneTop = h('div', { class: 'st-ptop' }, phoneBack, phoneUndo, phoneRedo, h('span', { class: 'st-ptop__gap' }), phoneMenu.element, phoneExport);
  // At most one slim line, then the open tool's options, then the row of tools at the very bottom.
  const slim = h('div', { class: 'studio__slim', hidden: true });
  const opts = createOptionBar(t('Tools'), () => renderPhone());
  const phoneToolButtons = new Map<PhoneTool, HTMLButtonElement>();
  const phoneTools = h(
    'div',
    { class: 'st-ptools', role: 'toolbar', 'aria-label': t('Tools') },
    ...PHONE_TOOLS.map(([value, label, glyph]) => {
      const b = h('button', { class: 'st-ptool', type: 'button', 'aria-pressed': 'false', dataset: { tool: value }, onclick: () => openPhone(value) }, icon(glyph, 22), h('span', { text: t(label) }));
      phoneToolButtons.set(value, b);
      return b;
    }),
  );
  rovingFocus(phoneTools, '.st-ptool');
  const phoneBars = h('div', { class: 'st-pbars' }, slim, opts.element, phoneTools);

  const centre = h('div', { class: 'st-centre' }, pagesPart, editPart);
  const workspace = h('div', { class: 'st', hidden: true }, top, phoneTop, rail, centre, side, phoneBars, more);
  const working = h('div', { class: 'st-working', hidden: true });
  const done = h('div', { class: 'st-done', hidden: true });
  const view = h('section', { class: 'work studio', 'aria-label': t('PDF Studio') }, notes, zone, workspace, working, done);
  root.append(view);
  acceptDrops(centre, PDF_KINDS, (list, rejected) => addFiles(list, rejected, true));
  acceptDrops(zone, PDF_KINDS, (list, rejected) => addFiles(list, rejected));

  // ---------- small makers ----------
  function iconAction(glyph: FrameIcon, label: string, aria: string, run: () => void): HTMLButtonElement {
    return button(label, { kind: 'quiet', size: 'sm', icon: glyph, ariaLabel: aria, onClick: run });
  }
  function barButton(label: string, glyph: FrameIcon, run: () => void): HTMLButtonElement {
    return h('button', { class: 'st-barbtn', type: 'button', title: label, onclick: run }, icon(glyph, 18), h('span', { text: label }));
  }
  function panelButton(label: string, glyph: FrameIcon, run: () => void, needsSelection: boolean): HTMLButtonElement {
    const b = h('button', { class: 'st-panelbtn', type: 'button', onclick: run }, icon(glyph, 18), h('span', { text: label }));
    if (needsSelection) b.dataset.needs = 'selection';
    return b;
  }
  function foldCard(which: 'compress' | 'protect', glyph: FrameIcon, title: string, help: string, body: HTMLElement): HTMLElement {
    const head = h(
      'button',
      { class: 'st-card__head', type: 'button', 'aria-expanded': String(open[which]), onclick: () => { open[which] = !open[which]; paintCards(); } },
      icon(glyph, 20),
      h('span', { class: 'st-row__text' }, h('strong', { text: title }), h('small', { text: help })),
      icon('caret-down', 18),
    );
    return h('div', { class: 'st-box st-fold', dataset: { card: which } }, head, body);
  }
  function paintCards() {
    for (const card of settings.querySelectorAll<HTMLElement>('.st-fold')) {
      const which = card.dataset.card as 'compress' | 'protect';
      card.classList.toggle('is-open', open[which]);
      card.querySelector('.st-card__head')!.setAttribute('aria-expanded', String(open[which]));
      (card.querySelector('.st-card__body') as HTMLElement).hidden = !open[which];
    }
  }
  function focusSetting(el: HTMLElement) {
    requestAnimationFrame(() => {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true });
    });
  }

  // ---------- thumbnails, drawn one at a time, only for pages on screen ----------
  const thumbKey = (p: PageItem) => `${p.file}:${p.index}`;
  async function drawNext() {
    if (drawing) return;
    drawing = true;
    while (waiting.length) {
      const { page, img } = waiting.shift()!;
      if (!img.isConnected) continue;
      const key = thumbKey(page);
      try {
        let url = thumbs.get(key);
        if (!url) {
          const thumb = await engine.call<Thumbnail>('thumbnail', { id: page.file, page: page.index, width: 300 });
          url = URL.createObjectURL(new Blob([thumb.bytes as BlobPart], { type: 'image/jpeg' }));
          thumbs.set(key, url);
        }
        for (const other of grid.querySelectorAll<HTMLImageElement>(`img[data-thumb="${key}"]`)) {
          other.src = url;
          other.hidden = false;
        }
      } catch {
        /* the page card keeps its placeholder */
      }
    }
    drawing = false;
  }
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      seen.unobserve(entry.target);
      const img = entry.target.querySelector('img');
      const page = pages.find((p) => String(p.key) === (entry.target as HTMLElement).dataset.key);
      if (img && page && page.index >= 0) {
        waiting.push({ page, img });
        drawNext();
      }
    }
  });

  // ---------- opening files ----------
  async function addFiles(list: File[], rejected: File[] = [], afterSelection = false) {
    if (busy) return;
    problems = rejected.map((f) => t('"{name}" is not a PDF, so it was left out.', { name: f.name }));
    if (!list.length) {
      render();
      return;
    }
    busy = true;
    const bar = progressBar();
    working.replaceChildren(bar.element);
    showPart('working');
    bar.set(0.05, engineReady ? t('Opening…') : t('Getting the PDF engine ready. This happens once.'));
    try {
      await whenEngine;
    } catch (error) {
      busy = false;
      problems = [messageOf(error)];
      render();
      return;
    }
    const before = snapshot();
    let at = afterSelection ? insertPosition() : pages.length;
    let added = 0;
    for (const [i, file] of list.entries()) {
      bar.set((i + 0.5) / list.length, t('Opening {name}…', { name: file.name }));
      const n = await openOne(file, undefined, at);
      at += n;
      added += n;
    }
    busy = false;
    if (added && before.length) remember(before);
    render();
    host.reveal();
  }

  async function openOne(file: File, password: string | undefined, at: number): Promise<number> {
    const id = `f${nextFile++}`;
    try {
      const bytes = await file.arrayBuffer();
      const info = await engine.call<PdfInfo>('open', { id, bytes, password }, { transfer: [bytes] });
      if (info.needsPassword) {
        locked.push({ file, wrong: false });
        return 0;
      }
      files.push({ id, name: file.name, size: file.size, pages: info.pages, repaired: info.repaired, hadPassword: password !== undefined });
      const fresh: PageItem[] = [];
      for (let index = 0; index < info.pages; index++) fresh.push({ key: nextKey++, file: id, index, turn: 0 });
      pages.splice(Math.min(at, pages.length), 0, ...fresh);
      return info.pages;
    } catch (error) {
      if ((error as { code?: string }).code === 'wrong-password') locked.push({ file, wrong: true });
      else problems.push(`"${file.name}": ${messageOf(error)}`);
      return 0;
    }
  }

  function startAgain() {
    files = [];
    pages = [];
    locked = [];
    problems = [];
    selected.clear();
    edits.clear();
    undoList = [];
    redoList = [];
    placing = false;
    waiting.length = 0;
    for (const url of thumbs.values()) URL.revokeObjectURL(url);
    thumbs.clear();
    for (const v of views.values()) URL.revokeObjectURL(v.url);
    views.clear();
    outName = '';
    nameEdited = false;
    // A typed password is not kept for the next document.
    finish.password = finish.again = '';
    finish.lock = false;
    pwFirst.value = pwSecond.value = '';
    lockBox.checked = false;
    pwFields.hidden = true;
    tool = 'organize';
    phoneTool = 'pages';
    barsOpen = true;
    sheet = '';
    sorting = false;
    pageZoom.reset();
    engine.call('reset').catch(() => {});
    done.replaceChildren();
    render();
    host.reveal();
  }

  // ---------- page changes, with undo ----------
  function snapshot() {
    return pages.map((p) => ({ ...p }));
  }
  function remember(before = snapshot()) {
    undoList.push(before);
    if (undoList.length > 100) undoList.shift();
    redoList = [];
  }
  function undo() {
    const previous = undoList.pop();
    if (!previous) return;
    redoList.push(snapshot());
    pages = previous;
    afterPageChange();
  }
  function redo() {
    const next = redoList.pop();
    if (!next) return;
    undoList.push(snapshot());
    pages = next;
    afterPageChange();
  }
  function afterPageChange() {
    const keys = new Set(pages.map((p) => p.key));
    for (const key of [...selected]) if (!keys.has(key)) selected.delete(key);
    placing = false;
    render();
    if (editing()) showEditPage(editPosition());
  }

  function selectedPages() {
    return pages.filter((p) => selected.has(p.key));
  }
  /** Where new pages go: after the last selected page, or at the end. */
  function insertPosition(): number {
    let last = -1;
    pages.forEach((p, i) => {
      if (selected.has(p.key)) last = i;
    });
    return last >= 0 ? last + 1 : pages.length;
  }

  function turnSelected(by: number) {
    if (!selected.size) return;
    remember();
    pages = pages.map((p) => (selected.has(p.key) && p.index >= 0 ? { ...p, turn: nextTurn(p.turn, by) } : p));
    render();
  }

  function duplicateSelected() {
    if (!selected.size) return;
    remember();
    const copies: number[] = [];
    const out: PageItem[] = [];
    for (const p of pages) {
      out.push(p);
      if (!selected.has(p.key)) continue;
      const copy = { ...p, key: nextKey++ };
      const own = edits.get(p.key);
      if (own) edits.set(copy.key, { ...own, boxes: own.boxes.map((b) => ({ ...b })) });
      out.push(copy);
      copies.push(copy.key);
    }
    pages = out;
    selected.clear();
    for (const key of copies) selected.add(key);
    render();
  }

  function deleteSelected() {
    if (!selected.size) return;
    if (selected.size >= pages.length) {
      problems = [t('A PDF needs at least one page. Keep one, or press Start again.')];
      render();
      return;
    }
    remember();
    const first = pages.findIndex((p) => selected.has(p.key));
    pages = pages.filter((p) => !selected.has(p.key));
    selected.clear();
    problems = [];
    render();
    const next = pages[Math.min(first, pages.length - 1)];
    if (next) focusCard(next.key);
  }

  function addBlank() {
    if (!pages.length) return;
    remember();
    const at = insertPosition();
    const near = pages[Math.max(0, at - 1)] ?? pages[0];
    const like = near.index >= 0 ? { doc: near.file, page: near.index } : near.like;
    const blank: PageItem = { key: nextKey++, file: '', index: -1, turn: 0, like };
    pages.splice(at, 0, blank);
    selected.clear();
    selected.add(blank.key);
    if (isEditTool(tool)) tool = 'organize';
    if (phoneTool === 'edit') phoneTool = 'pages';
    render();
    focusCard(blank.key);
  }

  /** Moves the selected pages, in their order, to just before the page at `position` (or to the end). */
  function moveSelectedTo(position: number) {
    const moving = selectedPages();
    if (!moving.length) return;
    remember();
    const before = pages.slice(0, position).filter((p) => !selected.has(p.key));
    const after = pages.slice(position).filter((p) => !selected.has(p.key));
    pages = [...before, ...moving, ...after];
    placing = false;
    if (sorting) selected.clear();
    render();
    focusCard(moving[0].key);
  }

  /** Moves the selected pages one place earlier or later, for the keyboard. */
  function nudgeSelected(by: -1 | 1) {
    const moving = selectedPages();
    if (!moving.length) return;
    const first = pages.indexOf(moving[0]);
    const last = pages.indexOf(moving[moving.length - 1]);
    if (last - first + 1 !== moving.length) {
      moveSelectedTo(first);
      return;
    }
    if ((by < 0 && first === 0) || (by > 0 && last === pages.length - 1)) return;
    remember();
    const rest = pages.filter((p) => !selected.has(p.key));
    rest.splice(by < 0 ? first - 1 : first + 1, 0, ...moving);
    pages = rest;
    render();
    focusCard(moving[0].key);
  }

  function startPlacing() {
    if (!selected.size) return;
    placing = true;
    render();
    grid.querySelector<HTMLElement>('.pagecard__slot, .pagecard__endslot')?.focus({ preventScroll: true });
  }
  function stopPlacing() {
    placing = false;
    if (sorting) selected.clear();
    render();
    const first = selectedPages()[0];
    if (first) focusCard(first.key);
  }

  function toggleAll(on: boolean) {
    if (on) for (const p of pages) selected.add(p.key);
    else selected.clear();
    placing = false;
    render();
  }

  function setZoom(by: number) {
    zoom = Math.max(0, Math.min(ZOOMS.length - 1, zoom + by));
    paintTop();
  }

  function focusCard(key: number) {
    requestAnimationFrame(() => grid.querySelector<HTMLElement>(`[data-key="${key}"] .pagecard__main`)?.focus({ preventScroll: false }));
  }

  // ---------- what goes into the file ----------
  function picks(list: PageItem[] = pages): StudioPick[] {
    return list.map((p) => {
      if (p.index < 0) return { blank: true, width: 595.28, height: 841.89, like: p.like };
      const own = edits.get(p.key);
      const pick: StudioPick = { doc: p.file, page: p.index, turn: p.turn };
      if (own && own.boxes.length) {
        const marks: StudioMark[] = [];
        const items: StudioItem[] = [];
        for (const b of own.boxes) {
          const base = { x: b.x / own.width, y: b.y / own.height, w: b.w / own.width, h: b.h / own.height };
          if (b.kind === 'black') marks.push(base);
          else if (b.kind === 'white') items.push({ ...base, kind: 'white' });
          else if (b.kind === 'picture') items.push({ ...base, kind: 'picture', picture: (b.data as PictureData).bytes });
          else if (b.kind === 'text') {
            const data = b.data as TextData;
            if (data.text.trim()) items.push({ ...base, kind: 'text', text: data.text, size: data.size, colour: data.colour });
          }
        }
        if (marks.length) pick.marks = marks;
        if (items.length) pick.items = items;
        (pick as StudioPick & { points?: PageEdits['points'] }).points = own.points;
      }
      return pick;
    });
  }

  /** Text in a writing system the engine has no letters for is drawn by the browser, as a sharp picture of the words. */
  async function withDrawnWords(list: StudioPick[]): Promise<StudioPick[]> {
    for (const pick of list) {
      const points = (pick as StudioPick & { points?: PageEdits['points'] }).points;
      delete (pick as StudioPick & { points?: unknown }).points;
      if ('blank' in pick || !pick.items || !points) continue;
      for (const item of pick.items) {
        if (item.kind !== 'text' || !item.text || canDrawAsText(item.text)) continue;
        const drawn = await wordsAsPicture({ text: item.text, size: item.size ?? 14, colour: item.colour ?? 'black' });
        if (drawn) Object.assign(item, { picture: drawn.bytes, w: drawn.width / points.width, h: drawn.height / points.height });
      }
    }
    return list;
  }

  async function wordsAsPicture(data: TextData): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
    const scale = 4;
    const lines = data.text.split('\n');
    const canvasEl = document.createElement('canvas');
    const pen = canvasEl.getContext('2d')!;
    const font = `${data.size * scale}px Helvetica, Arial, sans-serif`;
    pen.font = font;
    const widest = Math.max(1, ...lines.map((line) => pen.measureText(line).width));
    canvasEl.width = Math.ceil(widest + data.size * scale * 0.4);
    canvasEl.height = Math.ceil(lines.length * data.size * scale * 1.25 + data.size * scale * 0.3);
    pen.font = font;
    pen.textBaseline = 'top';
    pen.fillStyle = COLOURS.find((c) => c[0] === data.colour)?.[2] ?? '#000';
    lines.forEach((line, i) => pen.fillText(line, data.size * scale * 0.2, (i * 1.25 + 0.15) * data.size * scale));
    const blob = await new Promise<Blob | null>((resolve) => canvasEl.toBlob(resolve, 'image/png'));
    if (!blob) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvasEl.width / scale, height: canvasEl.height / scale };
  }

  const firstBase = () => (files[0] ? baseName(files[0].name) : 'document');
  const defaultName = () => `${firstBase()}-edited.pdf`;
  const finalName = () => cleanFileName(replaceExtension((nameEdited && outName.trim()) || defaultName(), 'pdf'), 'document.pdf');
  const finishOptions = (withPassword: boolean): FinishOptions => ({ clean: finish.clean || undefined, smaller: smaller() ? finish.level / 25 : undefined, password: withPassword && finish.lock ? finish.password : undefined });

  function passwordProblem(): string {
    if (!finish.lock) return '';
    if (!finish.password) return t('Type the password for the lock, or switch it off.');
    if (finish.password.includes(',')) return t('A password cannot contain a comma here.');
    if (finish.password !== finish.again) return finish.again ? t('The two passwords are not the same.') : t('Type the password a second time.');
    return '';
  }

  async function exportAll() {
    if (busy || !pages.length) return;
    const problem = passwordProblem();
    if (problem) {
      open.protect = true;
      paintCards();
      if (wide()) {
        panelTab = 'pages';
        if (isEditTool(tool)) tool = 'protect';
      } else {
        phoneTool = 'lock';
        barsOpen = true;
        sheet = '';
      }
      render();
      finishHint.textContent = problem;
      if (wide()) (finish.password ? pwSecond : pwFirst).focus();
      else {
        renderPhone();
        slim.querySelector<HTMLInputElement>('input')?.focus();
      }
      return;
    }
    await produce(pages, finishOptions(true), finalName(), 'all');
  }

  async function extractSelected() {
    const list = selectedPages();
    if (busy || !list.length) return;
    await produce(list, {}, `${firstBase()}-pages.pdf`, 'extract');
  }

  async function produce(list: PageItem[], options: FinishOptions, name: string, what: 'all' | 'extract') {
    busy = true;
    closePreview();
    host.primary(null);
    const bar = progressBar();
    working.replaceChildren(bar.element);
    showPart('working');
    host.reveal();
    try {
      const chosen = await withDrawnWords(picks(list));
      const out = await engine.call<ExportReport>('studioExport', { picks: chosen, options }, { onProgress: (f, note) => bar.set(f, note) });
      busy = false;
      showResult(name, out, what, options);
    } catch (error) {
      busy = false;
      problems = [messageOf(error)];
      render();
      host.reveal();
    }
  }

  /** Split PDF: one PDF for each selected page, or for every page when none is selected, in one ZIP. */
  async function splitPages() {
    if (busy || !pages.length) return;
    const list = selected.size ? selectedPages() : pages;
    busy = true;
    closePreview();
    host.primary(null);
    const bar = progressBar();
    working.replaceChildren(bar.element);
    showPart('working');
    host.reveal();
    try {
      const made: { name: string; bytes: Uint8Array }[] = [];
      const width = String(list.length).length;
      for (const [i, p] of list.entries()) {
        bar.set(i / list.length, t('Made {n} of {count} files…', { n: i, count: list.length }));
        const chosen = await withDrawnWords(picks([p]));
        const out = await engine.call<ExportReport>('studioExport', { picks: chosen, options: {} });
        made.push({ name: `${firstBase()}-page-${String(pages.indexOf(p) + 1).padStart(width, '0')}.pdf`, bytes: out.bytes });
      }
      bar.set(0.98, t('Packing the files…'));
      const zip = await engine.call<{ bytes: Uint8Array }>('zip', { files: made });
      busy = false;
      const name = `${firstBase()}-split.zip`;
      const save = () => host.save(name, zip.bytes, 'application/zip');
      const download = button(t('Download all {n} as ZIP', { n: made.length }), { kind: 'primary', size: 'lg', icon: 'download', onClick: save });
      resultScreen(t('Your {n} PDFs are ready', { n: made.length }), `${name} · ${formatBytes(zip.bytes.length)}`, download, null, [t('One PDF for each page. Your pages are still in the studio.')]);
      host.primary({ label: t('Download all as ZIP'), enabled: true, run: save, element: download });
    } catch (error) {
      busy = false;
      problems = [messageOf(error)];
      render();
      host.reveal();
    }
  }

  function showResult(name: string, out: ExportReport, what: 'all' | 'extract', options: FinishOptions) {
    const save = () => host.save(name, out.bytes, 'application/pdf');
    const download = button(t('Download'), { kind: 'primary', size: 'lg', icon: 'download', onClick: save });
    const share = host.canShare ? button(t('Share'), { kind: 'secondary', size: 'lg', icon: 'share', onClick: () => host.share(name, out.bytes, 'application/pdf') }) : null;
    const lines: string[] = [];
    if (what === 'extract') lines.push(t('This file has only the pages you selected: {pages}. Your other pages are still in the studio.', { pages: plural(out.pages, 'page') }));
    if (out.marks) lines.push(t('{parts} blacked out. What was under them was removed from the file, and the file was checked.', { parts: plural(out.marks, 'part') }));
    if (out.added) lines.push(t('{items} added to the pages.', { items: plural(out.added, 'item') }));
    if (out.whites) lines.push(t('A white box covers what is under it. The words underneath are still in the file. To remove them for good, use Redact.'));
    if (out.textsAsPictures) lines.push(t('Some text was added as a picture of the words, because the tool has letters of its own only for Latin writing. It looks the same but cannot be selected.'));
    if (out.cleaned) lines.push(t('Hidden details were removed: author, dates, program names and attached files.'));
    // When the file was made smaller, the new size is the large thing on the result, with how much smaller in green.
    let size: HTMLElement | null = null;
    if (options.smaller !== undefined) {
      const percent = Math.round((1 - out.sizeAfter / out.sizeBefore) * 100);
      if (out.sizeAfter < out.sizeBefore)
        size = h('p', { class: 'studiosize is-size st-resultsize' }, h('strong', { class: 'studiosize__number', text: formatBytes(out.sizeAfter) }), h('span', { class: 'studiosize__saved', text: t('{n}% smaller', { n: percent }) }));
      else lines.push(t('It could not be compressed further at this setting, so it was left as it was.'));
    }
    if (out.locked) lines.push(t('This copy is locked. Your original files are not changed.'));
    if (out.locked) lines.push(t('Locked with your password. A forgotten password cannot be recovered, so keep your original files.'));
    resultScreen(t('Your PDF is ready'), `${name} · ${plural(out.pages, 'page')} · ${formatBytes(out.bytes.length)}`, download, share, lines, size);
    host.primary({ label: t('Download'), enabled: true, run: save, element: download });
  }

  function resultScreen(title: string, meta: string, download: HTMLButtonElement, share: HTMLButtonElement | null, lines: string[], size: HTMLElement | null = null) {
    const back = button(t('Back to pages'), { kind: 'quiet', size: 'lg', icon: 'back', onClick: () => { render(); host.reveal(); } });
    done.replaceChildren(
      h(
        'div',
        { class: 'result', role: 'status' },
        h('span', { class: 'tile tile-lg' }, icon('check', 30)),
        h('p', { class: 'result__title', text: title }),
        h('p', { class: 'result__meta', text: meta }),
        size,
        h('p', { class: 'lockline' }, icon('lock', 14), t('Made on your device. Nothing was uploaded.')),
        h('div', { class: 'result__actions' }, download, share, back, button(t('Start again'), { kind: 'quiet', size: 'lg', onClick: startAgain })),
      ),
      lines.length ? h('ul', { class: 'studiodone' }, ...lines.map((text) => h('li', { text }))) : '',
    );
    showPart('done');
    host.busy(true);
    host.reveal();
    download.focus({ preventScroll: true });
  }

  // ---------- Compress, clean, lock: the size and the preview ----------
  function describeLevel() {
    const setting = pictureSetting(finish.level / 25);
    const label = finish.level === 0 ? t('Off') : !setting ? t('Lossless') : finish.level < 40 ? t('Low') : finish.level < 70 ? t('Medium') : finish.level < 90 ? t('High') : t('Maximum');
    levelChip.textContent = label;
    levelChip.classList.toggle('is-off', finish.level === 0);
    sliderText.textContent = finish.level === 0 ? t('Move the slider to make the file smaller.') : setting ? t('Text stays sharp. Pictures are stored smaller.') : t('Pictures are kept as they are. Nothing is lost.');
    slider.setAttribute('aria-valuetext', finish.level === 0 ? t('Off. The file is not compressed.') : setting ? t('{level} of 100. Pictures up to {side} dots across. Text stays sharp.', { level: finish.level, side: setting.side }) : t('{level} of 100. Pictures are kept as they are.', { level: finish.level }));
  }
  function paintSize() {
    const none = studioSize.saved === t('No smaller');
    const isSize = /^[\d.,]+ (B|KB|MB|GB)$/.test(studioSize.size);
    const working = studioSize.size === t('Working out the size…');
    sizeLine.classList.toggle('is-size', isSize);
    // While the size is worked out, a small turning ring; the words are there for screen readers only.
    if (working) sizeLine.replaceChildren(h('span', { class: 'st-spin', 'aria-hidden': 'true' }), h('span', { class: 'st-hide', text: studioSize.size }));
    else
      sizeLine.replaceChildren(
        isSize ? h('span', { class: 'studiosize__label', text: t('Estimated size:') }) : '',
        h(isSize ? 'strong' : 'span', { class: isSize ? 'studiosize__number' : 'studiosize__note', text: studioSize.size }),
        studioSize.saved ? h('span', { class: `studiosize__saved${none ? ' is-none' : ''}`, text: studioSize.saved }) : '',
      );
    if (slimKey === 'shrink') slimUpdate();
  }
  /** Works out, in the worker, how large the export would be. The pages are really built and compressed. */
  function measure(pause: number) {
    clearTimeout(studioSize.timer);
    const say = (size: string, saved = '') => {
      studioSize.size = size;
      studioSize.saved = saved;
      paintSize();
    };
    if (!smaller() || !pages.length || busy) {
      studioSize.turn++;
      studioSize.key = '';
      say('');
      return;
    }
    const key = JSON.stringify([pages.map((p) => [p.file, p.index, p.turn]), finish.level, finish.clean, pages.map((p) => edits.get(p.key)?.boxes.map((b) => [b.x, b.y, b.w, b.h, b.kind]) ?? 0)]);
    if (key === studioSize.key) return;
    const mine = ++studioSize.turn;
    say(t('Working out the size…'));
    studioSize.timer = setTimeout(async () => {
      try {
        const chosen = await withDrawnWords(picks());
        const out = await engine.call<{ sizeBefore: number; sizeAfter: number }>('studioSize', { picks: chosen, options: finishOptions(false) });
        if (mine !== studioSize.turn) return;
        studioSize.key = key;
        const percent = Math.round((1 - out.sizeAfter / out.sizeBefore) * 100);
        if (out.sizeAfter < out.sizeBefore * 0.98) say(formatBytes(out.sizeAfter), t('{n}% smaller', { n: percent }));
        else say(formatBytes(out.sizeBefore), t('No smaller'));
      } catch (error) {
        if (mine === studioSize.turn) say(t('The size could not be worked out: {detail}', { detail: messageOf(error) }));
      }
    }, pause) as unknown as number;
  }

  function refreshFinish() {
    finishHint.textContent = passwordProblem();
    const hadPassword = files.filter((f) => f.hadPassword);
    lockedNote.textContent = hadPassword.length && !finish.lock ? t('{name} had a password. The exported file has none, unless you lock it again here.', { name: hadPassword.map((f) => f.name).join(', ') }) : '';
    lockedNote.hidden = !lockedNote.textContent;
    if (!nameEdited && document.activeElement !== nameInput) nameInput.value = defaultName();
  }

  function closePreview() {
    preview.turn++;
    preview.open = false;
    for (const url of preview.urls.values()) URL.revokeObjectURL(url);
    preview.urls.clear();
    previewBox.hidden = true;
  }
  async function openPreview() {
    if (!pages.length || busy) return;
    closePreview();
    const mine = preview.turn;
    previewButton.disabled = true;
    previewMeta.textContent = t('Building the preview…');
    previewImg.removeAttribute('src');
    previewWhere.textContent = '';
    previewBox.hidden = false;
    try {
      const chosen = await withDrawnWords(picks());
      const out = await engine.call<{ pages: number; size: number }>('studioPreview', { picks: chosen, options: finishOptions(false) });
      if (mine !== preview.turn) return;
      preview.open = true;
      preview.pages = out.pages;
      previewMeta.textContent = `${plural(out.pages, 'page')} · ${formatBytes(out.size)}${finish.lock ? ` · ${t('The password is added when you save.')}` : ''}`;
      await showPreviewPage(0);
      previewBox.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      if (mine === preview.turn) previewMeta.textContent = t('The preview could not be made: {detail}', { detail: messageOf(error) });
    } finally {
      previewButton.disabled = false;
    }
  }
  async function showPreviewPage(index: number) {
    if (!preview.open || index < 0 || index >= preview.pages) return;
    const mine = preview.turn;
    preview.page = index;
    previewWhere.textContent = t('Page {n} of {count}', { n: index + 1, count: preview.pages });
    previewPrev.disabled = index <= 0;
    previewNext.disabled = index >= preview.pages - 1;
    let url = preview.urls.get(index);
    if (!url) {
      try {
        const thumb = await engine.call<Thumbnail>('thumbnail', { id: 'studio:preview', page: index, width: 1000, quality: 92 });
        if (mine !== preview.turn) return;
        url = URL.createObjectURL(new Blob([thumb.bytes as BlobPart], { type: 'image/jpeg' }));
        preview.urls.set(index, url);
      } catch {
        return;
      }
    }
    if (preview.page !== index) return;
    previewImg.src = url;
    previewImg.alt = t('Page {n} of the result', { n: index + 1 });
  }

  // ---------- Edit: one page at a time ----------
  function editPosition() {
    return Math.max(0, pages.findIndex((p) => p.key === editKey));
  }
  function currentView(): PageView | undefined {
    const p = pages.find((x) => x.key === editKey);
    return p && p.index >= 0 ? views.get(thumbKey(p)) : undefined;
  }

  function setKind(next: Kind, ask: boolean) {
    kind = next;
    kindButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(KINDS[i][0] === kind)));
    editHint.textContent = kind === 'picture' && !picture ? t('Choose the picture first. A photo of your signature works too.') : t(HINTS[kind][host.touch ? 0 : 1]);
    if (ask && kind === 'picture' && !picture) pictureInput.click();
    refreshEdit();
  }

  async function loadPicture(file: File | undefined, rejected?: File) {
    if (!file) {
      if (rejected) {
        problems = [t('"{name}" is not a picture this tool takes. Use a JPG, PNG or WebP.', { name: rejected.name })];
        paintNotes();
      }
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
      const canvasEl = document.createElement('canvas');
      canvasEl.width = Math.max(1, Math.round(bitmap.width * scale));
      canvasEl.height = Math.max(1, Math.round(bitmap.height * scale));
      canvasEl.getContext('2d')!.drawImage(bitmap, 0, 0, canvasEl.width, canvasEl.height);
      bitmap.close();
      const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
      const blob = await new Promise<Blob | null>((resolve) => canvasEl.toBlob(resolve, isJpeg ? 'image/jpeg' : 'image/png', 0.9));
      if (!blob) throw new Error('unreadable');
      if (picture) URL.revokeObjectURL(picture.url);
      picture = { bytes: new Uint8Array(await blob.arrayBuffer()), url: URL.createObjectURL(blob), ratio: canvasEl.height / canvasEl.width };
      setKind('picture', false);
      if (!wide() && phoneTool === 'sign' && currentView()) layer.add();
    } catch {
      problems = [t('"{name}" could not be opened as a picture.', { name: file.name })];
      paintNotes();
    }
  }

  function decorate(el: HTMLElement, box: Box, index: number) {
    const v = currentView();
    if (box.kind === 'white') el.classList.add('is-white');
    else if (box.kind === 'black') el.classList.add('is-black');
    else if (box.kind === 'picture') {
      el.classList.add('is-picture');
      el.style.backgroundImage = `url("${(box.data as PictureData).url}")`;
    } else if (box.kind === 'text' && v) {
      const data = box.data as TextData;
      // The frame is worked out from the words, as the saved box is, so it always fits them.
      dressTextBox(el, box, look(data), v, t('Your text'), index === layer.selected ? { element: words, stageWidth: stage.getBoundingClientRect().width } : undefined);
    }
  }

  const look = (data: TextData) => ({ text: data.text, size: data.size, colour: COLOURS.find((c) => c[0] === data.colour)?.[2] ?? '#000' });

  /** Fits the chosen text box to its words again, without drawing the boxes again, so the typing goes on. */
  function refit() {
    const box = chosenText();
    const v = currentView();
    const el = layer.element.children[layer.selected] as HTMLElement | undefined;
    if (box && v && el && words.parentElement === el) fitTextBox(el, box, look(box.data as TextData), v, t('Your text'), words, stage.getBoundingClientRect().width);
  }

  function chosenText(): Box | null {
    const box = layer.boxes[layer.selected];
    return box && box.kind === 'text' ? box : null;
  }
  function changeText(change: Partial<TextData>) {
    const box = chosenText();
    if (!box) return;
    box.data = { ...(box.data as TextData), ...change };
    lastText = { ...(box.data as TextData) };
    if ('size' in change || 'colour' in change) layer.redraw();
    else refit();
    keepEdits();
  }
  function addInMiddle() {
    if (kind === 'picture' && !picture) {
      pictureInput.click();
      return;
    }
    layer.add();
  }

  /** Gives new boxes their kind, and remembers the boxes of the page being edited. */
  function keepEdits() {
    signNote = '';
    const v = currentView();
    if (v && editKey) {
      let fresh = false;
      for (const box of layer.boxes) {
        if (box.kind) continue;
        fresh = true;
        if (kind === 'text') Object.assign(box, { kind: 'text', data: { ...lastText, text: '' } });
        else if (kind === 'picture' && picture) Object.assign(box, { kind: 'picture', data: picture, h: box.w * picture.ratio });
        else Object.assign(box, { kind });
      }
      if (fresh) layer.redraw();
      // A new text, or a text just tapped, is typed in at once. This runs inside the tap, so a phone opens its keyboard.
      const tapped = placed && layer.selected !== chosenBefore;
      placed = false;
      chosenBefore = layer.selected;
      if ((fresh || tapped) && chosenText() && words.isConnected) {
        textPanel.hidden = false;
        words.focus({ preventScroll: true });
      }
      if (layer.boxes.length) edits.set(editKey, { width: v.width, height: v.height, points: v.points, boxes: layer.boxes.map((b) => ({ ...b })) });
      else edits.delete(editKey);
      closePreview();
      measure(600);
    }
    refreshEdit();
  }

  function refreshEdit() {
    // Once something is on the page the person knows how; the line goes, so the page moves up.
    editHint.hidden = layer.boxes.length > 0 && !(kind === 'picture' && !picture);
    let count = 0;
    let onPages = 0;
    for (const p of pages) {
      const e = edits.get(p.key);
      if (!e?.boxes.length) continue;
      count += e.boxes.length;
      onPages++;
    }
    editStatus.textContent = count ? t('{items} added on {pages}.', { items: plural(count, 'item'), pages: plural(onPages, 'page') }) : t('Nothing is added yet.');
    removeItem.disabled = layer.selected < 0;
    clearItems.disabled = layer.boxes.length === 0;
    const box = chosenText();
    textPanel.hidden = !box;
    if (box) {
      const data = box.data as TextData;
      if (document.activeElement !== words) words.value = data.text;
      sizeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(SIZES[i][0] === data.size)));
      colourButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(COLOURS[i][0] === data.colour)));
    }
    if (!wide() && (phoneTool === 'edit' || phoneTool === 'sign')) renderPhone();
  }

  async function showEditPage(position: number) {
    if (!pages.length) return;
    const p = pages[Math.max(0, Math.min(pages.length - 1, position))];
    editKey = p.key;
    pageZoom.reset();
    const mine = ++editTurn;
    const where = pages.indexOf(p);
    editWhere.textContent = t('Page {n} of {count}', { n: where + 1, count: pages.length });
    editTitle.textContent = files.length > 1 && p.index >= 0 ? (fileOf(p.file)?.name ?? '') : '';
    editPrev.disabled = where <= 0;
    editNext.disabled = where >= pages.length - 1;
    const blank = p.index < 0;
    editBlank.hidden = !blank;
    stage.hidden = blank;
    editTools.classList.toggle('is-off', blank);
    if (blank) {
      layer.reset(1, 1);
      refreshEdit();
      return;
    }
    let v = views.get(thumbKey(p));
    if (!v) {
      try {
        const [thumb, points] = await Promise.all([engine.call<Thumbnail>('thumbnail', { id: p.file, page: p.index, width: PAGE_WIDTH }), engine.call<{ width: number; height: number }>('pageSize', { id: p.file, page: p.index })]);
        if (mine !== editTurn) return;
        v = { url: URL.createObjectURL(new Blob([thumb.bytes as BlobPart], { type: 'image/jpeg' })), width: thumb.width, height: thumb.height, points };
        views.set(thumbKey(p), v);
      } catch (error) {
        if (mine === editTurn) {
          problems = [messageOf(error)];
          paintNotes();
        }
        return;
      }
    }
    if (mine !== editTurn) return;
    pageImg.src = v.url;
    pageImg.width = v.width;
    pageImg.height = v.height;
    pageImg.alt = t('Page {n} of the PDF', { n: where + 1 });
    stage.style.setProperty('--ratio', (v.width / v.height).toFixed(4));
    const own = edits.get(p.key);
    const boxes = own ? own.boxes.map((b) => ({ ...b, x: (b.x * v!.width) / own.width, y: (b.y * v!.height) / own.height, w: (b.w * v!.width) / own.width, h: (b.h * v!.height) / own.height })) : [];
    layer.reset(v.width, v.height, boxes);
    refreshEdit();
  }

  // ---------- choosing a tool, a tab ----------
  function pickTool(next: Tool) {
    tool = next;
    placing = false;
    if (next === 'compress') open.compress = true;
    if (next === 'protect') open.protect = true;
    if (!isEditTool(next)) panelTab = 'pages';
    render();
    if (isEditTool(next)) {
      setKind(next === 'sign' ? 'picture' : next === 'redact' ? 'black' : kind === 'picture' || kind === 'black' ? 'text' : kind, next === 'sign');
      showEditPage(editKeyOrAnchor());
    } else if (next === 'compress') focusSetting(compressCard);
    else if (next === 'protect') focusSetting(protectCard);
    else if (next === 'clean') focusSetting(cleanRow);
  }
  function editKeyOrAnchor(): number {
    if (!pages.some((p) => p.key === editKey)) editKey = pages[Math.min(anchor, pages.length - 1)]?.key ?? 0;
    return editPosition();
  }

  // ---------- the phone's bars (phonebars.ts, docs/DESIGN.md) ----------
  /** On a phone: opens a tool with its bar and slim line. A second tap on the open tool hides them; a third shows them. */
  function openPhone(next: PhoneTool, fresh = false) {
    if (next === phoneTool && barsOpen && !sheet && !fresh) {
      barsOpen = false;
      renderPhone();
      return;
    }
    const before = phoneTool;
    phoneTool = next;
    barsOpen = true;
    sheet = '';
    placing = false;
    if (sorting) selected.clear();
    sorting = false;
    signMaking = '';
    signNote = '';
    if (next === 'sign') setKind('picture', false);
    render();
    const onPage = (x: PhoneTool) => x === 'edit' || x === 'sign';
    if (onPage(next) && (!onPage(before) || fresh)) showEditPage(editKeyOrAnchor());
  }

  /** Back, on a phone: closes the editor. When something was changed, it asks first, in the second bar. */
  function leave() {
    const changed = undoList.length > 0 || edits.size > 0 || smaller() || finish.clean || finish.lock || files.length > 1;
    if (!changed) return startAgain();
    sheet = 'leave';
    barsOpen = true;
    renderPhone();
  }

  let slimKey = '';
  let slimUpdate: () => void = () => {};
  /** The slim line: made once for each key, brought up to date every time. */
  function slimLine(key: string, build: () => (HTMLElement | string)[], update: () => void = () => {}) {
    if (slimKey !== key) {
      slimKey = key;
      slim.replaceChildren(...build());
    }
    slimUpdate = update;
    update();
  }
  /** A few words in the slim line, and a button after them if there is one. */
  function slimWords(key: string, text: string, after?: () => HTMLElement) {
    slimLine(`${key}:${text}`, () => [h('p', { class: 'studio__slimtext', role: 'status', text }), ...(after ? [after()] : [])]);
  }
  /** A password typed on the phone: one field, which can be shown. Typing one locks the file; an empty field does not. */
  function setPhonePassword(value: string) {
    finish.password = finish.again = value;
    finish.lock = value.length > 0;
    pwFirst.value = pwSecond.value = value;
    lockBox.checked = finish.lock;
    pwFields.hidden = !finish.lock;
    refreshFinish();
    slimUpdate();
  }

  /** The second bar and the slim line for the open tool, on a phone. Called after every change. */
  function renderPhone() {
    const show = !wide() && !workspace.hidden;
    for (const [value, b] of phoneToolButtons) b.setAttribute('aria-pressed', String(value === phoneTool && barsOpen && !sheet));
    phoneUndo.disabled = !undoList.length;
    phoneRedo.disabled = !redoList.length;
    workspace.classList.toggle('is-sorting', sorting);
    if (!show || !barsOpen) {
      opts.element.hidden = true;
      opts.clear();
      slim.hidden = true;
      slimKey = '';
      return;
    }
    let entries: Entry[] = [];
    let name = t(PHONE_TOOLS.find((x) => x[0] === phoneTool)?.[1] ?? 'Export');
    let line = true;
    if (sheet === 'leave') {
      name = t('Close the editor?');
      entries = [
        { id: 'close', label: t('Close'), icon: 'x', run: () => startAgain() },
        { id: 'keep', label: t('Keep editing'), icon: 'check-small', run: () => (sheet = '') },
      ];
      slimWords('leave', t('Changes you have not exported are lost. Your original files are not changed.'));
    } else if (phoneTool === 'pages') {
      const n = selected.size;
      if (placing) {
        slimWords('placing', t('Moving {pages}. Press the arrow where they should go.', { pages: plural(n, 'page') }), () => button(t('Cancel'), { kind: 'secondary', size: 'sm', onClick: () => stopPlacing() }));
      } else if (sorting) {
        entries = [{ id: 'sort-done', label: t('Done'), icon: 'check-small', run: () => { sorting = false; selected.clear(); render(); } }];
        slimWords('sorting', t('Tap a page, then the arrow where it goes.'));
      } else if (n) {
        entries = [
          { id: 'turn', label: t('Turn'), aria: t('Turn right'), icon: 'rotate-right', run: () => turnSelected(90) },
          { id: 'copy', label: t('Copy'), icon: 'copy', run: duplicateSelected },
          { id: 'delete', label: t('Delete'), icon: 'trash', run: deleteSelected },
          { id: 'move', label: t('Move'), icon: 'move', run: startPlacing },
          { id: 'extract', label: t('Extract'), icon: 'extract', run: () => void extractSelected() },
          { id: 'split', label: t('Split'), aria: t('Split PDF'), icon: 'scissors', run: () => void splitPages() },
        ];
        slimLine(
          'picked',
          () => [h('p', { class: 'studio__slimtext st-picked', role: 'status' }), iconButton('x', t('Clear the selection'), () => toggleAll(false), 20)],
          () => (slim.querySelector('.st-picked')!.textContent = t('{pages} picked', { pages: plural(selected.size, 'page') })),
        );
      } else {
        entries = [
          { id: 'add', label: t('Add'), aria: t('Add files'), icon: 'add-file', run: () => more.click() },
          { id: 'blank', label: t('Blank'), aria: t('Blank page'), icon: 'blank', run: addBlank },
          { id: 'select', label: t('Select'), aria: t('Select all pages'), icon: 'select-all', run: () => toggleAll(true) },
          { id: 'sort', label: t('Sort'), icon: 'sort', run: () => { sorting = true; renderPhone(); } },
        ];
        line = false;
      }
    } else if (phoneTool === 'edit') {
      const p = pages.find((x) => x.key === editKey);
      const blank = !!p && p.index < 0;
      entries = [
        ...PHONE_KINDS.map(([value, label, glyph]): Entry => ({ id: `kind-${value}`, label: t(label), aria: value === 'picture' ? t('Picture or signature') : undefined, icon: glyph, pressed: kind === value, disabled: blank, run: () => setKind(value, true) })),
        // Add waits for the page: added before the page is shown, it would be lost when the page arrives.
        { id: 'middle', label: t('Add'), aria: t('Add in the middle'), icon: 'plus', disabled: blank || !currentView(), run: addInMiddle },
        ...(layer.selected >= 0 ? [{ id: 'remove', label: t('Remove'), aria: t('Remove the chosen item'), icon: 'trash' as const, run: () => layer.removeSelected() }] : []),
        ...(layer.boxes.length ? [{ id: 'clear', label: t('Clear'), aria: t('Remove all on this page'), icon: 'clear' as const, run: () => layer.clear() }] : []),
      ];
      // The size and the colour of the chosen text, while a text is chosen.
      if (blank) slimWords('blank', t('A blank page has nothing to edit. Choose another page.'));
      else if (chosenText()) slimLine('text', () => [textPanel]);
      else line = false;
    } else if (phoneTool === 'sign') {
      const p = pages.find((x) => x.key === editKey);
      const blank = !!p && p.index < 0;
      const inks = INKS.map(([value, label]): Entry => ({ id: `ink-${value}`, label: t(label), icon: 'colour', pressed: signInk === value, run: () => { signInk = value; signPad.paint(); paintTyped(signPreview, signTyped.value, signHand, signInk); } }));
      const back: Entry = { id: 'sign-back', label: t('Back'), icon: 'back', run: () => (signMaking = '') };
      const use: Entry = { id: 'sign-use', label: t('Use'), aria: t('Use this signature'), icon: 'check-small', disabled: signMaking === 'draw' ? !signPad.strokes.length : !signTyped.value.trim(), run: () => void useSignature() };
      if (signMaking === 'draw') {
        entries = [back, ...inks, { id: 'sign-clear', label: t('Clear'), aria: t('Clear the drawing'), icon: 'clear', disabled: !signPad.strokes.length, run: () => signPad.clear() }, use];
        line = false;
      } else if (signMaking === 'type') {
        entries = [back, ...HANDS.map(([value, label]): Entry => ({ id: `hand-${value}`, label: t(label), icon: 'text', pressed: signHand === value, run: () => { signHand = value; paintTyped(signPreview, signTyped.value, signHand, signInk); } })), ...inks, use];
        slimLine('signname', () => [h('label', { class: 'studio__slimlabel', for: 'studio-m-signname', text: t('Your name') }), signTyped]);
      } else {
        const signed = layer.boxes.some((b) => b.kind === 'picture');
        entries = [
          { id: 'sign-draw', label: t('Draw'), icon: 'signature', disabled: blank, run: () => startSigning('draw') },
          { id: 'sign-type', label: t('Type'), icon: 'text', disabled: blank, run: () => startSigning('type') },
          { id: 'sign-photo', label: t('Photo'), aria: t('A photo of your signature'), icon: 'image', disabled: blank, run: () => pictureInput.click() },
          { id: 'sign-every', label: t('Every page'), aria: t('Put on every page'), icon: 'copy', disabled: !signed || pages.length < 2, run: () => void signEveryPage() },
          ...(layer.selected >= 0 ? [{ id: 'remove', label: t('Remove'), aria: t('Remove the chosen item'), icon: 'trash' as const, run: () => layer.removeSelected() }] : []),
        ];
        if (blank) slimWords('blank', t('A blank page has nothing to edit. Choose another page.'));
        else if (signNote) slimWords('signnote', signNote);
        else if (picture && !signed) {
          slimLine('signready', () => [signSample, h('p', { class: 'studio__slimtext', role: 'status', text: t('Tap the page where it goes.') })], () => (signSample.src = picture?.url ?? ''));
        } else line = false;
      }
    } else if (phoneTool === 'shrink') {
      slimLine(
        'shrink',
        () => {
          const input = h('input', { class: 'studio__slider', id: 'studio-m-level', type: 'range', min: '0', max: '100', step: '1', value: String(finish.level) });
          input.addEventListener('input', () => {
            slider.value = input.value;
            slider.dispatchEvent(new Event('input'));
          });
          input.addEventListener('change', () => slider.dispatchEvent(new Event('change')));
          return [h('label', { class: 'studio__slimlabel', for: 'studio-m-level', text: t('Compress') }), input, h('span', { class: 'studio__slimvalue st-pvalue', role: 'status' })];
        },
        () => {
          const input = slim.querySelector<HTMLInputElement>('#studio-m-level')!;
          if (document.activeElement !== input) input.value = String(finish.level);
          input.setAttribute('aria-valuetext', slider.getAttribute('aria-valuetext') ?? '');
          const isSize = /^[\d.,]+ (B|KB|MB|GB)$/.test(studioSize.size);
          slim.querySelector('.st-pvalue')!.textContent = finish.level === 0 ? t('Off') : isSize ? studioSize.size : '…';
        },
      );
    } else if (phoneTool === 'lock') {
      slimLine(
        'lock',
        () => {
          if (!lockShown) {
            lockShown = true;
            reveal.checked = true;
            reveal.dispatchEvent(new Event('change'));
          }
          const input = h('input', { class: 'pwrow__input studio__slimpw', id: 'studio-m-pw', type: 'text', autocomplete: 'new-password', spellcheck: 'false', autocapitalize: 'off', placeholder: t('Password'), 'aria-describedby': 'studio-m-pwproblem' });
          input.addEventListener('input', () => setPhonePassword(input.value));
          input.addEventListener('keydown', (e) => e.stopPropagation());
          const eye = iconButton('eye', t('Show the password'), () => {
            reveal.checked = !finish.show;
            reveal.dispatchEvent(new Event('change'));
            slimUpdate();
          }, 20);
          eye.classList.add('st-peye');
          return [h('label', { class: 'studio__slimlabel', for: 'studio-m-pw', text: t('Password') }), input, eye, h('p', { class: 'st-pwproblem', id: 'studio-m-pwproblem', role: 'status' })];
        },
        () => {
          const input = slim.querySelector<HTMLInputElement>('#studio-m-pw')!;
          if (document.activeElement !== input) input.value = finish.password;
          input.type = finish.show ? 'text' : 'password';
          slim.querySelector('.st-peye')!.setAttribute('aria-pressed', String(finish.show));
          slim.querySelector('.st-pwproblem')!.textContent = passwordProblem();
        },
      );
    } else if (phoneTool === 'clean') {
      slimLine(
        'clean',
        () => {
          const box = h('input', { type: 'checkbox', id: 'studio-m-clean', class: 'st-switch', role: 'switch' });
          box.addEventListener('change', () => {
            cleanBox.checked = box.checked;
            cleanBox.dispatchEvent(new Event('change'));
          });
          return [h('label', { class: 'studio__slimtext', for: 'studio-m-clean', text: t('Author, dates, program names and attached files.') }), box];
        },
        () => ((slim.querySelector('#studio-m-clean') as HTMLInputElement).checked = finish.clean),
      );
    } else if (phoneTool === 'export') {
      name = t('Export');
      entries = [
        { id: 'export', label: t('Export PDF'), icon: 'export', run: () => void exportAll() },
        { id: 'preview', label: t('Preview'), icon: 'eye', run: () => void openPreview() },
      ];
      slimLine(
        'export',
        () => {
          const input = h('input', { class: 'studio__slimname', id: 'studio-m-name', autocomplete: 'off', spellcheck: 'false', enterKeyHint: 'done' });
          input.addEventListener('input', () => {
            outName = nameInput.value = input.value;
            nameEdited = true;
          });
          input.addEventListener('keydown', (e) => e.stopPropagation());
          return [h('label', { class: 'studio__slimlabel', for: 'studio-m-name', text: t('File name') }), input];
        },
        () => {
          const input = slim.querySelector<HTMLInputElement>('#studio-m-name')!;
          if (document.activeElement !== input) input.value = nameEdited ? outName : defaultName();
        },
      );
    }
    // While a signature is made, the pad or the typed name is over the page.
    signMaker.hidden = !(phoneTool === 'sign' && signMaking);
    signPad.element.hidden = signMaking !== 'draw';
    signPreviewBox.hidden = signMaking !== 'type';
    editPart.classList.toggle('is-making', phoneTool === 'sign' && !!signMaking);
    opts.element.hidden = !entries.length;
    if (entries.length) opts.set(entries, name);
    else opts.clear();
    slim.hidden = !line;
    if (!line) slimKey = '';
  }

  /** Sign on a phone: shows the pad or the typed name over the page. */
  function startSigning(how: 'draw' | 'type') {
    signMaking = how;
    signNote = '';
    renderPhone();
    if (how === 'draw') signPad.paint();
    else {
      paintTyped(signPreview, signTyped.value, signHand, signInk);
      signTyped.focus();
    }
  }
  /** The drawn or typed signature becomes the picture a tap places, and one is put in the middle of the page at once. */
  async function useSignature() {
    try {
      const made = signMaking === 'draw' ? await signatureFromStrokes(signPad.strokes, signInk) : await signatureFromTyped(signTyped.value, signHand, signInk);
      if (!made) return;
      // The pictures already on the pages keep their own address: it is not taken back.
      picture = made;
      signMaking = '';
      setKind('picture', false);
      if (currentView()) layer.add();
      renderPhone();
    } catch {
      problems = [t('The signature could not be made into a picture. Try again.')];
      paintNotes();
    }
  }
  /** Puts the signatures of this page on every other page too, in the same place and at the same width. */
  async function signEveryPage() {
    const v = currentView();
    const mine = layer.boxes.filter((b) => b.kind === 'picture');
    if (!v || !mine.length) return;
    let count = 1;
    for (const other of pages) {
      if (other.key === editKey || other.index < 0) continue;
      let size = views.get(thumbKey(other));
      let target: { width: number; height: number; points: PageEdits['points'] };
      if (size) target = { width: size.width, height: size.height, points: size.points };
      else {
        // A page not looked at yet is measured, so the signature keeps its shape on it.
        const points = await engine.call<{ width: number; height: number }>('pageSize', { id: other.file, page: other.index });
        target = { width: PAGE_WIDTH, height: Math.round((PAGE_WIDTH * points.height) / points.width), points };
      }
      const own = edits.get(other.key) ?? { ...target, boxes: [] };
      for (const b of mine) {
        const w = (b.w / v.width) * own.width;
        const hh = w * (b.h / b.w);
        own.boxes.push({ ...b, x: (b.x / v.width) * own.width, y: Math.min((b.y / v.height) * own.height, own.height - hh), w, h: hh });
      }
      edits.set(other.key, own);
      count++;
    }
    signNote = t('Your signature is on {pages}.', { pages: plural(count, 'page') });
    closePreview();
    measure(600);
    paintPages();
    refreshEdit();
  }

  /** On a phone the editor is as tall as the frame's window, so the page never scrolls under it. */
  function fitPhone() {
    if (wide() || workspace.hidden) {
      workspace.style.removeProperty('height');
      return;
    }
    const app = root.getBoundingClientRect().height;
    const own = workspace.getBoundingClientRect().height;
    // The frame reports its content 4 px taller than it is (frame.ts): the editor leaves those 4 px.
    workspace.style.height = `${Math.max(420, Math.floor(own + innerHeight - app - 4))}px`;
  }

  // ---------- drawing the screen ----------
  function showPart(part: 'empty' | 'work' | 'working' | 'done') {
    zone.hidden = part !== 'empty';
    workspace.hidden = part !== 'work';
    working.hidden = part !== 'working';
    done.hidden = part !== 'done';
    host.busy(part !== 'empty');
  }

  function paintNotes() {
    const out: HTMLElement[] = problems.map((text) => notice('warn', text));
    for (const f of files.filter((x) => x.repaired)) out.push(notice('warn', t('"{name}" is damaged. UseThisKit repaired what it could. Check the pages before you rely on the result.', { name: f.name })));
    notes.replaceChildren(...out, ...passwordRows());
  }

  function passwordRows(): HTMLElement[] {
    return locked.map((entry) => {
      const input = h('input', { class: 'pwrow__input', type: 'password', autocomplete: 'off', placeholder: t('Password'), 'aria-label': t('Password for {name}', { name: entry.file.name }) });
      const unlock = async () => {
        if (!input.value || busy) return input.focus();
        locked = locked.filter((x) => x !== entry);
        busy = true;
        const before = snapshot();
        const n = await openOne(entry.file, input.value, pages.length);
        busy = false;
        if (n && before.length) remember(before);
        render();
        notes.querySelector<HTMLInputElement>('.pwrow__input')?.focus();
      };
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') unlock();
      });
      return h(
        'div',
        { class: 'pwrow' },
        h('span', { class: 'tile tile-sm' }, icon('lock-key', 20)),
        h('p', { class: 'pwrow__text' }, h('strong', { text: entry.file.name }), ' ', entry.wrong ? t('That password did not work. Try again.') : t('is locked with a password. It is checked on this device only.')),
        input,
        button(t('Unlock'), { kind: 'primary', size: 'sm', onClick: unlock }),
        button(t('Skip'), { kind: 'quiet', size: 'sm', onClick: () => { locked = locked.filter((x) => x !== entry); render(); } }),
      );
    });
  }

  function paintTop() {
    const size = files.reduce((s, f) => s + f.size, 0);
    titleName.textContent = files.length === 1 ? files[0].name : t('{name} and {files}', { name: files[0].name, files: plural(files.length - 1, 'other file') });
    titleMeta.textContent = `${plural(pages.length, 'page')} · ${formatBytes(size)}`;
    undoButton.disabled = !undoList.length;
    redoButton.disabled = !redoList.length;
    zoomOut.disabled = zoom === 0;
    zoomIn.disabled = zoom === ZOOMS.length - 1;
    zoomLabel.textContent = ZOOMS[zoom][1];
    grid.dataset.zoom = ZOOMS[zoom][0];
  }

  function render() {
    if (busy) return;
    paintNotes();
    if (!files.length || !pages.length) {
      showPart('empty');
      host.primary(null);
      return;
    }
    showPart('work');
    const isWide = wide();
    const isEditing = editing();
    // On a computer the shared parts live in the right panel. On a phone the bars do their work (renderPhone), and only
    // the preview and how the chosen text looks are shown, in the middle and in the slim line.
    // The whole-file settings always live in the panel: on a phone it is hidden, and the slim lines set them.
    if (settings.parentElement !== sidePages) sidePages.append(settings);
    if (isWide) {
      if (documentPart.parentElement !== side) side.insertBefore(documentPart, editTools);
      if (previewBox.parentElement !== documentPart) documentPart.insertBefore(previewBox, startAgainButton);
      if (textPanel.parentElement !== editTools) editTools.insertBefore(textPanel, editStatus);
    } else if (previewBox.parentElement !== centre) centre.append(previewBox);
    workspace.dataset.view = isWide ? (isEditing ? 'edit' : 'pages') : phoneTool;
    for (const [value, b] of toolButtons) {
      const on = value === tool;
      b.classList.toggle('is-on', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    pagesPart.hidden = isEditing;
    editPart.hidden = !isEditing;
    side.hidden = !isWide;
    panelTabs.hidden = !isWide || isEditing;
    sidePages.hidden = !isWide || isEditing || panelTab !== 'pages';
    documentPart.hidden = isWide ? isEditing || panelTab !== 'document' : false;
    editTools.hidden = !isEditing;
    const pagesTab = panelTabs.querySelector<HTMLElement>('[data-tab="pages"]')!;
    pagesTab.textContent = selected.size ? t('Pages ({n})', { n: selected.size }) : t('Pages');
    for (const b of panelTabs.querySelectorAll<HTMLElement>('.st-paneltab')) b.setAttribute('aria-pressed', String(b.dataset.tab === panelTab));
    paintTop();
    paintPages();
    paintCards();
    describeLevel();
    refreshFinish();
    refreshEdit();
    fileList.replaceChildren(...files.map((f, i) => h('li', {}, h('span', { class: 'st-files__letter', text: letter(i) }), h('span', { class: 'st-files__name', text: f.name }), h('small', { text: `${plural(f.pages, 'page')} · ${formatBytes(f.size)}` }))));
    measure(300);
    closePreview();
    host.primary({ label: t('Export PDF'), enabled: true, run: () => exportAll(), element: isWide ? topExport : phoneExport });
    view.classList.toggle('is-phone', !isWide);
    renderPhone();
    fitPhone();
  }

  function paintPages() {
    seen.disconnect();
    const n = selected.size;
    countPill.textContent = n ? t('{pages} selected', { pages: plural(n, 'page') }) : plural(pages.length, 'page');
    countPill.classList.toggle('is-on', n > 0);
    selectAllBox.checked = n > 0 && n === pages.length;
    selectAllBox.indeterminate = n > 0 && n < pages.length;
    for (const b of [...toolbarActions, ...side.querySelectorAll<HTMLButtonElement>('[data-needs="selection"]')]) b.disabled = n === 0;
    placingBanner.hidden = !placing;
    placingBanner.querySelector('.st-placing__text')!.textContent = t('Moving {pages}. Press the arrow where they should go.', { pages: plural(n, 'page') });
    pageHint.textContent = n || placing ? '' : host.touch ? t('Tap pages to select them. Then rotate, move, copy or delete them.') : t('Click pages to select them, or drag them into a new order. Shift-click selects a run of pages. Double-click a page to edit it.');
    pageHint.hidden = !pageHint.textContent;
    grid.classList.toggle('has-slots', placing);
    grid.classList.toggle('is-placing', placing);

    const fileIndex = new Map(files.map((f, i) => [f.id, i]));
    const several = files.length > 1;
    const cards: HTMLElement[] = [];
    pages.forEach((p, position) => {
      const source = p.index < 0 ? t('blank page') : several ? t('page {n} of file {letter}', { n: p.index + 1, letter: letter(fileIndex.get(p.file) ?? 0) }) : '';
      const edited = !!edits.get(p.key)?.boxes.length;
      const name = t('Page {n}', { n: position + 1 }) + (source ? `, ${source}` : '') + (p.turn ? `, ${t('turned {n} degrees', { n: p.turn })}` : '') + (edited ? `, ${t('edited')}` : '');
      const img = h('img', { class: 'pagecard__img', alt: '', hidden: true, dataset: { turn: String(p.turn), thumb: thumbKey(p) } });
      img.draggable = false;
      const cached = thumbs.get(thumbKey(p));
      if (cached) {
        img.src = cached;
        img.hidden = false;
      }
      const face = h('span', { class: 'pagecard__face' }, p.index < 0 ? h('span', { class: 'pagecard__blank', text: t('Blank') }) : img);
      const on = selected.has(p.key);
      const tick = h('span', { class: 'st-tick', 'aria-hidden': 'true' }, on ? icon('check-small', 14) : '');
      const marks = h('span', { class: 'st-marks', 'aria-hidden': 'true' }, p.turn ? icon('rotate-right', 12) : '', edited ? icon('edit', 12) : '');
      const main = h('button', { class: 'pagecard__main', type: 'button', 'aria-pressed': String(on), 'aria-label': name }, face, tick, marks);
      const label = h('span', { class: 'pagecard__label', 'aria-hidden': 'true' }, h('span', { text: String(position + 1) }), several && p.index >= 0 ? h('small', { text: `${letter(fileIndex.get(p.file) ?? 0)}${p.index + 1}` }) : '');
      const card = h('li', { class: `pagecard st-card${on ? ' is-marked' : ''}`, dataset: { key: String(p.key) } }, main, label);
      main.addEventListener('click', (e) => pressCard(p, position, e as MouseEvent));
      main.addEventListener('dblclick', () => {
        anchor = position;
        editKey = p.key;
        if (wide()) pickTool('edit');
        else openPhone('edit', true);
      });
      if (placing && !on) {
        const text = t('Move them here, before page {n}', { n: position + 1 });
        card.prepend(h('button', { class: 'pagecard__slot', type: 'button', 'aria-label': text, title: text, dataset: { slot: String(position) }, onclick: () => moveSelectedTo(position) }, icon('place', 14)));
      }
      if (!host.touch) dragHandlers(card, p);
      cards.push(card);
      if (p.index >= 0 && !cached) seen.observe(card);
    });
    if (placing) cards.push(h('li', { class: 'pagecard pagecard-end' }, h('button', { class: 'pagecard__endslot', type: 'button', onclick: () => moveSelectedTo(pages.length) }, icon('place', 18), h('span', { text: t('Move to the end') }))));
    grid.replaceChildren(...cards);
  }

  function pressCard(p: PageItem, position: number, e: MouseEvent) {
    if (placing) return;
    if (sorting && !wide()) {
      selected.clear();
      selected.add(p.key);
      anchor = position;
      startPlacing();
      return;
    }
    if (e.shiftKey && anchor >= 0 && anchor < pages.length && anchor !== position) {
      const value = !selected.has(p.key);
      for (let i = Math.min(anchor, position); i <= Math.max(anchor, position); i++) {
        if (value) selected.add(pages[i].key);
        else selected.delete(pages[i].key);
      }
    } else if (selected.has(p.key)) selected.delete(p.key);
    else selected.add(p.key);
    anchor = position;
    editKey = p.key;
    render();
    focusCard(p.key);
  }

  // Drag to reorder with a mouse. A selected page takes the other selected pages with it.
  function dragHandlers(card: HTMLElement, p: PageItem) {
    card.draggable = true;
    card.addEventListener('dragstart', (e) => {
      dragKey = p.key;
      if (!selected.has(p.key)) {
        selected.clear();
        selected.add(p.key);
      }
      card.classList.add('is-dragging');
      e.dataTransfer?.setData('text/plain', t('Page {n}', { n: pages.indexOf(p) + 1 }));
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => {
      dragKey = 0;
      card.classList.remove('is-dragging');
    });
    card.addEventListener('dragover', (e) => {
      if (!dragKey || selected.has(p.key)) return;
      e.preventDefault();
      e.stopPropagation();
      card.classList.add('is-target');
    });
    card.addEventListener('dragleave', () => card.classList.remove('is-target'));
    card.addEventListener('drop', (e) => {
      card.classList.remove('is-target');
      if (!dragKey || selected.has(p.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const from = pages.findIndex((x) => x.key === dragKey);
      const to = pages.indexOf(p);
      dragKey = 0;
      // Dropped on a later page, they go after it. Dropped on an earlier page, before it.
      moveSelectedTo(from < to ? to + 1 : to);
    });
  }

  // ---------- the keyboard ----------
  view.addEventListener('keydown', (e) => {
    if (busy || workspace.hidden) return;
    const target = e.target as HTMLElement;
    if (target.closest('input:not([type=checkbox]), textarea, select')) return;
    const cmd = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (cmd && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (cmd && key === 'y') {
      e.preventDefault();
      redo();
    } else if (editing()) {
      return;
    } else if (cmd && key === 'a') {
      e.preventDefault();
      toggleAll(true);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size && target.closest('.st-grid, .st-toolbar, .studio__opts')) {
      e.preventDefault();
      deleteSelected();
    } else if (e.key === 'Escape') {
      if (placing) stopPlacing();
      else if (selected.size) toggleAll(false);
    } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && selected.size) {
      e.preventDefault();
      nudgeSelected(e.key === 'ArrowLeft' ? -1 : 1);
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && target.classList.contains('pagecard__main')) {
      const list = [...grid.querySelectorAll<HTMLElement>('.pagecard__main')];
      list[list.indexOf(target) + (e.key === 'ArrowLeft' ? -1 : 1)]?.focus();
      e.preventDefault();
    }
  });

  addEventListener('resize', () => fitPhone());
  wideQuery.addEventListener('change', () => {
    render();
    if (editing()) showEditPage(editKeyOrAnchor());
  });
  host.onFiles((list) => {
    const fits = (f: File) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
    addFiles(list.filter(fits), list.filter((f) => !fits(f)), files.length > 0);
  });
  paintSize();
  describeLevel();
  setKind('text', false);
  render();
}
