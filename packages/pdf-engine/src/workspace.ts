// SPDX-License-Identifier: AGPL-3.0-or-later
// The screen shared by UseThisKit's PDF tools. Each tool picks a mode and its own
// wording. All PDF work is done by the worker (api.ts). Nothing here reads a
// PDF. It only shows pages and collects choices.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import type { FrameIcon } from '@usethiskit/tool-sdk/icons';
import { JPG, PDF, PNG, WEBP, type FileKind } from '@usethiskit/tool-sdk/manifest';
import { acceptDrops, button, cleanFileName, dropZone, fileInput, formatBytes, h, icon, iconButton, messageOf, notice, plural, progressBar, replaceExtension } from '@usethiskit/tool-sdk/ui';
import { formatNumber, msg, t } from '@usethiskit/tool-sdk/i18n';
import { createMenu, createOptionBar, type Entry } from '@usethiskit/tool-sdk/phonebars';
import type { NamedBytes } from './api.ts';
import type { FinishOptions, FinishReport, PagePick, PdfInfo, Thumbnail, Turn } from './index.ts';
import { pictureSetting } from './compress-steps.ts';
import { chunk, describeRanges, padded, parseRanges } from './pages.ts';
import { applyLook, type ScanLook } from './scanlook.ts';

export type PdfMode = 'merge' | 'organize' | 'insert' | 'delete' | 'extract' | 'rotate' | 'to-images' | 'from-images';

export interface PdfToolConfig {
  mode: PdfMode;
  /** The tool's name, read out by screen readers. */
  name: string;
  /** The tool's name in one word, for the bar on top of the phone editor (docs/DESIGN.md). */
  short?: string;
  /** Empty-state title on a computer. */
  dropTitle: string;
  /** Empty-state title on a phone, where nothing can be dragged. */
  touchTitle: string;
  dropHint: string;
  dropButton: string;
  /**
   * Adds the "Before you save" panel under the pages: make smaller, remove hidden details, lock with a
   * password. This is PDF Studio. Only meant for the "organize" mode.
   */
  finish?: boolean;
  /**
   * Adds the choice of how the pages look: as photographed, or like a scan (grey, or black and white), and
   * starts with this one. This is Scan to PDF. Only meant for the "from-images" mode.
   */
  scanLook?: ScanLook;
}

interface FileItem {
  id: string;
  name: string;
  size: number;
  pages: number;
  repaired: boolean;
  /** Pictures are kept as files until the PDF is made. */
  source?: File;
}
interface PageItem {
  key: number;
  /** Id of the file this page comes from. Empty for a blank page. */
  file: string;
  /** Page number inside its file, from 0. -1 for a blank page. */
  index: number;
  turn: Turn;
  /** Meaning depends on the mode: remove (delete), keep (extract), convert (to-images). */
  marked: boolean;
  /** A blank page copies its size from this page. */
  like?: { doc: string; page: number };
}
/** What a tool made: one PDF, or several files that are also offered as one ZIP. */
type Made = { kind: 'one'; name: string; bytes: Uint8Array; pages: number; note?: HTMLElement } | { kind: 'many'; list: NamedBytes[]; mime: string; zipName: string };
/** The one file a press on Save saves: the PDF, the only picture, or the ZIP of them all. */
interface Ready {
  name: string;
  bytes: Uint8Array;
  mime: string;
}
interface Locked {
  file: File;
  wrong: boolean;
  at: number | null;
}

const MULTI: Record<PdfMode, boolean> = { merge: true, organize: true, insert: true, delete: false, extract: false, rotate: false, 'to-images': false, 'from-images': true };
const baseName = (name: string) => cleanFileName(name.replace(/\.[a-z0-9]{2,5}$/i, ''), 'document');
const letter = (n: number): string => (n < 26 ? String.fromCharCode(65 + n) : letter(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26)));
const nextTurn = (turn: Turn, by: number): Turn => ((((turn + by) % 360) + 360) % 360) as Turn;

/** A small preview of a picture, made one at a time so a phone never holds many full-size photos. */
async function pictureThumb(file: File, look: ScanLook = 'photo'): Promise<string> {
  try {
    const bitmap = await createImageBitmap(file, { resizeWidth: 320, resizeQuality: 'medium', imageOrientation: 'from-image' });
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const paint = canvas.getContext('2d')!;
    paint.fillStyle = '#fff';
    paint.fillRect(0, 0, canvas.width, canvas.height);
    paint.drawImage(bitmap, 0, 0);
    bitmap.close();
    inLook(canvas, look);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.78));
    if (blob) return URL.createObjectURL(blob);
  } catch {
    /* older browsers: show the picture itself */
  }
  return URL.createObjectURL(file);
}

/** Gives the picture on a drawing surface the look of a scan (scanlook.ts). 'photo' leaves it alone. */
function inLook(canvas: HTMLCanvasElement, look: ScanLook): void {
  if (look === 'photo') return;
  const paint = canvas.getContext('2d')!;
  const dots = paint.getImageData(0, 0, canvas.width, canvas.height);
  applyLook(dots.data, look);
  paint.putImageData(dots, 0, 0);
}

/**
 * The bytes to put in the PDF. JPG and PNG go in untouched. Anything else the
 * browser can show (WebP, for example) is redrawn as a JPG first. So is every
 * picture that gets the look of a scan, turned upright as the camera noted.
 */
async function pictureBytes(file: File, look: ScanLook = 'photo'): Promise<ArrayBuffer> {
  const bytes = await file.arrayBuffer();
  const head = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
  const isJpeg = head[0] === 0xff && head[1] === 0xd8;
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  if ((isJpeg || isPng) && look === 'photo') return bytes;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(t('"{name}" is not a picture this browser can read. Try a JPG or PNG.', { name: file.name }));
  }
  // Phones limit how large a drawing surface may be.
  const scale = Math.min(1, Math.sqrt(16_000_000 / (bitmap.width * bitmap.height)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const paint = canvas.getContext('2d')!;
  paint.fillStyle = '#fff';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  inLook(canvas, look);
  // Black and white is stored exactly, which also makes the smaller file. Grey and colour are stored as a JPG.
  const blob = await new Promise<Blob | null>((resolve) => (look === 'ink' ? canvas.toBlob(resolve, 'image/png') : canvas.toBlob(resolve, 'image/jpeg', look === 'grey' ? 0.85 : 0.92)));
  if (!blob) throw new Error(t('"{name}" could not be converted. Try a JPG or PNG.', { name: file.name }));
  return blob.arrayBuffer();
}

export function mountPdfTool(ctx: FrameContext, config: PdfToolConfig): void {
  const { root, host, engine } = ctx;
  const mode = config.mode;
  const pictures = mode === 'from-images';
  const kinds: FileKind[] = pictures ? [JPG, PNG, WEBP] : [PDF];
  const multi = MULTI[mode];
  /**
   * Modes where each page card carries its own buttons: move, turn, remove. That is every tool that
   * shows pages. The owner asked for the same three buttons everywhere (8 December 2026), so a page can
   * be put right in whichever tool the person happens to be in.
   */
  const editing = mode !== 'merge';
  /** Modes where tapping a page selects it. */
  const marking = mode === 'delete' || mode === 'extract' || mode === 'to-images';
  const view = h('section', { class: `work pdfwork pdfwork-${mode}`, 'aria-label': config.name });
  root.append(view);
  const show = (...children: (Node | null | undefined | false)[]) => {
    // The dark editor of a phone is one of the things shown here; everything else is the usual light screen.
    view.classList.toggle('is-phone', children.includes(pShell));
    view.replaceChildren(...(children.filter(Boolean) as Node[]));
  };
  const focusLater = (selector: string) => view.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });

  let files: FileItem[] = [];
  let pages: PageItem[] = [];
  let nextKey = 1;
  let nextFile = 1;
  let problems: string[] = [];
  let locked: Locked[] = [];
  let outName = '';
  let nameEdited = false;
  let make: 'one' | 'each' | 'every' = 'one';
  let everyN = 2;
  let imageFormat: 'jpeg' | 'png' = 'jpeg';
  let imageDpi = 150;
  let paper: 'image' | 'a4' | 'letter' = 'image';
  let margin = 24;
  /** Scan to PDF: how the pages look. For every other tool this stays 'photo' and nothing is offered. */
  let look: ScanLook = config.scanLook ?? 'photo';
  /** Key of the page being moved, or 0. */
  let moving = 0;
  /** Position where the "add here" choices are open, or null. */
  let insertAt: number | null = null;
  /** Position where the next added files go, or null for the end. */
  let pendingAt: number | null = null;
  let lastTapped = -1;
  /** The choices of the "Before you save" panel. They are kept while the pages are redrawn. */
  const finish = { smaller: false, level: 50, clean: false, lock: false, password: '', again: '', show: false };
  /** The size worked out for the Compress box: which arrangement and choices it belongs to, and what to say. */
  const studioSize = { key: '', size: '', saved: '', turn: 0, timer: 0 };
  /** The preview of PDF Studio's result: which page is shown, and the pictures drawn so far. */
  const studioPreview = { open: false, page: 0, pages: 0, turn: 0, urls: new Map<number, string>() };
  let rangeInput: HTMLInputElement | null = null;
  let busy = false;
  let done = false;

  const fileOf = (id: string) => files.find((f) => f.id === id);

  // ---------- the engine ----------
  let engineReady = false;
  const whenEngine = (async () => {
    const wasm = await host.asset('mupdf');
    await engine.call('init', { wasm }, { transfer: [wasm] });
    engineReady = true;
  })();
  whenEngine.catch(() => {});

  // ---------- previews: drawn one at a time, only for pages that are on screen ----------
  const thumbs = new Map<string, string>();
  const waiting: { page: PageItem; img: HTMLImageElement }[] = [];
  let drawing = false;
  const thumbKey = (p: PageItem) => `${p.file}:${p.index}${look === 'photo' ? '' : `:${look}`}`;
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
          if (pictures) url = await pictureThumb(fileOf(page.file)!.source!, look);
          else {
            const thumb = await engine.call<Thumbnail>('thumbnail', { id: page.file, page: page.index, width: 300 });
            url = URL.createObjectURL(new Blob([thumb.bytes as BlobPart], { type: 'image/jpeg' }));
          }
          thumbs.set(key, url);
        }
        img.src = url;
        img.hidden = false;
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

  // ---------- adding files ----------
  function place(fresh: PageItem[], at: number | null) {
    if (at === null || at >= pages.length) pages.push(...fresh);
    else pages.splice(Math.max(0, at), 0, ...fresh);
  }

  async function addFiles(list: File[], rejected: File[] = []) {
    if (busy) return;
    if (done) {
      clearFiles();
      done = false;
    }
    const single = !multi || (mode === 'insert' && files.length === 0);
    const take = single ? list.slice(0, 1) : list;
    problems = rejected.map((f) => (pictures ? t('"{name}" is not a JPG, PNG or WebP picture, so it was left out.', { name: f.name }) : t('"{name}" is not a PDF, so it was left out.', { name: f.name })));
    if (single && list.length > 1) {
      problems.push(mode === 'insert' ? t('Only "{name}" was opened. Press + where the other files should go.', { name: list[0].name }) : t('This tool works on one PDF at a time, so only "{name}" was opened.', { name: list[0].name }));
    }
    let at = pendingAt;
    pendingAt = null;
    insertAt = null;
    moving = 0;
    if (!take.length) {
      render();
      return;
    }
    busy = true;
    const bar = progressBar();
    show(bar.element);
    if (!pictures) {
      bar.set(0.05, engineReady ? t('Opening…') : t('Getting the PDF engine ready. This happens once.'));
      try {
        await whenEngine;
      } catch (error) {
        busy = false;
        problems = [messageOf(error)];
        render();
        return;
      }
    }
    if (!multi) clearFiles();
    for (const [i, file] of take.entries()) {
      bar.set((i + 0.5) / take.length, t('Opening {name}…', { name: file.name }));
      const added = await openOne(file, undefined, at);
      if (at !== null) at += added;
    }
    busy = false;
    render();
    // On a phone the tool starts below the first screen. Bring it up, so the pages are in view.
    host.reveal();
  }

  /** Opens one file and adds its pages. Returns how many pages were added. */
  async function openOne(file: File, password: string | undefined, at: number | null): Promise<number> {
    const id = `f${nextFile++}`;
    if (pictures) {
      files.push({ id, name: file.name, size: file.size, pages: 1, repaired: false, source: file });
      place([{ key: nextKey++, file: id, index: 0, turn: 0, marked: false }], at);
      return 1;
    }
    try {
      const bytes = await file.arrayBuffer();
      const info = await engine.call<PdfInfo>('open', { id, bytes, password }, { transfer: [bytes] });
      if (info.needsPassword) {
        locked.push({ file, wrong: false, at });
        return 0;
      }
      files.push({ id, name: file.name, size: file.size, pages: info.pages, repaired: info.repaired });
      const fresh: PageItem[] = [];
      for (let index = 0; index < info.pages; index++) fresh.push({ key: nextKey++, file: id, index, turn: 0, marked: mode === 'to-images' });
      place(fresh, at);
      return info.pages;
    } catch (error) {
      if ((error as { code?: string }).code === 'wrong-password') locked.push({ file, wrong: true, at });
      else problems.push(`"${file.name}": ${messageOf(error)}`);
      return 0;
    }
  }

  function defaultName(): string {
    const first = files[0] ? baseName(files[0].name) : 'document';
    if (mode === 'merge') return 'merged.pdf';
    if (mode === 'organize') return config.finish ? `${first}-edited.pdf` : `${first}-organized.pdf`;
    if (mode === 'insert') return `${first}-with-added-pages.pdf`;
    if (mode === 'delete') return `${first}-pages-removed.pdf`;
    if (mode === 'extract') return `${first}-pages.pdf`;
    if (mode === 'rotate') return `${first}-rotated.pdf`;
    if (pictures) return files.length === 1 ? `${first}.pdf` : 'pictures.pdf';
    return `${first}-pictures.zip`;
  }

  function clearFiles() {
    files = [];
    pages = [];
    locked = [];
    waiting.length = 0;
    for (const url of thumbs.values()) URL.revokeObjectURL(url);
    thumbs.clear();
    outName = '';
    nameEdited = false;
    moving = 0;
    insertAt = null;
    pendingAt = null;
    lastTapped = -1;
    resetPhone();
    if (!pictures) engine.call('reset').catch(() => {});
  }

  /** Forgets files that no longer have a page in the list. */
  function dropUnusedFiles() {
    const used = new Set(pages.map((p) => p.file));
    for (const f of files.filter((x) => !used.has(x.id))) {
      if (!pictures) engine.call('close', { id: f.id }).catch(() => {});
      // A picture has one small picture for each look it was shown in.
      for (const [key, url] of pictures ? [...thumbs] : []) {
        if (!key.startsWith(`${f.id}:`)) continue;
        URL.revokeObjectURL(url);
        thumbs.delete(key);
      }
    }
    files = files.filter((f) => used.has(f.id));
  }

  function removePage(p: PageItem) {
    const position = pages.indexOf(p);
    pages = pages.filter((x) => x !== p);
    dropUnusedFiles();
    if (!pages.length) {
      startAgain();
      return;
    }
    render();
    const next = pages[Math.min(position, pages.length - 1)];
    focusLater(`[data-key="${next.key}"] [data-act="remove"]`);
  }

  // ---------- what the result will contain ----------
  const pick = (p: PageItem): PagePick => (p.index < 0 ? { blank: true, width: 595.28, height: 841.89, like: p.like } : { doc: p.file, page: p.index, turn: p.turn });
  function chosen(): PageItem[] {
    if (mode === 'delete') return pages.filter((p) => !p.marked);
    if (mode === 'to-images') return pages.filter((p) => p.marked);
    if (mode === 'extract') {
      const marked = pages.filter((p) => p.marked);
      // Splitting with nothing picked means "split the whole file".
      return make === 'one' || marked.length ? marked : pages;
    }
    return pages;
  }

  function primaryState(): { label: string; enabled: boolean; hint: string; icon: FrameIcon } {
    const n = chosen().length;
    if (mode === 'merge') return { label: files.length > 1 ? t('Merge {n} files', { n: files.length }) : t('Merge files'), enabled: files.length > 1, hint: files.length === 1 ? t('Add at least one more PDF to merge.') : '', icon: 'merge' };
    if (mode === 'organize') {
      const problem = config.finish ? passwordProblem() : '';
      return { label: t('Save PDF'), enabled: pages.length > 0 && !problem, hint: problem, icon: 'check-small' };
    }
    if (mode === 'insert') {
      const added = pages.some((p) => p.index < 0 || p.file !== files[0].id);
      return { label: t('Save PDF'), enabled: added, hint: added ? '' : t('Press + where the new pages should go.'), icon: 'check-small' };
    }
    // Pages taken out with a page's own Remove button are gone from the list, and count as removed too.
    const loaded = files.reduce((sum, f) => sum + f.pages, 0);
    // True when a page was moved or turned with its own buttons, so there is something to save even with nothing marked.
    const rearranged = pages.some((p, i) => p.turn !== 0 || p.index !== (i === 0 ? 0 : pages[i - 1].index + 1)) && n > 0;
    if (mode === 'delete') {
      const removed = loaded - n;
      return {
        label: removed > 0 ? t('Remove {pages}', { pages: plural(removed, 'page') }) : rearranged ? t('Save PDF') : t('Remove pages'),
        enabled: (removed > 0 || rearranged) && n > 0,
        hint: n === 0 ? t('A PDF needs at least one page. Keep one.') : removed > 0 ? t('{pages} will be kept.', { pages: plural(n, 'page') }) : rearranged ? t('No page is removed. The pages are saved as you arranged them.') : t('Tap the pages you want to remove.'),
        icon: removed > 0 ? 'trash' : 'check-small',
      };
    }
    if (mode === 'extract') {
      if (make === 'one') return { label: n ? t('Extract {pages}', { pages: plural(n, 'page') }) : t('Extract pages'), enabled: n > 0, hint: n === 0 ? t('Tap the pages you want, or type their numbers.') : '', icon: 'scissors' };
      const count = make === 'each' ? n : Math.ceil(n / everyN);
      const all = !pages.some((p) => p.marked);
      return { label: t('Split into {files}', { files: plural(count, 'file') }), enabled: n > 0, hint: all ? t('Using every page. Tap pages to use only some.') : t('Using the {pages} you picked.', { pages: plural(n, 'page') }), icon: 'scissors' };
    }
    if (mode === 'rotate') {
      const turned = pages.filter((p) => p.turn !== 0).length;
      const edited = rearranged || loaded !== pages.length;
      return { label: t('Save rotated PDF'), enabled: turned > 0 || edited, hint: turned ? t('{pages} turned.', { pages: plural(turned, 'page') }) : edited ? t('No page is turned. The pages are saved as you arranged them.') : t('Tap a page to turn it, or use the buttons above.'), icon: 'check-small' };
    }
    if (pictures) return { label: pages.length > 1 ? t('Make PDF from {n} pictures', { n: pages.length }) : t('Make PDF'), enabled: pages.length > 0, hint: '', icon: 'pdf' };
    return { label: n ? t('Convert {pages} to {format}', { pages: plural(n, 'page'), format: imageFormat === 'png' ? 'PNG' : 'JPG' }) : t('Convert pages'), enabled: n > 0, hint: n === 0 ? t('Tap the pages you want as pictures.') : '', icon: 'images' };
  }

  // ---------- doing the work ----------
  /** Makes what the tool makes from the pages as they are now. Nothing on the screen changes. */
  async function makeResult(say: (fraction: number, note: string) => void): Promise<Made> {
    const list = chosen();
    if (pictures) {
      const as = look;
      const buffers: ArrayBuffer[] = [];
      for (const [i, p] of list.entries()) {
        say(0.03 + 0.4 * (i / list.length), t('Reading picture {n} of {count}…', { n: i + 1, count: list.length }));
        buffers.push(await pictureBytes(fileOf(p.file)!.source!, as));
      }
      say(0.45, t('Getting the PDF engine ready…'));
      await whenEngine;
      const out = await engine.call<{ bytes: Uint8Array; pages: number }>(
        'fromImages',
        { images: buffers, options: { paper, margin: paper === 'image' ? 0 : margin, turns: list.map((p) => p.turn) } },
        { onProgress: (f, note) => say(0.45 + 0.55 * f, note), transfer: buffers },
      );
      return { kind: 'one', name: finalName(), bytes: out.bytes, pages: out.pages };
    }
    if (mode === 'to-images') {
      const file = files[0];
      const format = imageFormat;
      const out = await engine.call<{ files: NamedBytes[] }>('render', { id: file.id, pages: list.map((p) => p.index), turns: list.map((p) => p.turn), options: { dpi: imageDpi, format, quality: 88 }, baseName: baseName(file.name) }, { onProgress: say });
      return { kind: 'many', list: out.files, mime: format === 'png' ? 'image/png' : 'image/jpeg', zipName: `${baseName(file.name)}-pictures.zip` };
    }
    if (mode === 'extract' && make !== 'one') {
      const file = files[0];
      const base = baseName(file.name);
      const parts = make === 'each' ? list.map((p) => [p]) : chunk(list, everyN);
      const groups = parts.map((part, i) => {
        const span = describeRanges(part.map((p) => p.index)).replace(/, /g, '_');
        const name = make === 'each' ? `${base}-page-${padded(part[0].index + 1, file.pages)}.pdf` : `${base}-part-${padded(i + 1, parts.length)}${span.length <= 24 ? `-pages-${span}` : ''}.pdf`;
        return { name, picks: part.map(pick) };
      });
      const out = await engine.call<{ files: NamedBytes[] }>('split', { groups }, { onProgress: say });
      return { kind: 'many', list: out.files, mime: 'application/pdf', zipName: `${base}-split.zip` };
    }
    say(0.1, t('Building your PDF…'));
    const name = finalName();
    const out = await engine.call<{ bytes: Uint8Array; pages: number }>('assemble', { picks: list.map(pick) }, { onProgress: config.finish ? (f, note) => say(f * 0.4, note) : say });
    const wanted: FinishOptions = { clean: finish.clean || undefined, smaller: finish.smaller ? finish.level / 25 : undefined, password: finish.lock ? finish.password : undefined };
    if (config.finish && (wanted.clean || wanted.smaller !== undefined || wanted.password)) {
      const done = await engine.call<FinishReport>('finish', { bytes: out.bytes, options: wanted }, { onProgress: (f, note) => say(0.4 + f * 0.6, note), transfer: [out.bytes.buffer as ArrayBuffer] });
      return { kind: 'one', name, bytes: done.bytes, pages: out.pages, note: finishNote(done) };
    }
    return { kind: 'one', name, bytes: out.bytes, pages: out.pages };
  }

  /** Shows what was made, ready to download. `saved` is true when the press on Save has already saved it. */
  function present(made: Made, saved = false, ready?: Ready) {
    if (made.kind === 'one') showOne(made.name, made.bytes, made.pages, made.note, saved);
    else showMany(made.list, made.mime, made.zipName, ready, saved);
  }

  async function run() {
    const state = primaryState();
    if (!state.enabled || busy) return;
    busy = true;
    waiting.length = 0;
    moving = 0;
    insertAt = null;
    host.primary(null);
    const bar = progressBar();
    show(bar.element);
    host.reveal();
    try {
      present(await makeResult((f, note) => bar.set(f, note)));
    } catch (error) {
      problems = [messageOf(error)];
      busy = false;
      render();
      host.reveal();
      return;
    }
    busy = false;
  }

  const finalName = () => cleanFileName(replaceExtension((nameEdited && outName.trim()) || defaultName(), 'pdf'), 'document.pdf');
  const backLabel = mode === 'merge' ? t('Back to files') : pictures ? t('Back to pictures') : t('Back to pages');

  function resultView(title: string, meta: string, primary: HTMLButtonElement, others: (HTMLElement | null)[], list?: HTMLElement | null) {
    done = true;
    host.busy(true);
    show(
      h(
        'div',
        { class: 'result', role: 'status' },
        h('span', { class: 'tile tile-lg' }, icon('check', 30)),
        h('p', { class: 'result__title', text: title }),
        h('p', { class: 'result__meta', text: meta }),
        h('p', { class: 'lockline' }, icon('lock', 14), t('Made on your device. Nothing was uploaded.')),
        h(
          'div',
          { class: 'result__actions' },
          primary,
          ...others,
          button(backLabel, { kind: 'quiet', size: 'lg', icon: 'back', onClick: () => { done = false; problems = []; render(); host.reveal(); } }),
          button(t('Start again'), { kind: 'quiet', size: 'lg', onClick: startAgain }),
        ),
      ),
      list,
    );
    host.reveal();
    primary.focus({ preventScroll: true });
  }

  function showOne(name: string, bytes: Uint8Array, pageCount: number, note?: HTMLElement, saved = false) {
    const save = () => {
      host.save(name, bytes, 'application/pdf');
      host.busy(false);
    };
    const download = button(saved ? t('Download again') : t('Download'), { kind: 'primary', size: 'lg', icon: 'download', onClick: save });
    const share = host.canShare ? button(t('Share'), { kind: 'secondary', size: 'lg', icon: 'share', onClick: () => { host.share(name, bytes, 'application/pdf'); host.busy(false); } }) : null;
    resultView(saved ? t('Your PDF is saved') : t('Your PDF is ready'), `${name} · ${plural(pageCount, 'page')} · ${formatBytes(bytes.length)}`, download, [share], note);
    host.primary({ label: saved ? t('Download again') : t('Download'), enabled: true, run: save, element: download });
    // Saved already: nothing is lost by leaving, and a phone shows the page again.
    if (saved) host.busy(false);
  }

  // ---------- PDF Studio: the last steps ----------

  /** What is wrong with the password, in words for the person, or '' when it can be used or is not wanted. */
  function passwordProblem(): string {
    if (!finish.lock) return '';
    if (!finish.password) return t('Type the password for the lock, or untick it.');
    if (finish.password.includes(',')) return t('A password cannot contain a comma here.');
    if (finish.password !== finish.again) return finish.again ? t('The two passwords are not the same.') : t('Type the password a second time.');
    return '';
  }

  /** Says, under the result, which of the last steps were done and what they changed. */
  function finishNote(done: FinishReport): HTMLElement {
    const lines: string[] = [];
    if (done.cleaned) lines.push(t('Hidden details were removed: author, dates, program names and attached files.'));
    if (finish.smaller) {
      const percent = Math.round((1 - done.sizeAfter / done.sizeBefore) * 100);
      lines.push(done.sizeAfter < done.sizeBefore ? t('Compressed: {n}% smaller, {before} before, {after} now.', { n: percent, before: formatBytes(done.sizeBefore), after: formatBytes(done.sizeAfter) }) : t('It could not be compressed further at this setting, so it was left as it was.'));
    }
    if (done.locked) lines.push(t('Locked with your password. A forgotten password cannot be recovered, so keep your original files.'));
    return h('ul', { class: 'studiodone' }, ...lines.map((text) => h('li', { text })));
  }

  /** The new size, and how much was saved in a green label. Nothing else. */
  function paintStudioSize(line: HTMLElement) {
    const none = studioSize.saved === t('No smaller');
    // Only a real size is shown large. "Working out the size…" and a problem are said quietly.
    const isSize = /^[d.,]+ (B|KB|MB|GB)$/.test(studioSize.size);
    line.replaceChildren(h(isSize ? 'strong' : 'span', { class: isSize ? '' : 'studiosize__note', text: studioSize.size }), studioSize.saved ? h('span', { class: `studiosize__saved${none ? ' is-none' : ''}`, text: studioSize.saved }) : '');
  }

  // ---------- PDF Studio: a look at the result before saving ----------

  const previewImg = h('img', { class: 'studiopreview__page', alt: '', decoding: 'async' });
  const previewWhere = h('span', { class: 'studiopreview__where', role: 'status', 'aria-live': 'polite' });
  const previewMeta = h('p', { class: 'studiopreview__meta' });
  const previewPrev = button(t('Previous'), { kind: 'secondary', size: 'sm', icon: 'back', ariaLabel: t('Previous page of the preview'), onClick: () => showPreviewPage(studioPreview.page - 1) });
  const previewNext = button(t('Next'), { kind: 'secondary', size: 'sm', ariaLabel: t('Next page of the preview'), onClick: () => showPreviewPage(studioPreview.page + 1) });
  const previewBox = h(
    'section',
    { class: 'studiopreview', 'aria-label': t('Preview'), hidden: true },
    h('div', { class: 'toolbar' }, h('p', { class: 'studiopreview__title', text: t('Preview') }), h('span', { class: 'toolbar__gap' }), previewPrev, previewWhere, previewNext, button(t('Close'), { kind: 'quiet', size: 'sm', icon: 'x', ariaLabel: t('Close the preview'), onClick: () => closePreview() })),
    previewMeta,
    previewImg,
  );

  /** Puts the preview away. It is closed whenever the pages or the choices change, so it never shows something out of date. */
  function closePreview() {
    studioPreview.turn++;
    studioPreview.open = false;
    for (const url of studioPreview.urls.values()) URL.revokeObjectURL(url);
    studioPreview.urls.clear();
    previewBox.hidden = true;
  }

  async function openPreview(trigger: HTMLButtonElement) {
    if (!pages.length || busy) return;
    closePreview();
    const mine = studioPreview.turn;
    trigger.disabled = true;
    previewMeta.textContent = t('Building the preview…');
    previewImg.removeAttribute('src');
    previewWhere.textContent = '';
    previewBox.hidden = false;
    try {
      const out = await engine.call<{ pages: number; size: number }>('finishPreview', { picks: pages.map(pick), options: { clean: finish.clean || undefined, smaller: finish.smaller ? finish.level / 25 : undefined } });
      if (mine !== studioPreview.turn) return;
      studioPreview.open = true;
      studioPreview.pages = out.pages;
      previewMeta.textContent = `${plural(out.pages, 'page')} · ${formatBytes(out.size)}${finish.lock ? ` · ${t('The password is added when you save.')}` : ''}`;
      await showPreviewPage(0);
      previewBox.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      if (mine === studioPreview.turn) previewMeta.textContent = t('The preview could not be made: {detail}', { detail: messageOf(error) });
    } finally {
      trigger.disabled = false;
    }
  }

  async function showPreviewPage(index: number) {
    if (!studioPreview.open || index < 0 || index >= studioPreview.pages) return;
    const mine = studioPreview.turn;
    studioPreview.page = index;
    previewWhere.textContent = t('Page {n} of {count}', { n: index + 1, count: studioPreview.pages });
    previewPrev.disabled = index <= 0;
    previewNext.disabled = index >= studioPreview.pages - 1;
    let url = studioPreview.urls.get(index);
    if (!url) {
      try {
        const thumb = await engine.call<Thumbnail>('thumbnail', { id: 'studio:preview', page: index, width: 1000, quality: 92 });
        if (mine !== studioPreview.turn) return;
        url = URL.createObjectURL(new Blob([thumb.bytes as BlobPart], { type: 'image/jpeg' }));
        studioPreview.urls.set(index, url);
      } catch {
        return;
      }
    }
    if (studioPreview.page !== index) return;
    previewImg.src = url;
    previewImg.alt = t('Page {n} of the result', { n: index + 1 });
  }

  /**
   * Works out how large the saved file would be with the Compress box ticked, and says so under the slider.
   * The pages are put together and compressed for real, in the worker, so the number is the true one for the
   * pages as they stand. It is worked out again whenever the pages, the slider or the details box change.
   */
  function measureStudio(pause: number) {
    clearTimeout(studioSize.timer);
    const say = (size: string, saved = '') => {
      studioSize.size = size;
      studioSize.saved = saved;
      const line = view.querySelector<HTMLElement>('#studio-size');
      if (line) paintStudioSize(line);
    };
    if (!config.finish || !finish.smaller || !pages.length || busy) {
      studioSize.turn++;
      studioSize.key = '';
      say('');
      return;
    }
    const picks = pages.map(pick);
    const key = JSON.stringify([picks, finish.level, finish.clean]);
    if (key === studioSize.key) return;
    const mine = ++studioSize.turn;
    say(t('Working out the size…'));
    studioSize.timer = setTimeout(async () => {
      try {
        const out = await engine.call<{ sizeBefore: number; sizeAfter: number; picturesShrunk: number }>('finishSize', { picks, options: { clean: finish.clean || undefined, smaller: finish.level / 25 } });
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

  /**
   * The panel under the pages. Each of its three boxes opens its own controls when ticked.
   * It changes only itself and the main button, never the page grid, so typing a password does not redraw the pages.
   */
  function finishPanel(): HTMLElement {
    const tick = (id: string, label: string, help: string, on: boolean, change: (value: boolean) => void, inner: HTMLElement | null) => {
      const box = h('input', { type: 'checkbox', id, checked: on });
      const body = inner ? h('div', { class: 'studiostep__body', hidden: !on }, inner) : null;
      box.addEventListener('change', () => {
        change(box.checked);
        if (body) body.hidden = !box.checked;
        refreshPrimary();
        closePreview();
        // Ticking Compress asks for the size. Ticking "Remove hidden details" changes it.
        measureStudio(0);
      });
      return h('div', { class: 'studiostep' }, h('label', { class: 'check', for: id }, box, h('span', { text: label })), h('p', { class: 'studiostep__help', text: help }), body);
    };

    const slider = h('input', { class: 'studioslider', id: 'studio-level', type: 'range', min: '0', max: '100', step: '1', value: String(finish.level), 'aria-label': t('Compress how much'), 'aria-describedby': 'studio-level-text' });
    const sliderText = h('p', { class: 'studiostep__help', id: 'studio-level-text' });
    const describe = () => {
      const setting = pictureSetting(finish.level / 25);
      sliderText.textContent = setting ? '' : t('Pictures are kept as they are. Nothing is lost.');
      sliderText.hidden = !!setting;
      // The detail is still there for screen readers, which cannot see where the slider stands.
      slider.setAttribute('aria-valuetext', setting ? t('{level} of 100. Pictures up to {side} dots across. Text stays sharp.', { level: finish.level, side: setting.side }) : t('0 of 100. Pictures are kept as they are.'));
    };
    slider.addEventListener('input', () => {
      finish.level = Number(slider.value);
      describe();
      closePreview();
      // The size follows when the slider is let go, or held still for a moment.
      measureStudio(450);
    });
    slider.addEventListener('change', () => measureStudio(0));
    describe();
    const sizeLine = h('p', { class: 'studiosize', id: 'studio-size', role: 'status', 'aria-live': 'polite' });
    paintStudioSize(sizeLine);

    const first = h('input', { class: 'pwrow__input', id: 'studio-pw', type: finish.show ? 'text' : 'password', autocomplete: 'new-password', spellcheck: 'false', placeholder: t('Password'), 'aria-label': t('Password') });
    const second = h('input', { class: 'pwrow__input', id: 'studio-pw2', type: finish.show ? 'text' : 'password', autocomplete: 'new-password', spellcheck: 'false', placeholder: t('Type it again'), 'aria-label': t('Type the password again') });
    first.value = finish.password;
    second.value = finish.again;
    const reveal = h('input', { type: 'checkbox', id: 'studio-show', checked: finish.show });
    first.addEventListener('input', () => { finish.password = first.value; refreshPrimary(); });
    second.addEventListener('input', () => { finish.again = second.value; refreshPrimary(); });
    reveal.addEventListener('change', () => { finish.show = reveal.checked; first.type = second.type = finish.show ? 'text' : 'password'; });

    return h(
      'section',
      { class: 'studiofinish', 'aria-label': t('Before you save') },
      h('p', { class: 'studiofinish__title', text: t('Before you save') }),
      h('p', { class: 'studiofinish__lead', text: t('Tick what you need. Leave all three empty to save the pages just as you arranged them.') }),
      tick('studio-smaller', t('Compress the file'), t('Makes it smaller, for email and upload limits.'), finish.smaller, (v) => (finish.smaller = v), h('div', { class: 'studioslider__wrap' }, slider, h('div', { class: 'studioslider__ends', 'aria-hidden': 'true' }, h('span', { text: t('Best quality') }), h('span', { text: t('Smallest file') })), sliderText, sizeLine)),
      tick('studio-clean', t('Remove hidden details'), t('Author, dates, the names of the programs used, and files attached inside the PDF.'), finish.clean, (v) => (finish.clean = v), null),
      tick('studio-lock', t('Lock with a password'), t('Nobody can open the PDF without it.'), finish.lock, (v) => (finish.lock = v), h('div', { class: 'studiopw' }, first, second, h('label', { class: 'check', for: 'studio-show' }, reveal, h('span', { text: t('Show the password') })))),
    );
  }

  function showMany(list: NamedBytes[], mime: string, zipName: string, ready?: Ready, saved = false) {
    const total = list.reduce((sum, f) => sum + f.bytes.length, 0);
    const one = list.length === 1;
    const saveAll = async () => {
      // On a phone the ZIP is made before the press, so the press itself saves it.
      if (ready) host.save(ready.name, ready.bytes, ready.mime);
      else if (one) host.save(list[0].name, list[0].bytes, mime);
      else {
        const zip = await engine.call<{ bytes: Uint8Array }>('zip', { files: list });
        host.save(zipName, zip.bytes, 'application/zip');
      }
      host.busy(false);
    };
    const all = button(saved ? t('Download again') : one ? t('Download') : t('Download all {n} as ZIP', { n: list.length }), { kind: 'primary', size: 'lg', icon: 'download', onClick: saveAll });
    const share = one && host.canShare ? button(t('Share'), { kind: 'secondary', size: 'lg', icon: 'share', onClick: () => host.share(list[0].name, list[0].bytes, mime) }) : null;
    const SHOWN = 60;
    const rows = one
      ? null
      : h(
          'ul',
          { class: 'outlist', 'aria-label': t('Files made') },
          ...list.slice(0, SHOWN).map((f) =>
            h(
              'li',
              { class: 'outrow' },
              h('span', { class: 'tile tile-sm' }, icon(mime === 'application/pdf' ? 'pdf' : 'image', 20)),
              h('div', { class: 'outrow__text' }, h('p', { class: 'filerow__name', text: f.name }), h('p', { class: 'filerow__meta', text: formatBytes(f.bytes.length) })),
              host.canShare ? iconButton('share', t('Share {name}', { name: f.name }), () => host.share(f.name, f.bytes, mime)) : null,
              iconButton('download', t('Download {name}', { name: f.name }), () => host.save(f.name, f.bytes, mime)),
            ),
          ),
          list.length > SHOWN ? h('li', { class: 'outrow outrow-more', text: t('And {n} more. They are all in the ZIP.', { n: list.length - SHOWN }) }) : null,
        );
    const pdfs = mime === 'application/pdf';
    const title = one ? (pdfs ? t('Your PDF is ready') : t('Your picture is ready')) : pdfs ? t('Your {n} PDFs are ready', { n: list.length }) : t('Your {n} pictures are ready', { n: list.length });
    resultView(title, one ? `${list[0].name} · ${formatBytes(total)}` : `${plural(list.length, 'file')} · ${formatBytes(total)}`, all, [share], rows);
    host.primary({ label: saved ? t('Download again') : one ? t('Download') : t('Download all as ZIP'), enabled: true, run: saveAll, element: all });
    if (saved) host.busy(false);
  }

  function startAgain() {
    clearFiles();
    // A typed password is not kept for the next document.
    finish.password = '';
    finish.again = '';
    finish.lock = false;
    problems = [];
    done = false;
    render();
    host.reveal();
  }

  // ---------- drawing the screen ----------
  const noticeList = () => {
    const out: HTMLElement[] = problems.map((text) => notice('warn', text));
    for (const f of files.filter((x) => x.repaired)) out.push(notice('warn', t('"{name}" is damaged. UseThisKit repaired what it could. Check the pages before you rely on the result.', { name: f.name })));
    return out;
  };

  function passwordRows(): HTMLElement[] {
    return locked.map((entry, i) => {
      const input = h('input', { class: 'pwrow__input', type: 'password', autocomplete: 'off', placeholder: t('Password'), 'aria-label': t('Password for {name}', { name: entry.file.name }), dataset: { pw: String(i) } });
      const unlock = async () => {
        if (!input.value || busy) return input.focus();
        locked = locked.filter((x) => x !== entry);
        busy = true;
        await openOne(entry.file, input.value, entry.at);
        busy = false;
        render();
        if (locked.length) focusLater('.pwrow__input');
      };
      input.addEventListener('keydown', (e) => {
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

  function render() {
    if (busy) return;
    seen.disconnect();
    rangeInput = null;
    host.busy(files.length > 0);
    if (!files.length) {
      const zone = dropZone({
        title: config.dropTitle,
        touchTitle: config.touchTitle,
        hint: config.dropHint,
        buttonLabel: config.dropButton,
        icon: pictures ? 'images' : 'pdf',
        accepts: kinds,
        multiple: multi && mode !== 'insert',
        touch: host.touch,
        onFiles: addFiles,
      });
      show(...noticeList(), ...passwordRows(), zone);
      host.primary(null);
      return;
    }
    // A phone has its own editor for the open files (below).
    if (phone()) {
      renderPhone();
      return;
    }
    const state = primaryState();
    const primary = button(state.label, { kind: 'primary', size: 'lg', icon: state.icon, onClick: run });
    primary.disabled = !state.enabled;

    const more = fileInput(kinds, multi, addFiles);
    const size = formatBytes(files.reduce((s, f) => s + f.size, 0));
    const summary = h(
      'p',
      { class: 'work__count pdfbar__summary' },
      h('span', { class: 'pdfbar__name', text: multi ? plural(files.length, pictures ? 'picture' : 'file') : files[0].name }),
      h('small', { text: pictures ? size : `${plural(pages.length, 'page')} · ${size}` }),
    );
    const bar = h('div', { class: 'pdfbar' }, summary, ...toolbarButtons(more), more);

    const single = !(mode === 'to-images' || (mode === 'extract' && make !== 'one'));
    const previewButton = config.finish ? button(t('Preview'), { kind: 'secondary', size: 'lg', icon: 'image', onClick: () => openPreview(previewButton!) }) : null;
    const foot = h('div', { class: 'pdffoot' }, single ? nameField() : null, h('p', { class: 'pdffoot__hint', text: state.hint }), previewButton, primary);

    const body = h('div', { class: 'pdfbody' }, mode === 'merge' ? fileList() : pageGrid());
    acceptDrops(body, kinds, addFiles);
    // On a touch screen, say once how pages are moved: it cannot be guessed from an icon.
    const touchHint = host.touch && editing && pages.length > 1 && !moving ? h('p', { class: 'pdftouchhint' }, icon('move', 16), h('span', { text: pictures ? t('To move a picture, hold this button under it and drag. Or tap it and choose the place.') : t('To move a page, hold this button under it and drag. Or tap it and choose the place.') })) : null;
    // The pages may have changed, so a preview made earlier is put away.
    if (config.finish) closePreview();
    show(...noticeList(), ...passwordRows(), bar, legend(), ...options(), movingBanner(), touchHint, body, config.finish ? finishPanel() : null, config.finish ? previewBox : null, foot);
    // The pages may have changed since the size was last worked out.
    if (config.finish) measureStudio(300);
    host.primary({ label: state.label, enabled: state.enabled, run, element: primary });
  }

  function nameField(): HTMLElement {
    const input = h('input', { id: 'outname', autocomplete: 'off', spellcheck: 'false', enterKeyHint: 'done' });
    input.value = nameEdited ? outName : defaultName();
    input.addEventListener('input', () => {
      outName = input.value;
      nameEdited = true;
    });
    return h('div', { class: 'field' }, h('label', { for: 'outname', text: t('File name') }), input);
  }

  /** Says which letter stands for which file, when pages from several files are mixed. */
  function legend(): HTMLElement | null {
    if (mode === 'merge' || pictures || files.length < 2) return null;
    return h('ul', { class: 'pdflegend', 'aria-label': t('Files') }, ...files.map((f, i) => h('li', {}, h('span', { class: 'pdflegend__letter', text: letter(i) }), h('span', { class: 'pdflegend__name', text: f.name }), h('small', { text: plural(f.pages, 'page') }))));
  }

  function movingBanner(): HTMLElement | null {
    const p = pages.find((x) => x.key === moving);
    if (!p) return null;
    return h(
      'div',
      { class: 'notice pdfmoving', role: 'status' },
      icon('move', 18),
      h('span', { text: pictures ? t('Moving this picture. Press the arrow where it should go.') : t('Moving this page. Press the arrow where it should go.') }),
      button(t('Cancel'), { kind: 'secondary', size: 'sm', onClick: cancelMove }),
    );
  }
  function cancelMove() {
    const key = moving;
    moving = 0;
    render();
    focusLater(`[data-key="${key}"] [data-act="move"]`);
  }

  function segmented<T>(label: string, values: [T, string][], current: T, set: (value: T) => void): HTMLElement {
    return h(
      'div',
      { class: 'segmented', role: 'group', 'aria-label': t(label) },
      ...values.map(([value, text]) => h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === current), onclick: () => { set(value); render(); } }, t(text))),
    );
  }

  function sortByName() {
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    pages = files.flatMap((f) => pages.filter((p) => p.file === f.id));
    render();
  }
  function turnAll(by: number) {
    for (const p of pages) p.turn = nextTurn(p.turn, by);
    render();
  }
  /** Marks the pages whose numbers were typed ("1-3, 7"). False when the words are not page numbers of this PDF. */
  function markRanges(text: string): boolean {
    const found = parseRanges(text, pages.length);
    if (!found) return false;
    const want = new Set(found);
    pages.forEach((p, i) => (p.marked = want.has(i)));
    return true;
  }
  /** What a page is called when it is read out: its number, and its file when several are open. */
  function pageName(p: PageItem, position: number): string {
    if (pictures) return t('picture {n}, {name}', { n: position + 1, name: fileOf(p.file)?.name ?? '' });
    if (p.index < 0) return t('the blank page');
    const at = files.findIndex((f) => f.id === p.file);
    return files.length > 1 ? t('page {n} of file {letter}', { n: p.index + 1, letter: letter(Math.max(0, at)) }) : t('page {n}', { n: p.index + 1 });
  }

  function toolbarButtons(more: HTMLInputElement): (HTMLElement | null)[] {
    const out: (HTMLElement | null)[] = [];
    const sortable = (mode === 'merge' || pictures) && files.length > 2;
    if (sortable) {
      out.push(
        button(t('Sort by name'), {
          kind: 'secondary',
          size: 'sm',
          icon: 'sort',
          onClick: sortByName,
        }),
      );
    }
    if (mode === 'rotate' || mode === 'organize') {
      if (mode === 'rotate') out.push(button(t('Turn all left'), { kind: 'secondary', size: 'sm', icon: 'rotate-left', onClick: () => turnAll(270) }));
      out.push(button(t('Turn all right'), { kind: 'secondary', size: 'sm', icon: 'rotate-right', onClick: () => turnAll(90) }));
      if (mode === 'rotate' && pages.some((p) => p.turn !== 0)) out.push(button(t('Undo turns'), { kind: 'quiet', size: 'sm', icon: 'undo', onClick: () => { for (const p of pages) p.turn = 0; render(); } }));
    }
    if (marking) {
      const toggle = () => {
        const all = pages.every((p) => p.marked);
        for (const p of pages) p.marked = !all;
        render();
        focusLater('[data-act="select-all"]');
      };
      const selectAll = button(pages.every((p) => p.marked) ? t('Clear selection') : t('Select all'), { kind: 'secondary', size: 'sm', icon: 'select-all', onClick: toggle });
      selectAll.dataset.act = 'select-all';
      out.push(selectAll);
    }
    if (mode === 'organize') out.push(button(t('Add blank page'), { kind: 'secondary', size: 'sm', icon: 'blank', onClick: () => addBlank(pages.length) }));
    if (mode === 'insert') return out;
    if (multi) out.push(button(pictures ? t('Add pictures') : t('Add files'), { kind: 'secondary', size: 'sm', icon: 'plus', onClick: () => more.click() }));
    else out.push(button(t('Use another PDF'), { kind: 'quiet', size: 'sm', onClick: () => more.click() }));
    return out;
  }

  function addBlank(position: number) {
    const near = pages[Math.max(0, position - 1)] ?? pages[0];
    const like = near && near.index >= 0 ? { doc: near.file, page: near.index } : near?.like;
    const blank: PageItem = { key: nextKey++, file: '', index: -1, turn: 0, marked: false, like };
    place([blank], position);
    insertAt = null;
    render();
    focusLater(`[data-key="${blank.key}"] [data-act="remove"]`);
  }

  function rangeControl(label: string, helpText: string): HTMLElement {
    const input = h('input', { class: 'pdfrange__input', id: 'range', placeholder: t('For example 1-3, 7'), autocomplete: 'off', spellcheck: 'false', enterKeyHint: 'done', 'aria-describedby': 'range-help' });
    const marked = pages.map((p, i) => (p.marked ? i : -1)).filter((i) => i >= 0);
    if (marked.length && marked.length < pages.length) input.value = describeRanges(marked);
    rangeInput = input;
    const help = h('p', { class: 'pdfoptions__help', id: 'range-help', text: helpText });
    const apply = () => {
      if (!input.value.trim()) return;
      if (!markRanges(input.value)) {
        help.textContent = pages.length === 1 ? t('This PDF has one page.') : t('Use page numbers from 1 to {n}, for example 1-3, 7.', { n: pages.length });
        help.classList.add('is-bad');
        input.setAttribute('aria-invalid', 'true');
        return;
      }
      render();
      focusLater('#range');
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') apply();
    });
    return h('div', { class: 'pdfoptions__row' }, h('div', { class: 'pdfrange' }, h('label', { class: 'pdfoptions__label', for: 'range', text: label }), input, button(t('Select'), { kind: 'secondary', size: 'sm', onClick: apply })), help);
  }

  function options(): HTMLElement[] {
    if (mode === 'delete') return [h('div', { class: 'pdfoptions' }, rangeControl(t('Pages to remove'), t('Tap the pages to remove, or type their numbers.')))];
    if (mode === 'extract') {
      const count = h('input', { class: 'pdfnumber', id: 'every', type: 'number', min: '1', max: String(Math.max(1, pages.length)), step: '1', inputMode: 'numeric', 'aria-label': t('Pages in each file') });
      count.value = String(everyN);
      // The word after the number box: "pages", in the right form for the number.
      const unitOf = (n: number) => plural(n, 'page').replace(formatNumber(n), '').trim();
      const unit = h('span', { text: unitOf(everyN) });
      // Browsers disagree about when a number box reports a change, so every keystroke counts.
      count.addEventListener('input', () => {
        const typed = Math.floor(Number(count.value));
        if (!Number.isFinite(typed) || typed < 1) return;
        everyN = Math.min(Math.max(1, pages.length), typed);
        unit.textContent = unitOf(everyN);
        refreshPrimary();
      });
      // Typing a number replaces the old one, instead of being added to its end.
      count.addEventListener('focus', () => count.select());
      count.addEventListener('blur', () => {
        count.value = String(everyN);
      });
      return [
        h(
          'div',
          { class: 'pdfoptions' },
          rangeControl(t('Pages'), t('Tap the pages you want, or type their numbers.')),
          h(
            'div',
            { class: 'pdfoptions__row' },
            h('span', { class: 'pdfoptions__label', text: t('Make') }),
            segmented(msg('What to make'), [['one', msg('One PDF')], ['each', msg('One PDF per page')], ['every', msg('Split every…')]] as ['one' | 'each' | 'every', string][], make, (v) => (make = v)),
            make === 'every' ? h('label', { class: 'pdfevery' }, count, unit) : null,
          ),
        ),
      ];
    }
    if (mode === 'to-images') {
      return [
        h(
          'div',
          { class: 'pdfoptions' },
          rangeControl(t('Pages'), t('Every page is selected. Tap a page to leave it out.')),
          h(
            'div',
            { class: 'pdfoptions__row' },
            h('span', { class: 'pdfoptions__label', text: t('Picture type') }),
            segmented(msg('Picture type'), [['jpeg', 'JPG'], ['png', 'PNG']] as ['jpeg' | 'png', string][], imageFormat, (v) => (imageFormat = v)),
            h('span', { class: 'pdfoptions__label', text: t('Size') }),
            segmented(msg('Size'), [[96, msg('Small')], [150, msg('Good')], [300, msg('Print')]] as [number, string][], imageDpi, (v) => (imageDpi = v)),
          ),
        ),
      ];
    }
    if (pictures) {
      return [
        h(
          'div',
          { class: 'pdfoptions' },
          h(
            'div',
            { class: 'pdfoptions__row' },
            h('span', { class: 'pdfoptions__label', text: t('Page size') }),
            segmented(msg('Page size'), [['image', msg('Same as picture')], ['a4', 'A4'], ['letter', msg('US Letter')]] as ['image' | 'a4' | 'letter', string][], paper, (v) => (paper = v)),
            paper === 'image' ? null : h('span', { class: 'pdfoptions__label', text: t('White edge') }),
            paper === 'image' ? null : segmented(msg('White edge'), [[0, msg('None')], [24, msg('Small')], [54, msg('Wide')]] as [number, string][], margin, (v) => (margin = v)),
          ),
          config.scanLook
            ? h(
                'div',
                { class: 'pdfoptions__row' },
                h('span', { class: 'pdfoptions__label', text: t('Look') }),
                segmented(msg('Look of the pages'), [['grey', msg('Grey')], ['ink', msg('Black and white')], ['photo', msg('Colour')]] as [ScanLook, string][], look, (v) => (look = v)),
              )
            : null,
        ),
      ];
    }
    return [];
  }

  // ---------- merge: one row per file ----------
  let dragFile = '';
  function fileList(): HTMLElement {
    const reorder = () => {
      // The pages follow the order of their files.
      pages = files.flatMap((f) => pages.filter((p) => p.file === f.id));
    };
    const move = (i: number, by: number) => {
      const j = i + by;
      if (j < 0 || j >= files.length) return;
      const id = files[i].id;
      [files[i], files[j]] = [files[j], files[i]];
      reorder();
      render();
      const row = view.querySelector<HTMLElement>(`[data-file="${id}"]`);
      (row?.querySelector<HTMLButtonElement>(`[data-move="${by}"]:not([disabled])`) ?? row?.querySelector<HTMLButtonElement>('[data-move]:not([disabled])'))?.focus({ preventScroll: true });
    };
    return h(
      'ol',
      { class: 'filelist', 'aria-label': t('Files, in the order they will be joined') },
      ...files.map((f, i) => {
        const up = iconButton('arrow-up', t('Move {name} up', { name: f.name }), () => move(i, -1), 16);
        const down = iconButton('arrow-down', t('Move {name} down', { name: f.name }), () => move(i, 1), 16);
        up.dataset.move = '-1';
        down.dataset.move = '1';
        up.disabled = i === 0;
        down.disabled = i === files.length - 1;
        const row = h(
          'li',
          { class: 'filerow', dataset: { file: f.id } },
          h('span', { class: 'filerow__order', text: String(i + 1) }),
          h('span', { class: 'tile tile-sm' }, icon('pdf', 20)),
          h('div', { class: 'filerow__text' }, h('p', { class: 'filerow__name', text: f.name }), h('p', { class: 'filerow__meta', text: `${plural(f.pages, 'page')} · ${formatBytes(f.size)}` })),
          h(
            'div',
            { class: 'filerow__actions' },
            up,
            down,
            iconButton('x', t('Remove {name}', { name: f.name }), () => {
              pages = pages.filter((p) => p.file !== f.id);
              dropUnusedFiles();
              render();
              focusLater('.filerow .iconbtn:not([disabled]), .pdfbar .btn');
            }),
          ),
        );
        // Drag to reorder with a mouse. Touch and keyboard use the arrow buttons.
        row.draggable = true;
        row.addEventListener('dragstart', (e) => {
          dragFile = f.id;
          row.classList.add('is-dragging');
          e.dataTransfer?.setData('text/plain', f.name);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        });
        row.addEventListener('dragend', () => {
          dragFile = '';
          row.classList.remove('is-dragging');
        });
        row.addEventListener('dragover', (e) => {
          if (!dragFile || dragFile === f.id) return;
          e.preventDefault();
          e.stopPropagation();
          row.classList.add('is-target');
        });
        row.addEventListener('dragleave', () => row.classList.remove('is-target'));
        row.addEventListener('drop', (e) => {
          row.classList.remove('is-target');
          if (!dragFile || dragFile === f.id) return;
          e.preventDefault();
          e.stopPropagation();
          const from = files.findIndex((x) => x.id === dragFile);
          const [moved] = files.splice(from, 1);
          files.splice(files.findIndex((x) => x.id === f.id) + (from <= i ? 1 : 0), 0, moved);
          dragFile = '';
          reorder();
          render();
        });
        return row;
      }),
    );
  }

  // ---------- every other mode: one card per page ----------
  let dragKey = 0;
  function pageGrid(): HTMLElement {
    const fileIndex = new Map(files.map((f, i) => [f.id, i]));
    const movingIndex = moving ? pages.findIndex((p) => p.key === moving) : -1;
    const slots = editing && (movingIndex >= 0 || mode === 'insert');
    const grid = h('ol', { class: `pagegrid${slots ? ' has-slots' : ''}${movingIndex >= 0 ? ' is-placing' : ''}` });
    const several = files.length > 1 && !pictures;
    const nameOf = pageName;

    const placeMoving = (position: number) => {
      const from = pages.findIndex((p) => p.key === moving);
      const key = moving;
      moving = 0;
      if (from >= 0) {
        const [item] = pages.splice(from, 1);
        pages.splice(position > from ? position - 1 : position, 0, item);
      }
      render();
      focusLater(`[data-key="${key}"] [data-act="move"]`);
    };
    const useSlot = (position: number) => {
      if (moving) {
        placeMoving(position);
        return;
      }
      insertAt = insertAt === position ? null : position;
      render();
      focusLater('.pagecard-insert .btn');
    };
    const slotText = (position: number) => {
      if (position >= pages.length) return moving ? t('Move it here, at the end') : t('Add pages here, at the end');
      const before = nameOf(pages[position], position);
      return moving ? t('Move it here, before {page}', { page: before }) : t('Add pages here, before {page}', { page: before });
    };
    const insertCard = (position: number) => {
      const choose = fileInput(kinds, true, (list, rejected) => {
        pendingAt = position;
        addFiles(list, rejected);
      });
      return h(
        'li',
        { class: 'pagecard pagecard-insert' },
        h('p', { class: 'pagecard__inserttitle', text: position >= pages.length ? t('Add at the end') : t('Add here') }),
        button(t('PDF pages'), { kind: 'primary', size: 'sm', icon: 'plus', onClick: () => choose.click() }),
        button(t('Blank page'), { kind: 'secondary', size: 'sm', icon: 'blank', onClick: () => addBlank(position) }),
        button(t('Cancel'), { kind: 'quiet', size: 'sm', onClick: () => { insertAt = null; render(); focusLater(`.pagecard__slot[data-slot="${position}"], .pagecard__endslot`); } }),
        choose,
      );
    };

    pages.forEach((p, position) => {
      if (insertAt === position && !moving) grid.append(insertCard(position));
      const name = nameOf(p, position);
      const img = h('img', { class: 'pagecard__img', alt: '', hidden: true, dataset: { turn: String(p.turn) } });
      img.draggable = false;
      const cached = thumbs.get(thumbKey(p));
      if (cached) {
        img.src = cached;
        img.hidden = false;
      }
      const face = h('span', { class: 'pagecard__face' }, p.index < 0 ? h('span', { class: 'pagecard__blank', text: t('Blank') }) : img);
      const badge = h('span', { class: 'pagecard__badge' });
      const labelText = pictures ? String(position + 1) : p.index < 0 ? t('Blank') : several ? `${letter(fileIndex.get(p.file) ?? 0)}${p.index + 1}` : String(p.index + 1);
      const caption = h('span', { class: 'pagecard__label', text: labelText });

      const tappable = marking || mode === 'rotate';
      const main = tappable ? h('button', { class: 'pagecard__main', type: 'button' }, face, badge, caption) : h('div', { class: 'pagecard__main' }, face, badge, caption);
      const card = h('li', { class: 'pagecard', dataset: { key: String(p.key) } }, main);
      if (pictures) card.title = fileOf(p.file)?.name ?? '';

      const update = () => {
        card.classList.toggle('is-marked', marking && p.marked);
        card.classList.toggle('is-turned', p.turn !== 0 && !(marking && p.marked));
        card.classList.toggle('is-moving', p.key === moving);
        img.dataset.turn = String(p.turn);
        badge.replaceChildren(marking && p.marked ? icon(mode === 'delete' ? 'trash' : 'check-small', 14) : p.turn !== 0 ? icon('rotate-right', 14) : '');
        if (tappable) {
          if (mode === 'rotate') main.setAttribute('aria-label', t('{page}, turned {n} degrees. Press to turn it.', { page: name, n: p.turn }));
          else {
            main.setAttribute('aria-label', mode === 'delete' ? (p.marked ? t('{page}, will be removed', { page: name }) : name) : name);
            main.setAttribute('aria-pressed', String(p.marked));
          }
        }
      };
      update();

      if (tappable) {
        main.addEventListener('click', (e) => {
          if (mode === 'rotate') p.turn = nextTurn(p.turn, 90);
          else if ((e as MouseEvent).shiftKey && lastTapped >= 0 && lastTapped < pages.length && lastTapped !== position) {
            // Shift-click marks everything between this page and the last one pressed.
            const value = !p.marked;
            for (let i = Math.min(lastTapped, position); i <= Math.max(lastTapped, position); i++) pages[i].marked = value;
            lastTapped = position;
            render();
            focusLater(`[data-key="${p.key}"] .pagecard__main`);
            return;
          } else p.marked = !p.marked;
          lastTapped = position;
          update();
          refreshPrimary();
        });
      }

      if (editing) {
        const tools = h('div', { class: 'pagecard__tools' });
        if (p.key === moving) tools.append(button(t('Cancel'), { kind: 'secondary', size: 'sm', onClick: cancelMove }));
        else {
          if (pages.length > 1) {
            let dragged = false;
            const moveButton = iconButton('move', t('Move {page}', { page: name }), () => {
              // The press that ended a drag is not also a tap.
              if (dragged) {
                dragged = false;
                return;
              }
              moving = p.key;
              insertAt = null;
              render();
              focusLater(`[data-key="${p.key}"] .btn`);
            });
            moveButton.dataset.act = 'move';
            tools.append(moveButton);
            // With a finger or a pen, the Move button is also a handle: hold it and drag the page to its new place.
            // A mouse drags the whole card instead (below), and a plain tap still starts the step-by-step move.
            moveButton.addEventListener('pointerdown', (down) => {
              if (down.pointerType === 'mouse') return;
              let ghost: HTMLElement | null = null;
              let target: HTMLElement | null = null;
              try {
                moveButton.setPointerCapture(down.pointerId);
              } catch {
                // Without capture the drag still works while the finger stays over the pages.
              }
              const follow = (e: PointerEvent) => {
                if (!ghost) {
                  if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 10) return;
                  ghost = h('div', { class: 'pagecard__ghost', 'aria-hidden': 'true' }, face.cloneNode(true));
                  ghost.style.width = `${card.getBoundingClientRect().width}px`;
                  document.body.append(ghost);
                  card.classList.add('is-dragging');
                }
                e.preventDefault();
                ghost.style.transform = `translate(${e.clientX - ghost.offsetWidth / 2}px, ${e.clientY - ghost.offsetHeight * 0.75}px)`;
                const under = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.pagecard[data-key]') ?? null;
                const next = under && under !== card ? under : null;
                if (next !== target) {
                  target?.classList.remove('is-target');
                  target = next;
                  target?.classList.add('is-target');
                }
              };
              const finish = () => {
                moveButton.removeEventListener('pointermove', follow);
                moveButton.removeEventListener('pointerup', finish);
                moveButton.removeEventListener('pointercancel', finish);
                if (!ghost) return;
                dragged = true;
                ghost.remove();
                card.classList.remove('is-dragging');
                target?.classList.remove('is-target');
                if (!target) return;
                const toKey = Number(target.dataset.key);
                const from = pages.findIndex((x) => x.key === p.key);
                const to = pages.findIndex((x) => x.key === toKey);
                if (from < 0 || to < 0) return;
                const [moved] = pages.splice(from, 1);
                // Dropped on a later page, it goes after it. Dropped on an earlier page, before it.
                pages.splice(pages.findIndex((x) => x.key === toKey) + (from < to ? 1 : 0), 0, moved);
                moving = 0;
                render();
              };
              moveButton.addEventListener('pointermove', follow);
              moveButton.addEventListener('pointerup', finish);
              moveButton.addEventListener('pointercancel', finish);
            });
          }
          if (p.index >= 0) {
            tools.append(
              iconButton('rotate-right', t('Turn {page}', { page: name }), () => {
                p.turn = nextTurn(p.turn, 90);
                update();
                refreshPrimary();
              }),
            );
          }
          const remove = iconButton('trash', t('Remove {name}', { name }), () => removePage(p));
          remove.dataset.act = 'remove';
          tools.append(remove);
        }
        card.append(tools);

        if (slots && !(movingIndex >= 0 && (position === movingIndex || position === movingIndex + 1))) {
          const text = slotText(position);
          card.prepend(h('button', { class: 'pagecard__slot', type: 'button', 'aria-label': text, title: text, dataset: { slot: String(position) }, onclick: () => useSlot(position) }, icon(moving ? 'place' : 'plus', 14)));
        }

        // Drag to reorder with a mouse. Touch and keyboard use Move and the arrows.
        card.draggable = true;
        card.addEventListener('dragstart', (e) => {
          dragKey = p.key;
          card.classList.add('is-dragging');
          e.dataTransfer?.setData('text/plain', name);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        });
        card.addEventListener('dragend', () => {
          dragKey = 0;
          card.classList.remove('is-dragging');
        });
        card.addEventListener('dragover', (e) => {
          if (!dragKey || dragKey === p.key) return;
          e.preventDefault();
          e.stopPropagation();
          card.classList.add('is-target');
        });
        card.addEventListener('dragleave', () => card.classList.remove('is-target'));
        card.addEventListener('drop', (e) => {
          card.classList.remove('is-target');
          if (!dragKey || dragKey === p.key) return;
          e.preventDefault();
          e.stopPropagation();
          const from = pages.findIndex((x) => x.key === dragKey);
          const [moved] = pages.splice(from, 1);
          pages.splice(pages.findIndex((x) => x.key === p.key) + (from < position ? 1 : 0), 0, moved);
          dragKey = 0;
          moving = 0;
          render();
        });
      }
      grid.append(card);
      if (p.index >= 0 && !cached) seen.observe(card);
    });

    if (insertAt !== null && insertAt >= pages.length && !moving) grid.append(insertCard(pages.length));
    else if (slots && movingIndex !== pages.length - 1) {
      // Its visible words are its name, so speech control ("press Add at the end") works.
      grid.append(h('li', { class: 'pagecard pagecard-end' }, h('button', { class: 'pagecard__endslot', type: 'button', onclick: () => useSlot(pages.length) }, icon(moving ? 'place' : 'plus', 18), h('span', { text: moving ? t('Move to the end') : t('Add at the end') }))));
    }
    return grid;
  }

  /** Updates the main button and the page box without redrawing the page cards. */
  function refreshPrimary() {
    const state = primaryState();
    const primary = view.querySelector<HTMLButtonElement>('.pdffoot .btn-primary');
    const hint = view.querySelector<HTMLElement>('.pdffoot__hint');
    if (primary) {
      primary.disabled = !state.enabled;
      primary.querySelector('span')!.textContent = state.label;
      host.primary({ label: state.label, enabled: state.enabled, run, element: primary });
    }
    if (hint) hint.textContent = state.hint;
    if (marking) {
      const marked = pages.map((p, i) => (p.marked ? i : -1)).filter((i) => i >= 0);
      if (rangeInput && document.activeElement !== rangeInput) rangeInput.value = marked.length && marked.length < pages.length ? describeRanges(marked) : '';
      const toggle = view.querySelector<HTMLButtonElement>('[data-act="select-all"] span');
      if (toggle) toggle.textContent = pages.every((p) => p.marked) ? t('Clear selection') : t('Select all');
    }
  }

  // ---------- a phone: a dark editor that fills the screen (docs/DESIGN.md) ----------
  // Under 64rem, once a file is open: a bar on top (Back, the tool's name, a menu, a bright Save), the files or the
  // pages filling the screen, at most one slim line, and one bar of options, icon over one word (phonebars.ts). The
  // page shows only the tool meanwhile (manifest.ts, phoneEditor). It works the same lists and settings as the
  // computer's screen above; only what is drawn differs.
  const narrow = matchMedia('(max-width: 63.99rem)');
  const phone = () => narrow.matches;
  /** Pages picked to be turned, deleted or moved. */
  const picked = new Set<number>();
  /** Merge PDF: the file picked to be moved or removed. */
  let pickedFile = '';
  /** In a tool where a tap marks or turns a page: taps pick pages instead, to move, turn or delete them. */
  let arrange = false;
  /** The picked pages are being moved: arrows show where they can go. */
  let placing = false;
  /** Rotate PDF: which way a tap turns a page. */
  let turnBy: 90 | 270 = 90;
  /** What the slim line is for, when the person asked for a field. */
  let line: '' | 'ranges' | 'name' = '';
  /** A bar in place of the tool's own: the paper sizes, or the question on Back. */
  let sub: '' | 'paper' | 'leave' = '';
  /** Save was pressed with nothing to save: the slim line says what is missing. */
  let nudge = false;
  /** Save was pressed before the file was made. */
  let preparing = false;
  /** The pages and settings as they were when the file was opened: Back asks only when they differ. */
  let baseKey = '';
  /** The file made ahead of the press on Save, and what it was made from. */
  let prepared: { key: string; made: Made; file: Ready } | null = null;
  let job: { key: string; promise: Promise<void> } | null = null;
  let prepareTimer = 0;

  const pickMode = () => mode !== 'merge' && ((!marking && mode !== 'rotate') || arrange);
  const singleResult = () => !(mode === 'to-images' || (mode === 'extract' && make !== 'one'));
  const stateKey = () => JSON.stringify([pages.map((p) => [p.file, p.index, p.turn, p.marked ? 1 : 0]), make, everyN, imageFormat, imageDpi, paper, margin, look, nameEdited ? outName : '']);

  function resetPhone() {
    picked.clear();
    pickedFile = '';
    arrange = false;
    placing = false;
    turnBy = 90;
    line = '';
    sub = '';
    nudge = false;
    baseKey = '';
    prepared = null;
    clearTimeout(prepareTimer);
  }

  const pMore = fileInput(kinds, multi, (list, rejected) => addFiles(list, rejected));
  const pBack = iconButton('back', t('Close the editor'), () => leave(), 20);
  const pName = h('p', { class: 'pp__name', text: config.short ?? config.name });
  const pMenu = createMenu(t('More'), [
    { label: t('File name'), icon: 'text', run: () => openLine('name'), hidden: () => !singleResult() },
    { label: t('Use another PDF'), icon: 'open', run: () => pMore.click(), hidden: () => multi },
    { label: t('Start again'), icon: 'start-over', run: () => startAgain() },
  ]);
  // One press saves the file (the owner's rule): it is made a moment after each change, ready for the press.
  const pSave = button(t('Save'), { kind: 'primary', size: 'sm', icon: 'download', onClick: () => void phoneSave() });
  pSave.classList.add('pp__save');
  const pNotes = h('div', { class: 'pp__notes' });
  const pBody = h('div', { class: 'pp__body' });
  const pSlim = h('div', { class: 'studio__slim', hidden: true });
  const pOpts = createOptionBar(config.name, () => paintPhone());
  const pBars = h('div', { class: 'pp__bars' }, pSlim, pOpts.element);
  const pShell = h('div', { class: 'pp' }, h('div', { class: 'pp__top' }, pBack, pName, h('span', { class: 'pp__gap' }), pMenu.element, pSave), pNotes, pBody, pBars, pMore);

  function renderPhone() {
    for (const key of [...picked]) if (!pages.some((p) => p.key === key)) picked.delete(key);
    if (!picked.size || !pickMode()) placing = false;
    if (pickedFile && !fileOf(pickedFile)) pickedFile = '';
    if (!baseKey) baseKey = stateKey();
    pNotes.replaceChildren(...noticeList(), ...passwordRows());
    pBody.replaceChildren(mode === 'merge' ? phoneFiles() : phoneGrid());
    if (pShell.parentElement !== view) show(pShell);
    paintPhone();
    fitSoon();
    prepareSoon();
  }

  /** The editor is as tall as the frame's window, so the pages scroll inside it and the bars stay in reach. */
  function fitPhone() {
    if (pShell.parentElement !== view) return;
    const app = root.getBoundingClientRect().height;
    const own = pShell.getBoundingClientRect().height;
    // The frame reports its content 4 px taller than it is (frame.ts): the editor leaves those 4 px.
    pShell.style.height = `${Math.max(420, Math.floor(own + innerHeight - app - 4))}px`;
  }
  /**
   * The frame grows when the page hides its own bars for the editor, and a browser may tell the frame so late or not
   * at all (Chromium was seen to wait 1.5 s). So the height is taken now and a few more times in the next second.
   */
  function fitSoon() {
    fitPhone();
    for (const ms of [60, 200, 500, 1000, 2000]) setTimeout(fitPhone, ms);
  }
  addEventListener('resize', () => fitPhone());
  narrow.addEventListener('change', () => {
    if (!busy && !done) render();
  });

  // ----- the slim line: made once for each key, brought up to date every time -----
  let slimKey = '';
  function slimLine(key: string, build: () => (HTMLElement | string)[], update: () => void = () => {}) {
    if (slimKey !== key) {
      slimKey = key;
      pSlim.replaceChildren(...build());
    }
    pSlim.hidden = false;
    update();
  }
  const slimWords = (key: string, text: string, after?: () => HTMLElement) => slimLine(`${key}:${text}`, () => [h('p', { class: 'studio__slimtext', role: 'status', text }), ...(after ? [after()] : [])]);
  /** "3 pages picked", with a cross that clears them. */
  const slimCount = (key: string, text: string, clear: () => void) => slimLine(`${key}:${text}`, () => [h('p', { class: 'studio__slimtext pp__count', role: 'status', text }), iconButton('x', t('Clear the selection'), clear, 20)]);
  function openLine(next: 'ranges' | 'name') {
    line = line === next ? '' : next;
    sub = '';
    nudge = false;
    paintPhone();
    if (line) pSlim.querySelector<HTMLInputElement>('input')?.focus();
  }

  const markedCount = () => pages.filter((p) => p.marked).length;
  function clearMarks() {
    for (const p of pages) p.marked = false;
    render();
  }
  function clearPicked() {
    picked.clear();
    render();
  }

  /** The bar of options and the slim line, for the tool and what is picked. Called after every change. */
  function paintPhone() {
    if (pShell.parentElement !== view) return;
    const state = primaryState();
    pSave.disabled = preparing;
    pSave.querySelector('span')!.textContent = preparing ? t('Preparing…') : t('Save');
    pBody.inert = pBars.inert = preparing;
    host.primary({ label: state.label, enabled: state.enabled && !preparing, run: () => void phoneSave(), element: pSave });

    const n = picked.size;
    const what = pictures ? 'picture' : 'page';
    const all = pages.length > 0 && (pickMode() ? n === pages.length : pages.every((p) => p.marked));
    const allEntry: Entry = {
      id: 'all',
      label: t('All'),
      aria: all ? t('Clear selection') : t('Select all'),
      icon: 'select-all',
      pressed: all,
      run: () => {
        if (pickMode()) {
          if (all) picked.clear();
          else for (const p of pages) picked.add(p.key);
        } else for (const p of pages) p.marked = !all;
        nudge = false;
        render();
      },
    };
    const turnEntry: Entry = { id: 'turn', label: t('Turn'), aria: t('Turn right'), icon: 'rotate-right', disabled: !n, run: () => turnPicked(90) };
    const deleteEntry: Entry = { id: 'delete', label: t('Delete'), icon: 'trash', disabled: !n, run: deletePicked };
    const moveEntry: Entry = { id: 'move', label: t('Move'), icon: 'move', disabled: !n || n === pages.length, run: () => { placing = true; render(); } };
    const rangesEntry: Entry = { id: 'ranges', label: t('Ranges'), aria: t('Ranges: type the page numbers'), icon: 'text', pressed: line === 'ranges', run: () => openLine('ranges') };
    const arrangeEntry: Entry = { id: 'arrange', label: t('Arrange'), aria: t('Arrange: move and turn pages'), icon: 'move', run: () => { arrange = true; line = ''; render(); } };
    const doneEntry: Entry = { id: 'done', label: t('Done'), icon: 'check-small', run: () => { arrange = false; picked.clear(); render(); } };

    let entries: Entry[] = [];
    let said = false;
    if (sub === 'leave') {
      entries = [
        { id: 'close', label: t('Close'), icon: 'x', run: () => startAgain() },
        { id: 'keep', label: t('Keep editing'), icon: 'check-small', run: () => { sub = ''; } },
      ];
      slimWords('leave', t('Changes you have not saved are lost. Your original files are not changed.'));
      said = true;
    } else if (placing) {
      entries = [{ id: 'cancel', label: t('Cancel'), icon: 'x', run: () => { placing = false; render(); } }];
      slimWords('placing', pictures ? t('Tap the arrow where the pictures should go.') : t('Tap the arrow where the pages should go.'));
      said = true;
    } else if (sub === 'paper') {
      const back: Entry = { id: 'back', label: t('Back'), icon: 'back', run: () => { sub = ''; } };
      const papers: ['image' | 'a4' | 'letter', string, string][] = [['image', msg('Picture'), msg('Same as picture')], ['a4', 'A4', 'A4'], ['letter', msg('Letter'), msg('US Letter')]];
      const edges: [number, string, string][] = [[0, msg('No edge'), msg('No white edge')], [24, msg('Small edge'), msg('Small white edge')], [54, msg('Wide edge'), msg('Wide white edge')]];
      entries = [
        back,
        ...papers.map(([value, label, aria]): Entry => ({ id: `paper-${value}`, label: t(label), aria: t(aria), icon: value === 'image' ? 'image' : 'blank', pressed: paper === value, run: () => { paper = value; changed(); } })),
        ...(paper === 'image' ? [] : edges.map(([value, label, aria]): Entry => ({ id: `edge-${value}`, label: t(label), aria: t(aria), icon: 'white-box', pressed: margin === value, run: () => { margin = value; changed(); } }))),
      ];
    } else if (mode === 'merge') {
      const at = files.findIndex((f) => f.id === pickedFile);
      entries = [
        { id: 'add', label: t('Add'), aria: t('Add files'), icon: 'add-file', run: () => pMore.click() },
        { id: 'sort', label: t('Sort'), aria: t('Sort by name'), icon: 'sort', disabled: files.length < 2, run: sortByName },
        { id: 'up', label: t('Up'), aria: t('Move the picked file up'), icon: 'arrow-up', disabled: at <= 0, run: () => moveFile(-1) },
        { id: 'down', label: t('Down'), aria: t('Move the picked file down'), icon: 'arrow-down', disabled: at < 0 || at === files.length - 1, run: () => moveFile(1) },
        { id: 'remove', label: t('Remove'), aria: t('Remove the picked file'), icon: 'trash', disabled: at < 0, run: removeFile },
      ];
    } else if (pickMode() && marking) {
      // Arrange, in a tool where a tap marks a page: the marks are kept, and Done goes back to them.
      entries = [doneEntry, turnEntry, moveEntry, allEntry];
    } else if (pickMode() && mode === 'rotate') {
      entries = [doneEntry, moveEntry, deleteEntry, allEntry];
    } else if (mode === 'organize') {
      entries = [
        turnEntry,
        deleteEntry,
        moveEntry,
        { id: 'add', label: t('Add'), aria: t('Add files'), icon: 'add-file', run: () => addAt(null) },
        { id: 'blank', label: t('Blank'), aria: t('Add blank page'), icon: 'blank', run: () => addBlank(afterPicked()) },
        allEntry,
      ];
    } else if (mode === 'insert') {
      entries = [
        { id: 'add', label: t('Add'), aria: n ? t('Add PDF pages before the picked page') : t('Add PDF pages at the end'), icon: 'add-file', run: () => addAt(beforePicked()) },
        { id: 'blank', label: t('Blank'), aria: n ? t('Add a blank page before the picked page') : t('Add a blank page at the end'), icon: 'blank', run: () => addBlank(beforePicked() ?? pages.length) },
        turnEntry,
        deleteEntry,
        moveEntry,
        allEntry,
      ];
    } else if (pictures) {
      const looks: [ScanLook, string, string, FrameIcon][] = [['grey', msg('Grey'), msg('Grey'), 'contrast'], ['ink', msg('B&W'), msg('Black and white'), 'black-box'], ['photo', msg('Colour'), msg('Colour'), 'colour']];
      entries = [
        { id: 'add', label: t('Add'), aria: t('Add pictures'), icon: 'plus', run: () => addAt(null) },
        ...(config.scanLook ? looks.map(([value, label, aria, glyph]): Entry => ({ id: `look-${value}`, label: t(label), aria: t(aria), icon: glyph, pressed: look === value, run: () => { look = value; render(); } })) : []),
        { id: 'sort', label: t('Sort'), aria: t('Sort by name'), icon: 'sort', disabled: files.length < 2, run: sortByName },
        turnEntry,
        deleteEntry,
        moveEntry,
        { id: 'paper', label: t('Paper'), aria: t('Paper: the page size'), icon: 'blank', dot: paper !== 'image', run: () => { sub = 'paper'; } },
        allEntry,
      ];
    } else if (mode === 'delete') {
      entries = [allEntry, rangesEntry, arrangeEntry];
    } else if (mode === 'extract') {
      const makes: ['one' | 'each' | 'every', string, string, FrameIcon][] = [['one', msg('Pick'), msg('One PDF of the pages you pick'), 'extract'], ['each', msg('Each page'), msg('One PDF per page'), 'pages'], ['every', msg('Every N'), msg('Split every few pages'), 'scissors']];
      entries = [...makes.map(([value, label, aria, glyph]): Entry => ({ id: `make-${value}`, label: t(label), aria: t(aria), icon: glyph, pressed: make === value, run: () => { make = value; line = ''; changed(); } })), rangesEntry, allEntry, arrangeEntry];
    } else if (mode === 'rotate') {
      entries = [
        { id: 'left', label: t('Left'), aria: t('Left: a tap turns a page left'), icon: 'rotate-left', pressed: turnBy === 270, run: () => { turnBy = 270; } },
        { id: 'right', label: t('Right'), aria: t('Right: a tap turns a page right'), icon: 'rotate-right', pressed: turnBy === 90, run: () => { turnBy = 90; } },
        { id: 'all-left', label: t('All left'), aria: t('Turn all left'), icon: 'rotate-left', run: () => turnAll(270) },
        { id: 'all-right', label: t('All right'), aria: t('Turn all right'), icon: 'rotate-right', run: () => turnAll(90) },
        { id: 'undo', label: t('Undo'), aria: t('Undo turns'), icon: 'undo', disabled: !pages.some((p) => p.turn !== 0), run: () => { for (const p of pages) p.turn = 0; render(); } },
        arrangeEntry,
      ];
    } else if (mode === 'to-images') {
      const sizes: [number, string, string][] = [[96, msg('Small'), msg('Small pictures')], [150, msg('Good'), msg('Good pictures')], [300, msg('Print'), msg('Pictures for print')]];
      entries = [
        { id: 'jpg', label: 'JPG', icon: 'jpg', pressed: imageFormat === 'jpeg', run: () => { imageFormat = 'jpeg'; changed(); } },
        { id: 'png', label: 'PNG', icon: 'png', pressed: imageFormat === 'png', run: () => { imageFormat = 'png'; changed(); } },
        ...sizes.map(([value, label, aria]): Entry => ({ id: `size-${value}`, label: t(label), aria: t(aria), icon: value === 96 ? 'zoom-out' : value === 150 ? 'image' : 'zoom-in', pressed: imageDpi === value, run: () => { imageDpi = value; changed(); } })),
        allEntry,
        rangesEntry,
        arrangeEntry,
      ];
    }

    // The slim line: at most one, and only for a field, a count or a few words that are needed now.
    if (said) {
      /* the question on Back, or where the pages go */
    } else if (preparing) slimWords('preparing', t('Preparing…'));
    else if (line === 'name' && singleResult()) nameLine();
    else if (nudge && !state.enabled && state.hint) slimWords('nudge', mode === 'rotate' ? t('Tap a page to turn it.') : mode === 'insert' ? t('Tap Add or Blank to put new pages in.') : state.hint);
    else if (line === 'ranges' && marking && !arrange) rangesLine();
    else if (pickMode() && n) slimCount('picked', mode === 'insert' ? `${t('{pages} picked', { pages: plural(n, what) })} · ${t('new pages go before it')}` : t('{pages} picked', { pages: plural(n, what) }), clearPicked);
    else if (mode === 'extract' && make === 'every' && !arrange) everyLine();
    else if (marking && !arrange && markedCount()) slimCount('marked', mode === 'delete' ? t('{pages} to remove', { pages: plural(markedCount(), 'page') }) : t('{pages} picked', { pages: plural(markedCount(), 'page') }), clearMarks);
    else if (mode === 'rotate' && !arrange && pages.some((p) => p.turn !== 0)) slimWords('turned', t('{pages} turned.', { pages: plural(pages.filter((p) => p.turn !== 0).length, 'page') }));
    else {
      pSlim.hidden = true;
      slimKey = '';
    }
    pOpts.set(entries, sub === 'leave' ? t('Close the editor?') : config.name);
    pOpts.element.hidden = !entries.length;
    pSave.dataset.ready = String(!!prepared && prepared.key === stateKey());
  }

  /** After a setting changed: the bar shows it, and the file is made again for Save. */
  function changed() {
    nudge = false;
    paintPhone();
    prepareSoon();
  }

  function nameLine() {
    slimLine('name', () => {
      const input = h('input', { class: 'pp__field', id: 'pp-name', autocomplete: 'off', spellcheck: 'false', enterKeyHint: 'done' });
      input.value = nameEdited ? outName : defaultName();
      input.addEventListener('input', () => {
        outName = input.value;
        nameEdited = true;
        prepareSoon();
      });
      return [h('label', { class: 'studio__slimlabel', for: 'pp-name', text: t('File name') }), input];
    });
  }

  function rangesLine() {
    slimLine('ranges', () => {
      const input = h('input', { class: 'pp__field', id: 'pp-ranges', placeholder: t('For example 1-3, 7'), autocomplete: 'off', spellcheck: 'false', inputMode: 'text', enterKeyHint: 'done', 'aria-describedby': 'pp-ranges-problem' });
      const marked = pages.map((p, i) => (p.marked ? i : -1)).filter((i) => i >= 0);
      if (marked.length && marked.length < pages.length) input.value = describeRanges(marked);
      const problem = h('p', { class: 'pp__problem', id: 'pp-ranges-problem', role: 'status' });
      const apply = () => {
        if (!input.value.trim()) return;
        if (!markRanges(input.value)) {
          problem.textContent = pages.length === 1 ? t('This PDF has one page.') : t('Use page numbers from 1 to {n}, for example 1-3, 7.', { n: pages.length });
          input.setAttribute('aria-invalid', 'true');
          return;
        }
        problem.textContent = '';
        input.removeAttribute('aria-invalid');
        render();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') apply();
      });
      return [h('label', { class: 'studio__slimlabel', for: 'pp-ranges', text: mode === 'delete' ? t('Pages to remove') : t('Pages') }), input, button(t('Select'), { kind: 'secondary', size: 'sm', onClick: apply }), problem];
    });
  }

  function everyLine() {
    slimLine('every', () => {
      const count = h('input', { class: 'pdfnumber studio__slimnumber', id: 'pp-every', type: 'number', min: '1', max: String(Math.max(1, pages.length)), step: '1', inputMode: 'numeric', 'aria-label': t('Pages in each file') });
      count.value = String(everyN);
      const unitOf = (k: number) => plural(k, 'page').replace(formatNumber(k), '').trim();
      const unit = h('span', { class: 'studio__slimunit', text: unitOf(everyN) });
      const makes = h('span', { class: 'studio__slimvalue', role: 'status', text: primaryState().label });
      count.addEventListener('input', () => {
        const typed = Math.floor(Number(count.value));
        if (!Number.isFinite(typed) || typed < 1) return;
        everyN = Math.min(Math.max(1, pages.length), typed);
        unit.textContent = unitOf(everyN);
        makes.textContent = primaryState().label;
        prepareSoon();
      });
      count.addEventListener('focus', () => count.select());
      count.addEventListener('blur', () => {
        count.value = String(everyN);
      });
      return [count, unit, makes];
    }, () => {
      const makes = pSlim.querySelector('.studio__slimvalue');
      if (makes) makes.textContent = primaryState().label;
    });
  }

  // ----- what the bar does -----
  /** Where new pages go: before the first picked page, or null for the end. */
  function beforePicked(): number | null {
    const at = pages.findIndex((p) => picked.has(p.key));
    return at < 0 ? null : at;
  }
  /** After the last picked page, or at the end. */
  function afterPicked(): number {
    let at = -1;
    pages.forEach((p, i) => {
      if (picked.has(p.key)) at = i;
    });
    return at < 0 ? pages.length : at + 1;
  }
  function addAt(position: number | null) {
    pendingAt = position;
    pMore.click();
  }
  function turnPicked(by: number) {
    for (const p of pages) if (picked.has(p.key) && p.index >= 0) p.turn = nextTurn(p.turn, by);
    render();
  }
  function deletePicked() {
    pages = pages.filter((p) => !picked.has(p.key));
    picked.clear();
    dropUnusedFiles();
    if (!pages.length) startAgain();
    else render();
  }
  /** Puts the picked pages, in their order, before the page at this position. */
  function placePicked(position: number) {
    const moved = pages.filter((p) => picked.has(p.key));
    const before = pages.slice(0, position).filter((p) => !picked.has(p.key)).length;
    const rest = pages.filter((p) => !picked.has(p.key));
    rest.splice(before, 0, ...moved);
    pages = rest;
    placing = false;
    render();
    focusLater(`.pp-card[data-key="${moved[0]?.key}"] .pagecard__main`);
  }
  function moveFile(by: number) {
    const i = files.findIndex((f) => f.id === pickedFile);
    const j = i + by;
    if (i < 0 || j < 0 || j >= files.length) return;
    [files[i], files[j]] = [files[j], files[i]];
    pages = files.flatMap((f) => pages.filter((p) => p.file === f.id));
    render();
  }
  function removeFile() {
    pages = pages.filter((p) => p.file !== pickedFile);
    pickedFile = '';
    dropUnusedFiles();
    if (!files.length) startAgain();
    else render();
  }

  /** Back: closes the editor. When something was changed, it asks first, in the bar. */
  function leave() {
    if (stateKey() === baseKey) return startAgain();
    sub = 'leave';
    paintPhone();
  }

  // ----- Save: one press saves -----
  /** True when the file can be made after every change without the phone slowing down. */
  function cheap(): boolean {
    const n = chosen().length;
    if (pictures) return n <= 8;
    if (mode === 'to-images') return n * (imageDpi / 150) ** 2 <= 8;
    return pages.length <= 300;
  }
  async function readyFile(made: Made): Promise<Ready> {
    if (made.kind === 'one') return { name: made.name, bytes: made.bytes, mime: 'application/pdf' };
    if (made.list.length === 1) return { name: made.list[0].name, bytes: made.list[0].bytes, mime: made.mime };
    const zip = await engine.call<{ bytes: Uint8Array }>('zip', { files: made.list });
    return { name: made.zipName, bytes: zip.bytes, mime: 'application/zip' };
  }
  /** Makes the file for the pages and settings as they are, unless it is made or being made already. */
  function prepare(): Promise<void> {
    const key = stateKey();
    if (prepared?.key === key) return Promise.resolve();
    if (job?.key === key) return job.promise;
    const earlier = job?.promise;
    const promise = (async () => {
      if (earlier) await earlier.catch(() => {});
      const made = await makeResult(() => {});
      const file = await readyFile(made);
      if (stateKey() !== key) return;
      prepared = { key, made, file };
      pSave.dataset.ready = 'true';
    })();
    const mine = { key, promise };
    job = mine;
    void promise.catch(() => {}).then(() => {
      if (job === mine) job = null;
    });
    return promise;
  }
  /** A moment after each change the file is made, so that a press on Save saves it inside the press. */
  function prepareSoon() {
    clearTimeout(prepareTimer);
    if (pShell.parentElement !== view) return;
    const key = stateKey();
    if (prepared && prepared.key !== key) prepared = null;
    pSave.dataset.ready = String(!!prepared);
    if (prepared || preparing || !primaryState().enabled || !cheap()) return;
    prepareTimer = setTimeout(() => void prepare().catch(() => {}), 700) as unknown as number;
  }
  /**
   * Save. Made already: it is saved inside this press, and the result says so. Not made yet: the bar says
   * "Preparing…", and the result then offers a bright Download. It is never saved after a wait, because a phone may
   * not count that as the tap and say nothing.
   */
  async function phoneSave() {
    if (preparing || busy) return;
    if (!primaryState().enabled) {
      nudge = true;
      sub = '';
      line = '';
      paintPhone();
      return;
    }
    const ready = prepared && prepared.key === stateKey() ? prepared : null;
    if (ready) {
      host.save(ready.file.name, ready.file.bytes, ready.file.mime);
      present(ready.made, true, ready.file);
      return;
    }
    preparing = true;
    clearTimeout(prepareTimer);
    paintPhone();
    try {
      await prepare();
    } catch (error) {
      preparing = false;
      problems = [messageOf(error)];
      render();
      return;
    }
    preparing = false;
    const made = prepared && prepared.key === stateKey() ? prepared : null;
    if (made) present(made.made, false, made.file);
    else render();
  }

  // ----- merge: one row for each file; a tap picks it -----
  function phoneFiles(): HTMLElement {
    return h(
      'ol',
      { class: 'pp-files', 'aria-label': t('Files, in the order they will be joined') },
      ...files.map((f, i) => {
        const on = f.id === pickedFile;
        const row = h(
          'button',
          { class: 'pp-file', type: 'button', 'aria-pressed': String(on), dataset: { file: f.id } },
          h('span', { class: 'pp-file__order', text: String(i + 1) }),
          icon('pdf', 22),
          h('span', { class: 'filerow__name pp-file__name', text: f.name }),
          h('span', { class: 'filerow__meta pp-file__meta', text: `${plural(f.pages, 'page')} · ${formatBytes(f.size)}` }),
        );
        row.addEventListener('click', () => {
          pickedFile = on ? '' : f.id;
          nudge = false;
          render();
          focusLater(`.pp-file[data-file="${f.id}"]`);
        });
        return h('li', { class: 'filerow pp-filerow' }, row);
      }),
    );
  }

  // ----- every other tool: the pages, three across; a tap picks, marks or turns one -----
  function phoneGrid(): HTMLElement {
    const picking = pickMode();
    const grid = h('ol', { class: `pagegrid pp-grid${placing ? ' has-slots is-placing' : ''}` });
    const several = files.length > 1 && !pictures;
    pages.forEach((p, position) => {
      const name = pageName(p, position);
      const img = h('img', { class: 'pagecard__img', alt: '', hidden: true, dataset: { turn: String(p.turn) } });
      img.draggable = false;
      const cached = thumbs.get(thumbKey(p));
      if (cached) {
        img.src = cached;
        img.hidden = false;
      }
      const face = h('span', { class: 'pagecard__face' }, p.index < 0 ? h('span', { class: 'pagecard__blank', text: t('Blank') }) : img);
      const badge = h('span', { class: 'pagecard__badge' });
      const labelText = pictures ? String(position + 1) : p.index < 0 ? t('Blank') : several ? `${letter(files.findIndex((f) => f.id === p.file))}${p.index + 1}` : String(p.index + 1);
      // The number is under the button, not in it: what is read out is the page's full name.
      const main = h('button', { class: 'pagecard__main', type: 'button' }, face, badge);
      const card = h('li', { class: 'pagecard pp-card', dataset: { key: String(p.key) } }, main, h('span', { class: 'pagecard__label', 'aria-hidden': 'true', text: labelText }));
      const update = () => {
        const on = picking ? picked.has(p.key) : marking && p.marked;
        card.classList.toggle('is-picked', picking && on);
        card.classList.toggle('is-marked', !picking && on);
        card.classList.toggle('is-turned', p.turn !== 0 && !(!picking && on));
        img.dataset.turn = String(p.turn);
        badge.replaceChildren(on ? icon(!picking && mode === 'delete' ? 'trash' : 'check-small', 14) : p.turn !== 0 ? icon('rotate-right', 14) : '');
        if (!picking && mode === 'rotate') {
          main.removeAttribute('aria-pressed');
          main.setAttribute('aria-label', t('{page}, turned {n} degrees. Press to turn it.', { page: name, n: p.turn }));
        } else {
          main.setAttribute('aria-pressed', String(on));
          main.setAttribute('aria-label', !picking && mode === 'delete' && on ? t('{page}, will be removed', { page: name }) : name);
        }
      };
      update();
      main.addEventListener('click', () => {
        if (placing) return;
        if (picking) {
          if (picked.has(p.key)) picked.delete(p.key);
          else picked.add(p.key);
        } else if (mode === 'rotate') p.turn = nextTurn(p.turn, turnBy);
        else p.marked = !p.marked;
        nudge = false;
        // Only this card and the bars change: the other pages stay as they are drawn.
        update();
        paintPhone();
        prepareSoon();
      });
      if (placing && !picked.has(p.key)) {
        const text = pictures ? t('Move them here, before picture {n}', { n: position + 1 }) : t('Move them here, before {page}', { page: name });
        card.prepend(h('button', { class: 'pagecard__slot', type: 'button', 'aria-label': text, title: text, dataset: { slot: String(position) }, onclick: () => placePicked(position) }, icon('place', 14)));
      }
      grid.append(card);
      if (p.index >= 0 && !cached) seen.observe(card);
    });
    if (placing) grid.append(h('li', { class: 'pagecard pagecard-end' }, h('button', { class: 'pagecard__endslot', type: 'button', onclick: () => placePicked(pages.length) }, icon('place', 18), h('span', { text: t('Move to the end') }))));
    return grid;
  }

  view.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || busy) return;
    if (placing) {
      placing = false;
      render();
    } else if (moving) cancelMove();
    else if (insertAt !== null) {
      insertAt = null;
      render();
    }
  });

  const fits = (f: File) => kinds.some((k) => (f.type && f.type === k.mime) || k.ext.some((ext) => f.name.toLowerCase().endsWith(`.${ext}`)));
  host.onFiles((list) => addFiles(list.filter(fits), list.filter((f) => !fits(f))));
  render();
}
