// SPDX-License-Identifier: AGPL-3.0-or-later
// The PDF work shared by every UseThisKit PDF tool. It wraps MuPDF
// (AGPL-3.0-or-later, https://mupdf.com), chosen by test: see docs/ARCHITECTURE.md#the-pdf-engine.
// It has no screen code and no browser file features, so the same functions
// run in a tool's worker and in Node tests.

import { ToolError } from '@usethiskit/tool-sdk/protocol';
import { t } from '@usethiskit/tool-sdk/i18n';
import { pictureSetting } from './compress-steps.ts';
import { canDrawAsText } from './edit-text.ts';
import { COLOUR, STRENGTH, planWatermark, turnAbout, type WatermarkColour, type WatermarkLook, type WatermarkStrength } from './watermark-place.ts';

type Mu = typeof import('mupdf');
type MuPdf = import('mupdf').PDFDocument;
type MuBuffer = import('mupdf').Buffer;
type MuObject = import('mupdf').PDFObject;
type MuGraftMap = ReturnType<MuPdf['newGraftMap']>;

/** A file the person opened. The bytes are kept once, so a clean copy can be made at no cost. */
interface OpenFile {
  doc: MuPdf;
  buffer: MuBuffer;
  password?: string;
}

let mu: Mu | null = null;
let loading: Promise<Mu> | null = null;
/** Everything MuPDF prints. A "repairing" line is how we learn a file was damaged. */
const engineLog: string[] = [];
const open = new Map<string, OpenFile>();

/**
 * Loads MuPDF once. In a browser the WebAssembly bytes are handed in, because
 * a sealed tool frame may not fetch anything. In Node, MuPDF finds its own file.
 */
export function loadEngine(wasm?: ArrayBuffer): Promise<Mu> {
  if (!loading) {
    const settings: Record<string, unknown> = {
      printErr: (line: unknown) => {
        if (engineLog.length > 400) engineLog.splice(0, 200);
        engineLog.push(String(line));
      },
    };
    if (wasm) settings.wasmBinary = wasm;
    (globalThis as Record<string, unknown>)['$libmupdf_wasm_Module'] = settings;
    loading = import('mupdf').then((module) => {
      mu = module;
      return module;
    });
  }
  return loading;
}

const engine = (): Mu => {
  if (!mu) throw new ToolError('engine-not-ready', t('The PDF engine is still loading. Try again in a moment.'));
  return mu;
};

const fileOf = (id: string): OpenFile => {
  const entry = open.get(id);
  if (!entry) throw new ToolError('missing-file', t('That file is no longer open. Add it again.'));
  return entry;
};
const docOf = (id: string): MuPdf => fileOf(id).doc;

/**
 * A second, untouched copy of an open file. It shares the bytes already in
 * memory, so making one is cheap. Changes made to it never show in the file
 * the person is looking at. The caller must destroy it.
 */
function freshCopy(id: string): MuPdf {
  const entry = fileOf(id);
  const copy = engine().Document.openDocument(entry.buffer, 'application/pdf').asPDF();
  if (!copy) throw new ToolError('not-a-pdf', t('This file is not a PDF, or it is too damaged to open.'));
  if (copy.needsPassword() && !copy.authenticatePassword(entry.password ?? '')) {
    copy.destroy();
    throw new ToolError('wrong-password', t('That password did not open the file. Check it and try again.'));
  }
  return copy;
}

export interface PdfInfo {
  /** Number of pages. 0 while a password is still needed. */
  pages: number;
  /** True when the file needs a password that has not been given yet. */
  needsPassword: boolean;
  /** True when the file was damaged and MuPDF had to rebuild its structure. */
  repaired: boolean;
}

/** Opens a PDF and keeps it in memory under `id`. */
export function openPdf(id: string, bytes: Uint8Array, password?: string): PdfInfo {
  const m = engine();
  const mark = engineLog.length;
  let doc: MuPdf | null = null;
  let buffer: MuBuffer | null = null;
  const drop = () => {
    try {
      doc?.destroy();
      buffer?.destroy();
    } catch {
      /* already gone */
    }
  };
  try {
    buffer = new m.Buffer(bytes);
    const any = m.Document.openDocument(buffer, 'application/pdf');
    doc = any.asPDF();
    if (!doc) {
      any.destroy();
      throw new Error('not a PDF');
    }
    if (doc.needsPassword()) {
      if (password === undefined) {
        drop();
        return { pages: 0, needsPassword: true, repaired: false };
      }
      if (!doc.authenticatePassword(password)) {
        drop();
        throw new ToolError('wrong-password', t('That password did not open the file. Check it and try again.'));
      }
    }
    const pages = doc.countPages();
    if (pages < 1) throw new Error('no pages');
    // Loading the first page proves the page tree is usable, not just countable.
    doc.loadPage(0).destroy();
    closePdf(id);
    open.set(id, { doc, buffer, password });
    return { pages, needsPassword: false, repaired: doc.wasRepaired() || engineLog.slice(mark).some((line) => /repair/i.test(line)) };
  } catch (error) {
    if (error instanceof ToolError) throw error;
    drop();
    throw new ToolError('not-a-pdf', bytes.length === 0 ? t('This file is empty.') : t('This file is not a PDF, or it is too damaged to open.'));
  }
}

export function closePdf(id: string): void {
  const entry = open.get(id);
  if (entry) {
    open.delete(id);
    entry.doc.destroy();
    entry.buffer.destroy();
  }
}

export function closeAll(): void {
  for (const id of [...open.keys()]) closePdf(id);
}

export interface Thumbnail {
  /** JPEG bytes. */
  bytes: Uint8Array;
  width: number;
  height: number;
}

/** Draws one page as a small JPEG, about `width` pixels wide. `page` counts from 0. `quality` is the JPEG quality, 1 to 100. */
export function thumbnail(id: string, page: number, width: number, quality = 74): Thumbnail {
  const m = engine();
  const p = docOf(id).loadPage(page);
  try {
    const [x0, y0, x1, y1] = p.getBounds();
    const scale = Math.max(0.05, Math.min(width / Math.max(1, x1 - x0), (width * 1.8) / Math.max(1, y1 - y0)));
    const pix = p.toPixmap(m.Matrix.scale(scale, scale), m.ColorSpace.DeviceRGB, false, true);
    try {
      return { bytes: pix.asJPEG(Math.max(1, Math.min(100, Math.round(quality))), false).slice(), width: pix.getWidth(), height: pix.getHeight() };
    } finally {
      pix.destroy();
    }
  } finally {
    p.destroy();
  }
}

/** The most dots one part may hold: about a large computer screen at twice its size. Keeps phones within their memory. */
export const PART_LIMIT = 4_200_000;
/** The finest a page is drawn: 8 dots for each of its points, which is 576 dots per inch. */
const PART_MAX_SCALE = 8;

/**
 * One rectangle of a page, drawn as it looks when the whole page is `width` dots wide, as a JPEG.
 * For looking closely: only the part on screen is drawn, so it stays sharp at any zoom without
 * drawing the whole page at that size. `x`, `y`, `w` and `h` are in dots of that whole-page size;
 * the rectangle is cut to the page, and to PART_LIMIT dots.
 */
export function pagePart(id: string, page: number, width: number, x: number, y: number, w: number, h: number, quality = 90): Thumbnail & { x: number; y: number } {
  const m = engine();
  const p = docOf(id).loadPage(page);
  try {
    const [x0, y0, x1, y1] = p.getBounds();
    const scale = Math.max(0.05, Math.min(PART_MAX_SCALE, width / Math.max(1, x1 - x0)));
    const fullW = Math.ceil((x1 - x0) * scale);
    const fullH = Math.ceil((y1 - y0) * scale);
    const left = Math.max(0, Math.min(fullW - 1, Math.floor(x)));
    const top = Math.max(0, Math.min(fullH - 1, Math.floor(y)));
    let right = Math.max(left + 1, Math.min(fullW, Math.ceil(x + w)));
    let bottom = Math.max(top + 1, Math.min(fullH, Math.ceil(y + h)));
    // Too many dots: the rectangle keeps its middle and loses its edges.
    const over = ((right - left) * (bottom - top)) / PART_LIMIT;
    if (over > 1) {
      const keep = 1 / Math.sqrt(over);
      const cw = Math.floor((right - left) * keep);
      const ch = Math.floor((bottom - top) * keep);
      const cx = Math.floor((left + right - cw) / 2);
      const cy = Math.floor((top + bottom - ch) / 2);
      right = cx + cw;
      bottom = cy + ch;
      return part(cx, cy, right, bottom);
    }
    return part(left, top, right, bottom);

    function part(l: number, t: number, r: number, b: number) {
      const pix = new m.Pixmap(m.ColorSpace.DeviceRGB, [l, t, r, b], false);
      try {
        pix.clear(255);
        const device = new m.DrawDevice(m.Matrix.concat(m.Matrix.translate(-x0, -y0), m.Matrix.scale(scale, scale)), pix);
        try {
          p.run(device, m.Matrix.identity);
          device.close();
        } finally {
          device.destroy();
        }
        return { bytes: pix.asJPEG(Math.max(1, Math.min(100, Math.round(quality))), false).slice(), width: r - l, height: b - t, x: l, y: t };
      } finally {
        pix.destroy();
      }
    }
  } finally {
    p.destroy();
  }
}

export type Turn = 0 | 90 | 180 | 270;

/**
 * One page of the result: a page from an open file, optionally turned, or a blank page.
 * A blank page can copy its size from another page with `like`.
 */
export type PagePick = { doc: string; page: number; turn?: Turn } | { blank: true; width: number; height: number; like?: { doc: string; page: number } };

const turnPage = (page: MuObject, turn: Turn) => {
  const current = page.getInheritable('Rotate');
  const base = current && !current.isNull() ? current.asNumber() : 0;
  page.put('Rotate', (((base + turn) % 360) + 360) % 360);
};

const blankSize = (pick: { width: number; height: number; like?: { doc: string; page: number } }): [number, number] => {
  let { width, height } = pick;
  const like = pick.like;
  if (like && open.has(like.doc) && like.page >= 0 && like.page < docOf(like.doc).countPages()) ({ width, height } = pageBox(like.doc, like.page));
  return [Math.max(72, width), Math.max(72, height)];
};

function saveNew(doc: MuPdf): Uint8Array {
  // garbage: leave out everything the new file no longer uses, so removed pages are really gone.
  // encrypt=none: the result has no password, whatever the source had.
  const buffer = doc.saveToBuffer('garbage=compact,compress,encrypt=none');
  try {
    return buffer.asUint8Array().slice();
  } finally {
    buffer.destroy();
  }
}

/**
 * Builds a new PDF from the listed pages, in order. This one function is the
 * whole of merge, reorder, remove, extract, rotate and insert.
 *
 * When every page comes from one file, the result is an edited copy of that
 * file, so notes, links, form fields and bookmarks are kept. When pages come
 * from several files they are copied into a new file: notes and web links are
 * kept, filled-in form fields become part of the page, bookmarks are dropped.
 */
export function assemble(picks: PagePick[], onProgress?: (fraction: number) => void): Uint8Array {
  if (picks.length === 0) throw new ToolError('no-pages', t('There are no pages to put in the new PDF.'));
  const sources = new Set<string>();
  const used = new Set<string>();
  let repeated = false;
  for (const pick of picks) {
    if ('blank' in pick) continue;
    const src = docOf(pick.doc);
    if (!Number.isInteger(pick.page) || pick.page < 0 || pick.page >= src.countPages()) throw new ToolError('bad-page', t('One of the chosen pages does not exist in its file.'));
    const key = `${pick.doc}:${pick.page}`;
    if (used.has(key)) repeated = true;
    used.add(key);
    sources.add(pick.doc);
  }
  return sources.size === 1 && !repeated ? editCopy([...sources][0], picks, onProgress) : copyPages(picks, onProgress);
}

/**
 * Document-wide settings MuPDF drops when it rearranges pages, and which are safe
 * to put back because none of them can point at a page. Settings that can
 * (the opening page, page labels, reading-order tags) are left out on purpose:
 * putting them back could keep a removed page inside the saved file.
 */
const SETTINGS_KEPT = ['Lang', 'PageMode', 'PageLayout', 'ViewerPreferences', 'Metadata', 'OutputIntents', 'Version', 'Extensions'];

/**
 * Puts the list of form fields back after pages were rearranged, without any
 * field whose box was on a removed page. Such a field still points at its old
 * page, and would keep that page's content inside the saved file.
 */
function restoreForm(doc: MuPdf, root: MuObject, form: MuObject): void {
  if (form.isNull() || !form.isDictionary()) return;
  const fields = form.get('Fields');
  if (!fields.isArray()) return;
  // Every field that still has a box on a kept page, and the groups those fields belong to.
  const alive = new Set<number>();
  const total = doc.countPages();
  for (let i = 0; i < total; i++) {
    const notes = doc.findPage(i).get('Annots');
    if (!notes.isArray()) continue;
    for (let k = 0; k < notes.length; k++) {
      let node = notes.get(k);
      if (!node.isDictionary()) continue;
      const kind = node.get('Subtype');
      if (!kind.isName() || kind.asName() !== 'Widget') continue;
      for (let depth = 0; depth < 32 && node.isIndirect() && !alive.has(node.asIndirect()); depth++) {
        alive.add(node.asIndirect());
        node = node.get('Parent');
      }
    }
  }
  const prune = (list: MuObject, depth: number): number => {
    for (let k = list.length - 1; k >= 0; k--) {
      const item = list.get(k);
      if (!item.isIndirect() || !alive.has(item.asIndirect())) {
        list.delete(k);
        continue;
      }
      const kids = item.get('Kids');
      if (kids.isArray() && depth < 32) prune(kids, depth + 1);
    }
    return list.length;
  };
  if (prune(fields, 0) === 0) return;
  // These two list fields by reference and are not needed to fill the form in.
  form.delete('CO');
  form.delete('XFA');
  root.put('AcroForm', form);
}

/** One source file: rearrange a copy of it. Everything on the kept pages survives. */
function editCopy(id: string, picks: PagePick[], onProgress?: (fraction: number) => void): Uint8Array {
  const copy = freshCopy(id);
  try {
    const total = copy.countPages();
    let added = 0;
    const order = picks.map((pick) => {
      if (!('blank' in pick)) return pick.page;
      const [w, h] = blankSize(pick);
      copy.insertPage(-1, copy.addPage([0, 0, w, h], 0, copy.addObject({}), ''));
      return total + added++;
    });
    onProgress?.(0.3);
    const untouched = added === 0 && order.length === total && order.every((page, i) => page === i);
    if (!untouched) {
      const before = copy.getTrailer().get('Root');
      const settings = SETTINGS_KEPT.map((key) => [key, before.get(key)] as const).filter(([, value]) => !value.isNull());
      const form = before.get('AcroForm');
      copy.rearrangePages(order);
      const root = copy.getTrailer().get('Root');
      for (const [key, value] of settings) if (root.get(key).isNull()) root.put(key, value);
      restoreForm(copy, root, form);
    }
    picks.forEach((pick, i) => {
      if (!('blank' in pick) && pick.turn) turnPage(copy.findPage(i), pick.turn);
    });
    onProgress?.(0.6);
    return saveNew(copy);
  } finally {
    copy.destroy();
  }
}

/** Keys of a note that point back into the old file. Copying them would drag the whole old file along. */
const NOTE_SKIP = new Set(['P', 'Parent', 'Popup', 'IRT', 'Dest', 'AA', 'StructParent']);

/** Copies the notes of one page (highlights, comments, stamps, web links). Returns true if the page has links to other pages. */
function copyNotes(src: MuPdf, srcPage: number, out: MuPdf, outPage: number, map: MuGraftMap): boolean {
  const notes = src.findPage(srcPage).get('Annots');
  if (!notes.isArray() || notes.length === 0) return false;
  const target = out.findPage(outPage);
  let list: MuObject | null = null;
  let innerLinks = false;
  for (let k = 0; k < notes.length; k++) {
    try {
      const note = notes.get(k);
      if (!note.isDictionary()) continue;
      const kind = note.get('Subtype');
      const subtype = kind.isName() ? kind.asName() : '';
      // Form fields were already drawn onto the page. A pop-up is only the window of another note.
      if (subtype === 'Widget' || subtype === 'Popup') continue;
      const action = note.get('A');
      const web = action.isDictionary() && action.get('S').isName() && action.get('S').asName() === 'URI';
      if (subtype === 'Link' && !web) {
        innerLinks = true;
        continue;
      }
      const copy = out.newDictionary();
      note.forEach((value, key) => {
        const name = String(key);
        if (NOTE_SKIP.has(name) || (name === 'A' && !web)) return;
        copy.put(name, map.graftObject(value));
      });
      copy.put('P', target);
      if (!list) list = out.newArray();
      list.push(out.addObject(copy));
    } catch {
      /* one unreadable note must not stop the page from being copied */
    }
  }
  if (list) target.put('Annots', list);
  return innerLinks;
}

/** Re-creates links that jump to another page, when that page is also in the new file. */
function copyInnerLinks(src: MuPdf, srcPage: number, out: MuPdf, outPage: number, find: (page: number) => number | undefined): void {
  const from = src.loadPage(srcPage);
  const to = out.loadPage(outPage);
  try {
    for (const link of from.getLinks()) {
      try {
        if (link.isExternal()) continue;
        const dest = src.resolveLinkDestination(link);
        const page = find(dest.page);
        if (page === undefined) continue;
        to.createLink(link.getBounds(), out.formatLinkURI({ ...dest, page }));
      } catch {
        /* a link that cannot be resolved is left out */
      }
    }
  } finally {
    from.destroy();
    to.destroy();
  }
}

const hasFormFields = (doc: MuPdf): boolean => {
  const fields = doc.getTrailer().get('Root', 'AcroForm', 'Fields');
  return fields.isArray() && fields.length > 0;
};

/** Several source files: copy the chosen pages into a new file. */
function copyPages(picks: PagePick[], onProgress?: (fraction: number) => void): Uint8Array {
  const m = engine();
  const out = new m.PDFDocument();
  // One graft map per source file, so fonts and images shared by its pages are copied once.
  const maps = new Map<string, MuGraftMap>();
  const copies = new Map<string, MuPdf>();
  /** Where each source page went, for links that jump between pages. */
  const placed = new Map<string, number>();
  const withInnerLinks: { doc: string; page: number; index: number }[] = [];
  try {
    picks.forEach((pick, i) => {
      if ('blank' in pick) {
        const [w, h] = blankSize(pick);
        out.insertPage(-1, out.addPage([0, 0, w, h], 0, out.addObject({}), ''));
      } else {
        let src = copies.get(pick.doc);
        if (!src) {
          src = freshCopy(pick.doc);
          copies.set(pick.doc, src);
          // Two files can have fields with the same name, so fields cannot stay fillable.
          // Drawing them onto the page keeps what was typed into them visible.
          if (hasFormFields(src)) {
            try {
              src.bake(false, true);
            } catch {
              /* the pages are still copied, without their form fields */
            }
          }
        }
        let map = maps.get(pick.doc);
        if (!map) {
          map = out.newGraftMap();
          maps.set(pick.doc, map);
        }
        map.graftPage(-1, src, pick.page);
        const key = `${pick.doc}:${pick.page}`;
        if (!placed.has(key)) placed.set(key, i);
        if (copyNotes(src, pick.page, out, i, map)) withInnerLinks.push({ doc: pick.doc, page: pick.page, index: i });
      }
      if (onProgress && (i % 8 === 0 || i === picks.length - 1)) onProgress(((i + 1) / picks.length) * 0.9);
    });
    for (const item of withInnerLinks) copyInnerLinks(copies.get(item.doc)!, item.page, out, item.index, (page) => placed.get(`${item.doc}:${page}`));
    // Turns come last: a link's place is measured on the page as it was.
    picks.forEach((pick, i) => {
      if (!('blank' in pick) && pick.turn) turnPage(out.findPage(i), pick.turn);
    });
    return saveNew(out);
  } finally {
    for (const map of maps.values()) map.destroy();
    for (const copy of copies.values()) copy.destroy();
    out.destroy();
  }
}

export interface RenderOptions {
  /** Dots per inch. 72 is the PDF's own size, 150 is good for screens, 300 for print. */
  dpi: number;
  format: 'jpeg' | 'png';
  /** JPEG quality, 1 to 100. */
  quality: number;
}

/** Draws one page as a full-size picture. `turn` turns it clockwise by 90, 180 or 270 degrees first. */
export function renderPage(id: string, page: number, options: RenderOptions, turn = 0): Thumbnail {
  const m = engine();
  const p = docOf(id).loadPage(page);
  try {
    const [x0, y0, x1, y1] = p.getBounds();
    let scale = Math.max(0.1, Math.min(8, options.dpi / 72));
    // Phones cap the size of a picture. Stay under 40 megapixels.
    const pixels = (x1 - x0) * (y1 - y0) * scale * scale;
    if (pixels > 40_000_000) scale *= Math.sqrt(40_000_000 / pixels);
    const quarter = ((Math.round(turn / 90) % 4) + 4) % 4;
    const matrix = quarter ? m.Matrix.concat(m.Matrix.scale(scale, scale), m.Matrix.rotate(quarter * 90)) : m.Matrix.scale(scale, scale);
    const pix = p.toPixmap(matrix, m.ColorSpace.DeviceRGB, false, true);
    try {
      const bytes = options.format === 'png' ? pix.asPNG() : pix.asJPEG(Math.max(1, Math.min(100, Math.round(options.quality))), false);
      return { bytes: bytes.slice(), width: pix.getWidth(), height: pix.getHeight() };
    } finally {
      pix.destroy();
    }
  } finally {
    p.destroy();
  }
}

/** Reads the turn a camera stored in a JPEG, so photos come out the right way up. */
export function jpegTurn(bytes: Uint8Array): Turn {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 0;
  let i = 2;
  while (i + 4 < bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    const size = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker === 0xe1 && bytes[i + 4] === 0x45 && bytes[i + 5] === 0x78 && bytes[i + 6] === 0x69 && bytes[i + 7] === 0x66) {
      const tiff = i + 10;
      const little = bytes[tiff] === 0x49;
      const u16 = (o: number) => (little ? bytes[o] | (bytes[o + 1] << 8) : (bytes[o] << 8) | bytes[o + 1]);
      const u32 = (o: number) => (little ? bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24) : (bytes[o] << 24) | (bytes[o + 1] << 16) | (bytes[o + 2] << 8) | bytes[o + 3]) >>> 0;
      const dir = tiff + u32(tiff + 4);
      if (dir + 2 > bytes.length) return 0;
      const count = u16(dir);
      for (let k = 0; k < count; k++) {
        const entry = dir + 2 + k * 12;
        if (entry + 12 > bytes.length) return 0;
        if (u16(entry) === 0x0112) {
          const value = u16(entry + 8);
          return value === 3 || value === 4 ? 180 : value === 6 || value === 5 ? 90 : value === 8 || value === 7 ? 270 : 0;
        }
      }
      return 0;
    }
    if (marker === 0xda || size < 2) break;
    i += 2 + size;
  }
  return 0;
}

export interface ImagePageOptions {
  /** "image" makes each page the size of its picture. The others are paper sizes in points. */
  paper: 'image' | 'a4' | 'letter';
  /** White space around the picture, in points. Ignored for "image". */
  margin: number;
  /** An extra turn for each picture, chosen by the person. Added to the turn the camera stored. */
  turns?: Turn[];
}

const PAPER: Record<'a4' | 'letter', [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

/** Makes a PDF with one picture per page. */
export function imagesToPdf(images: Uint8Array[], options: ImagePageOptions, onProgress?: (fraction: number) => void): Uint8Array {
  const m = engine();
  if (images.length === 0) throw new ToolError('no-images', t('Add at least one picture.'));
  const out = new m.PDFDocument();
  try {
    images.forEach((bytes, i) => {
      let image;
      try {
        image = new m.Image(bytes);
      } catch {
        throw new ToolError('bad-image', t('Picture {n} could not be read. UseThisKit takes JPG and PNG pictures.', { n: i + 1 }));
      }
      try {
        const turn = ((jpegTurn(bytes) + (options.turns?.[i] ?? 0)) % 360) as Turn;
        const sideways = turn === 90 || turn === 270;
        const w = image.getWidth();
        const h = image.getHeight();
        const dpiX = image.getXResolution() || 72;
        const dpiY = image.getYResolution() || 72;
        // The picture's size in points, before any turn.
        let iw = (w * 72) / (dpiX > 30 ? dpiX : 72);
        let ih = (h * 72) / (dpiY > 30 ? dpiY : 72);
        // Very large pictures at 72 dpi make absurd pages. Cap the longer side at 14 inches.
        const cap = 1008 / Math.max(iw, ih);
        if (options.paper === 'image' && cap < 1) {
          iw *= cap;
          ih *= cap;
        }
        const shownW = sideways ? ih : iw;
        const shownH = sideways ? iw : ih;
        let pageW = shownW;
        let pageH = shownH;
        let drawW = shownW;
        let drawH = shownH;
        if (options.paper !== 'image') {
          const [pw, ph] = PAPER[options.paper];
          const landscape = shownW > shownH;
          pageW = landscape ? ph : pw;
          pageH = landscape ? pw : ph;
          const margin = Math.max(0, Math.min(options.margin, Math.min(pageW, pageH) / 3));
          const fit = Math.min((pageW - 2 * margin) / shownW, (pageH - 2 * margin) / shownH);
          drawW = shownW * fit;
          drawH = shownH * fit;
        }
        // The page is laid out unturned and then turned as a whole, which keeps the maths simple.
        const baseW = sideways ? pageH : pageW;
        const baseH = sideways ? pageW : pageH;
        const bw = sideways ? drawH : drawW;
        const bh = sideways ? drawW : drawH;
        const x = (baseW - bw) / 2;
        const y = (baseH - bh) / 2;
        const resources = out.addObject({ XObject: { Im0: out.addImage(image) } });
        const contents = `q ${bw.toFixed(3)} 0 0 ${bh.toFixed(3)} ${x.toFixed(3)} ${y.toFixed(3)} cm /Im0 Do Q`;
        out.insertPage(-1, out.addPage([0, 0, baseW, baseH], turn, resources, contents));
      } finally {
        image.destroy();
      }
      onProgress?.((i + 1) / images.length);
    });
    const buffer = out.saveToBuffer('compress');
    try {
      return buffer.asUint8Array().slice();
    } finally {
      buffer.destroy();
    }
  } finally {
    out.destroy();
  }
}

/** The text of one page, for tests and for future text tools. */
export function pageText(id: string, page: number): string {
  const p = docOf(id).loadPage(page);
  try {
    const st = p.toStructuredText('preserve-whitespace');
    try {
      return st.asText().trim();
    } finally {
      st.destroy();
    }
  } finally {
    p.destroy();
  }
}

/** Width, height and turn of one page as a reader would see it, in points. */
export function pageBox(id: string, page: number): { width: number; height: number } {
  const p = docOf(id).loadPage(page);
  try {
    const [x0, y0, x1, y1] = p.getBounds();
    return { width: Math.round((x1 - x0) * 100) / 100, height: Math.round((y1 - y0) * 100) / 100 };
  } finally {
    p.destroy();
  }
}

// ---------- redaction ----------

/** A part of a page to remove. The numbers are fractions of the page as a reader sees it: 0 is the left or top edge, 1 the right or bottom. */
export interface RedactMark {
  /** Counts from 0. */
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** True for an oval that just fits inside the box given. */
  oval?: boolean;
}

export interface RedactReport {
  bytes: Uint8Array;
  /** Pages that had at least one part removed. */
  pages: number;
  /** Parts removed. */
  marks: number;
  /** Letters and digits that were under the parts. */
  letters: number;
  /** Notes, links and form boxes that touched a part, and were removed with it. */
  notes: number;
  links: number;
  fields: number;
}

type Rect4 = [number, number, number, number];
const touches = (a: Rect4, b: Rect4) => a[0] < b[2] - 0.01 && a[2] > b[0] + 0.01 && a[1] < b[3] - 0.01 && a[3] > b[1] + 0.01;
const holds = (r: Rect4, x: number, y: number) => x > r[0] && x < r[2] && y > r[1] && y < r[3];

/** The box around every visible letter on a page. */
function letterBoxes(page: import('mupdf').PDFPage): Rect4[] {
  const list: Rect4[] = [];
  const st = page.toStructuredText('preserve-whitespace');
  try {
    st.walk({
      onChar(c, _origin, _font, _size, q) {
        if (c.trim() === '') return;
        list.push([Math.min(q[0], q[2], q[4], q[6]), Math.min(q[1], q[3], q[5], q[7]), Math.max(q[0], q[2], q[4], q[6]), Math.max(q[1], q[3], q[5], q[7])]);
      },
    });
  } finally {
    st.destroy();
  }
  return list;
}

/** How many letters still have their middle under one of the parts. */
const lettersUnder = (page: import('mupdf').PDFPage, rects: Rect4[]) => letterBoxes(page).filter((c) => rects.some((r) => holds(r, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2))).length;

/**
 * An oval as a pile of thin strips that together cover all of it, and a little more at the rim.
 * Redaction works on rectangles, so this is how a round part is removed.
 */
export function ovalStrips(r: Rect4, count = 28): Rect4[] {
  const cx = (r[0] + r[2]) / 2;
  const cy = (r[1] + r[3]) / 2;
  const a = (r[2] - r[0]) / 2;
  const b = (r[3] - r[1]) / 2;
  const step = (r[3] - r[1]) / count;
  const out: Rect4[] = [];
  for (let i = 0; i < count; i++) {
    const y0 = r[1] + i * step;
    const y1 = y0 + step;
    // The oval is widest, within this strip, at the height nearest its middle.
    const t = (Math.min(Math.max(cy, y0), y1) - cy) / b;
    const half = a * Math.sqrt(Math.max(0, 1 - t * t));
    if (half < 0.5) continue;
    // Each strip reaches a little into the next, so no hairline is left between them.
    out.push([cx - half, y0, cx + half, Math.min(r[3], y1 + 0.4)]);
  }
  return out;
}

const notClean = () => new ToolError('not-clean', t('One of the covered parts could not be removed for certain, so no file was made. Nothing was saved. Try a larger box, or cover that part of the page as a picture.'));

/**
 * Removes what is under the marked parts of a PDF's pages, and draws a black box where each was.
 *
 * The text, and the part of any picture, under a mark is taken out of the page itself.
 * A letter that a mark only touches is removed whole. Notes, links and form boxes that
 * touch a mark are removed with it. The result is saved without the old page contents,
 * then opened again and checked: if any letter is still under a mark, this throws and
 * no file is returned.
 *
 * It does not look anywhere else. The same words in a bookmark, in the document's
 * title, on another page or in an attached file are not touched.
 */
export function redact(id: string, marks: RedactMark[], onProgress?: (fraction: number) => void): RedactReport {
  const m = engine();
  const copy = freshCopy(id);
  try {
    const total = copy.countPages();
    const byPage = new Map<number, RedactMark[]>();
    for (const mark of marks) {
      if (!Number.isInteger(mark.page) || mark.page < 0 || mark.page >= total) throw new ToolError('bad-page', t('One of the covered parts is on a page that does not exist.'));
      if (![mark.x, mark.y, mark.w, mark.h].every(Number.isFinite)) continue;
      byPage.set(mark.page, [...(byPage.get(mark.page) ?? []), mark]);
    }
    const done = new Map<number, Rect4[]>();
    const report = { pages: 0, marks: 0, letters: 0, notes: 0, links: 0, fields: 0 };
    let step = 0;
    for (const [index, list] of byPage) {
      const page = copy.loadPage(index) as import('mupdf').PDFPage;
      try {
        const [x0, y0, x1, y1] = page.getBounds();
        const rects: Rect4[] = [];
        let made = 0;
        for (const mark of list) {
          const ax = x0 + Math.min(mark.x, mark.x + mark.w) * (x1 - x0);
          const ay = y0 + Math.min(mark.y, mark.y + mark.h) * (y1 - y0);
          const r: Rect4 = [Math.max(x0, ax), Math.max(y0, ay), Math.min(x1, ax + Math.abs(mark.w) * (x1 - x0)), Math.min(y1, ay + Math.abs(mark.h) * (y1 - y0))];
          if (r[2] - r[0] < 1 || r[3] - r[1] < 1) continue;
          made++;
          if (mark.oval) rects.push(...ovalStrips(r));
          else rects.push(r);
        }
        if (!rects.length) continue;
        // A letter that a mark touches goes whole: the mark grows to hold it. MuPDF alone would
        // keep a letter whose middle is outside the mark, readable under the black box.
        const letters = letterBoxes(page);
        const grown = rects.map((r): Rect4 => {
          const g: Rect4 = [...r];
          for (const c of letters) {
            if (!touches(r, c)) continue;
            g[0] = Math.min(g[0], c[0]);
            g[1] = Math.min(g[1], c[1]);
            g[2] = Math.max(g[2], c[2]);
            g[3] = Math.max(g[3], c[3]);
          }
          return g;
        });
        report.letters += lettersUnder(page, grown);
        // The list is read again after each removal: removing one entry makes the others in an old list unreliable.
        const under = (thing: { getBounds(): number[] }) => {
          try {
            const box = thing.getBounds() as Rect4;
            return grown.some((r) => touches(r, box));
          } catch {
            // MuPDF's list can still name an entry that was just removed. It has no place on the page any more.
            return false;
          }
        };
        for (let guard = 0; guard < 10000; guard++) {
          const note = page.getAnnotations().find(under);
          if (!note) break;
          page.deleteAnnotation(note);
          report.notes++;
        }
        for (let guard = 0; guard < 10000; guard++) {
          const field = page.getWidgets().find(under);
          if (!field) break;
          page.deleteAnnotation(field);
          report.fields++;
        }
        for (let guard = 0; guard < 10000; guard++) {
          const link = page.getLinks().find(under);
          if (!link) break;
          page.deleteLink(link);
          report.links++;
        }
        if (page.getAnnotations().some(under) || page.getWidgets().some(under) || page.getLinks().some(under)) throw notClean();
        for (const r of grown) page.createAnnotation('Redact').setRect(r);
        page.applyRedactions(true, m.PDFPage.REDACT_IMAGE_PIXELS, m.PDFPage.REDACT_LINE_ART_REMOVE_IF_COVERED, m.PDFPage.REDACT_TEXT_REMOVE);
        if (lettersUnder(page, grown) > 0) throw notClean();
        done.set(index, grown);
        report.pages++;
        report.marks += made;
      } finally {
        page.destroy();
      }
      onProgress?.((++step / byPage.size) * 0.7);
    }
    if (!report.marks) throw new ToolError('no-marks', t('Nothing is covered yet. Cover the parts to remove first.'));
    if (report.fields) {
      // A removed form box leaves its field, and what was typed into it, in the form's list. Take those out too.
      const root = copy.getTrailer().get('Root');
      restoreForm(copy, root, root.get('AcroForm'));
    }
    const bytes = saveNew(copy);
    onProgress?.(0.85);
    // The check that counts: open the saved file as a stranger would, and look under every mark again.
    const again = m.Document.openDocument(bytes, 'application/pdf').asPDF();
    if (!again) throw notClean();
    try {
      if (again.countPages() !== total) throw notClean();
      for (const [index, rects] of done) {
        const page = again.loadPage(index) as import('mupdf').PDFPage;
        try {
          if (lettersUnder(page, rects) > 0) throw notClean();
          // In the saved file the lists are fresh, so a note, link or form box that is still under a mark shows here.
          const left = [...page.getAnnotations(), ...page.getWidgets(), ...page.getLinks()];
          if (left.some((thing) => rects.some((r) => touches(r, thing.getBounds() as Rect4)))) throw notClean();
        } finally {
          page.destroy();
        }
      }
    } finally {
      again.destroy();
    }
    onProgress?.(1);
    return { bytes, ...report };
  } finally {
    copy.destroy();
  }
}

// ---------- hidden details ----------

/** What a PDF says about itself outside its pages. */
export interface PdfDetails {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  /** The program the document was written in, and the one that made the PDF. */
  creator: string;
  producer: string;
  created: string;
  modified: string;
  /** True when the file carries a second, longer description of itself (XMP). */
  description: boolean;
  /** Names of the files attached inside the PDF. */
  attachments: string[];
  /** Pages that carry a small stored preview, which can show an older state of the page. */
  previews: number;
  /** Pages or the document carrying data that only the program that made them understands. */
  appData: number;
}

const INFO_KEYS: [keyof PdfDetails, string][] = [['title', 'Title'], ['author', 'Author'], ['subject', 'Subject'], ['keywords', 'Keywords'], ['creator', 'Creator'], ['producer', 'Producer'], ['created', 'CreationDate'], ['modified', 'ModDate']];

/** "D:20261103182210Z" becomes "2026-11-03 18:22". Anything else is returned as it is. */
const tidyPdfDate = (raw: string) => {
  const d = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(raw);
  return d ? `${d[1]}-${d[2] ?? '01'}-${d[3] ?? '01'}${d[4] ? ` ${d[4]}:${d[5] ?? '00'}` : ''}` : raw;
};

function detailsOf(doc: MuPdf): PdfDetails {
  const out: PdfDetails = { title: '', author: '', subject: '', keywords: '', creator: '', producer: '', created: '', modified: '', description: false, attachments: [], previews: 0, appData: 0 };
  const info = doc.getTrailer().get('Info');
  if (info.isDictionary()) {
    for (const [field, key] of INFO_KEYS) {
      const value = info.get(key);
      if (!value.isString()) continue;
      // Only printable characters, and not too many: a file is not trusted to put anything else on the screen.
      const text = value.asString().replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300);
      (out[field] as string) = field === 'created' || field === 'modified' ? tidyPdfDate(text) : text;
    }
  }
  const root = doc.getTrailer().get('Root');
  out.description = !root.get('Metadata').isNull();
  out.attachments = Object.keys(doc.getEmbeddedFiles()).map((name) => name.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 120));
  if (!root.get('PieceInfo').isNull()) out.appData++;
  const total = doc.countPages();
  for (let i = 0; i < total; i++) {
    const page = doc.findPage(i);
    if (!page.get('Thumb').isNull()) out.previews++;
    if (!page.get('PieceInfo').isNull() || !page.get('Metadata').isNull()) out.appData++;
  }
  return out;
}

/** True when nothing that `cleanDetails` removes is present. */
export const detailsAreEmpty = (d: PdfDetails, attachmentsToo: boolean) =>
  !d.title && !d.author && !d.subject && !d.keywords && !d.creator && !d.producer && !d.created && !d.modified && !d.description && !d.previews && !d.appData && (!attachmentsToo || d.attachments.length === 0);

export function details(id: string): PdfDetails {
  return detailsOf(docOf(id));
}

export interface CleanReport {
  bytes: Uint8Array;
  before: PdfDetails;
  /** What a second look at the saved file finds. */
  after: PdfDetails;
}

/**
 * Saves a copy without the details a PDF carries outside its pages: title, author, the
 * programs used, dates, the longer description, stored page previews and program-private
 * data. Attached files go too when `attachments` is true. The pages are not touched.
 * The saved file is opened again, and if any of it is still there this throws.
 */
export function cleanDetails(id: string, options: { attachments: boolean }): CleanReport {
  const m = engine();
  const copy = freshCopy(id);
  try {
    const before = detailsOf(copy);
    const trailer = copy.getTrailer();
    trailer.delete('Info');
    const root = trailer.get('Root');
    root.delete('Metadata');
    root.delete('PieceInfo');
    const total = copy.countPages();
    for (let i = 0; i < total; i++) {
      const page = copy.findPage(i);
      page.delete('Thumb');
      page.delete('PieceInfo');
      page.delete('Metadata');
      page.delete('LastModified');
    }
    if (options.attachments) for (const name of Object.keys(copy.getEmbeddedFiles())) copy.deleteEmbeddedFile(name);
    const bytes = saveNew(copy);
    const again = m.Document.openDocument(bytes, 'application/pdf').asPDF();
    if (!again) throw new ToolError('not-clean', t('The cleaned file could not be opened again, so it was not saved.'));
    try {
      const after = detailsOf(again);
      if (again.countPages() !== total || !detailsAreEmpty(after, options.attachments)) throw new ToolError('not-clean', t('Some details could not be removed for certain, so no file was made.'));
      return { bytes, before, after };
    } finally {
      again.destroy();
    }
  } finally {
    copy.destroy();
  }
}

// ---------- passwords ----------

/**
 * Saves a copy that cannot be opened without the password. The lock is AES with a 256-bit key,
 * the strongest kind a PDF can carry. How well it protects depends on the password: a short or
 * common one can be guessed by trying.
 * The saved file is opened again: it must refuse a wrong password and open with the right one.
 */
export function protect(id: string, password: string): Uint8Array {
  if (typeof password !== 'string' || password.length < 1) throw new ToolError('no-password', t('Type a password first.'));
  if (password.length > 120) throw new ToolError('bad-password', t('That password is too long. Use 120 characters or fewer.'));
  // The PDF engine takes its settings as one line with commas between them, so a comma cannot be part of a password.
  if (/[,\u0000-\u001f\u007f]/.test(password)) throw new ToolError('bad-password', t('A password cannot contain a comma here. Choose one without.'));
  const m = engine();
  const copy = freshCopy(id);
  try {
    const total = copy.countPages();
    const buffer = copy.saveToBuffer(`garbage=compact,compress,encrypt=aes-256,user-password=${password},owner-password=${password}`);
    let bytes: Uint8Array;
    try {
      bytes = buffer.asUint8Array().slice();
    } finally {
      buffer.destroy();
    }
    const again = m.Document.openDocument(bytes, 'application/pdf').asPDF();
    const failed = new ToolError('not-locked', t('The password could not be set for certain, so no file was made.'));
    if (!again) throw failed;
    try {
      if (!again.needsPassword()) throw failed;
      if (again.authenticatePassword(`${password}x`) || again.authenticatePassword('')) throw failed;
      if (!again.authenticatePassword(password) || again.countPages() !== total) throw failed;
    } finally {
      again.destroy();
    }
    return bytes;
  } finally {
    copy.destroy();
  }
}

/** Saves a copy with no password. The file must have been opened with its password first. */
export function unprotect(id: string): Uint8Array {
  const m = engine();
  const copy = freshCopy(id);
  try {
    const bytes = saveNew(copy);
    const again = m.Document.openDocument(bytes, 'application/pdf').asPDF();
    if (!again) throw new ToolError('still-locked', t('The password could not be removed for certain, so no file was made.'));
    try {
      if (again.needsPassword() || again.countPages() !== copy.countPages()) throw new ToolError('still-locked', t('The password could not be removed for certain, so no file was made.'));
    } finally {
      again.destroy();
    }
    return bytes;
  } finally {
    copy.destroy();
  }
}

/** True when the file that is open needed a password. */
export const wasLocked = (id: string): boolean => fileOf(id).password !== undefined;

// ---------- making a PDF smaller ----------

/** How hard to press: any number from 0 (pictures kept as they are) to 4 (smallest), or one of three names for 0, 2 and 4. */
export type CompressLevel = 'keep' | 'smaller' | 'smallest' | number;

/** What a file's bytes are spent on, before compressing. Used to say why a file cannot be made smaller. */
export interface CompressMakeup {
  /** Stored pictures. */
  pictures: number;
  /** Embedded fonts: the lettering a file carries. */
  fonts: number;
  /** The drawing instructions of the pages: text placement, lines, shapes, and text drawn as shapes. */
  drawing: number;
  /** Everything else: the file's structure, attachments, details. */
  other: number;
}

export interface CompressReport {
  bytes: Uint8Array;
  before: number;
  after: number;
  /** Pictures that were stored again smaller, and pictures that were left as they were. */
  picturesShrunk: number;
  picturesKept: number;
  /** True when the embedded fonts were cut down to the letters the file uses. */
  fontsSubset: boolean;
  /** True when the pages' drawing instructions were written out again, more tightly. */
  drawingRewritten: boolean;
  makeup: CompressMakeup;
}

const stepOf = (level: CompressLevel): number => (level === 'keep' ? 0 : level === 'smaller' ? 2 : level === 'smallest' ? 4 : Math.min(4, Math.max(0, Number(level) || 0)));

/** What compressing needs to know about the original file. Worked out once per open file. */
interface Study {
  texts: string[];
  /** For each picture object: the most inches per dot it is drawn at anywhere, across or down. */
  inchesPerDot: Map<number, number>;
  /** For each page: where pictures are drawn, in page units. */
  pictureAreas: Rect4[][];
  hasForm: boolean;
  makeup: CompressMakeup;
}
const studies = new WeakMap<OpenFile, Study>();

const textOf = (doc: MuPdf, i: number) => {
  const page = doc.loadPage(i);
  try {
    const st = page.toStructuredText('preserve-whitespace');
    try {
      return st.asText();
    } finally {
      st.destroy();
    }
  } finally {
    page.destroy();
  }
};

const isPictureObject = (obj: MuObject) => {
  try {
    return obj.isStream() && obj.get('Subtype').isName() && obj.get('Subtype').asName() === 'Image';
  } catch {
    return false;
  }
};

function studyOf(entry: OpenFile): Study {
  const known = studies.get(entry);
  if (known) return known;
  const m = engine();
  const doc = entry.doc;
  const total = doc.countPages();
  const texts: string[] = [];
  for (let i = 0; i < total; i++) texts.push(textOf(doc, i));

  // Where each picture is drawn. The page is run through a device that only listens for pictures.
  // MuPDF hands the device the same picture it loaded for us, so a picture is known by its pointer.
  const count = doc.countObjects();
  const loaded = new Map<number, import('mupdf').Image>();
  const byPointer = new Map<number, number>();
  const makeup: CompressMakeup = { pictures: 0, fonts: 0, drawing: 0, other: 0 };
  const fontFiles = new Set<number>();
  const contents = new Set<number>();
  let streams = 0;
  for (let p = 0; p < total; p++) {
    const c = doc.findPage(p).get('Contents');
    if (c.isIndirect()) contents.add(c.asIndirect());
    else if (c.isArray()) for (let k = 0; k < c.length; k++) if (c.get(k).isIndirect()) contents.add(c.get(k).asIndirect());
  }
  for (let n = 1; n < count; n++) {
    try {
      const o = doc.newIndirect(n).resolve();
      if (!o.isDictionary()) continue;
      const type = o.get('Type');
      if (type.isName() && type.asName() === 'FontDescriptor') {
        for (const key of ['FontFile', 'FontFile2', 'FontFile3']) if (o.get(key).isIndirect()) fontFiles.add(o.get(key).asIndirect());
      }
    } catch {
      /* an object MuPDF cannot read counts as "other" */
    }
  }
  for (let n = 1; n < count; n++) {
    const obj = doc.newIndirect(n);
    let size = 0;
    try {
      if (!obj.isStream()) continue;
      size = obj.readRawStream().getLength();
    } catch {
      continue;
    }
    streams += size;
    const sub = obj.get('Subtype');
    if (isPictureObject(obj)) {
      makeup.pictures += size;
      try {
        const image = doc.loadImage(obj);
        loaded.set(n, image);
        byPointer.set(image.pointer as unknown as number, n);
      } catch {
        /* a picture MuPDF cannot read is never changed */
      }
    } else if (fontFiles.has(n)) makeup.fonts += size;
    else if (contents.has(n) || (sub.isName() && sub.asName() === 'Form')) makeup.drawing += size;
    else makeup.other += size;
  }
  makeup.other += Math.max(0, entry.buffer.getLength() - streams);

  const inchesPerDot = new Map<number, number>();
  const pictureAreas: Rect4[][] = [];
  for (let p = 0; p < total; p++) {
    const areas: Rect4[] = [];
    const seen = (image: import('mupdf').Image, ctm: number[]) => {
      const [a, b, c, d, e, f] = ctm;
      const xs = [e, a + e, c + e, a + c + e];
      const ys = [f, b + f, d + f, b + d + f];
      areas.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      const n = byPointer.get(image.pointer as unknown as number);
      if (n === undefined) return;
      const across = Math.hypot(a, b) / 72 / Math.max(1, image.getWidth());
      const down = Math.hypot(c, d) / 72 / Math.max(1, image.getHeight());
      inchesPerDot.set(n, Math.max(inchesPerDot.get(n) ?? 0, across, down));
    };
    const device = new m.Device({
      fillImage: (image, ctm) => seen(image, ctm),
      fillImageMask: (image, ctm) => seen(image, ctm),
      clipImageMask: (image, ctm) => seen(image, ctm),
    });
    const page = doc.loadPage(p);
    try {
      page.run(device, m.Matrix.identity);
      device.close();
    } catch {
      /* a page that cannot be run fully: its pictures keep the plain size rule */
    } finally {
      device.destroy();
      page.destroy();
    }
    pictureAreas.push(areas);
  }
  for (const image of loaded.values()) image.destroy();
  const study: Study = { texts, inchesPerDot, pictureAreas, hasForm: !doc.getTrailer().get('Root').get('AcroForm').isNull(), makeup };
  studies.set(entry, study);
  return study;
}

/** The compressed data of a PNG, which a PDF can carry as it is (Flate with PNG predictors). Null for any PNG this does not handle. */
function pngData(png: Uint8Array, expect: number): { data: Uint8Array; colors: number } | null {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (png.length < 33 || view.getUint32(0) !== 0x89504e47) return null;
  let at = 8;
  let colors = 0;
  const parts: Uint8Array[] = [];
  while (at + 8 <= png.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(png[at + 4], png[at + 5], png[at + 6], png[at + 7]);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      const depth = body[8];
      const kind = body[9];
      const interlaced = body[12];
      if (depth !== 8 || interlaced !== 0 || (kind !== 0 && kind !== 2)) return null;
      colors = kind === 0 ? 1 : 3;
    } else if (type === 'IDAT') parts.push(body);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (colors !== expect || !parts.length) return null;
  const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let o = 0;
  for (const part of parts) {
    data.set(part, o);
    o += part.length;
  }
  return { data, colors };
}

/**
 * A copy of a picture's dots at a new size, each new dot the average of the old dots it covers
 * (sharper than sampling). The copy is in plain grey or RGB, with the same values: MuPDF writes a
 * PNG of a grey picture with a colour profile as RGB, which would not fit a grey mask.
 */
function shrinkDots(m: Mu, pix: import('mupdf').Pixmap, nw: number, nh: number): import('mupdf').Pixmap {
  const w = pix.getWidth();
  const h = pix.getHeight();
  const n = pix.getNumberOfComponents();
  const out = new m.Pixmap(n === 1 ? m.ColorSpace.DeviceGray : m.ColorSpace.DeviceRGB, [0, 0, nw, nh], false);
  // Both views are taken after the last allocation: the engine's memory may move when it grows.
  const src = pix.getPixels();
  const ss = pix.getStride();
  const dst = out.getPixels();
  const ds = out.getStride();
  const xs = new Int32Array(nw + 1);
  const ys = new Int32Array(nh + 1);
  for (let i = 0; i <= nw; i++) xs[i] = Math.min(w, Math.floor((i * w) / nw));
  for (let i = 0; i <= nh; i++) ys[i] = Math.min(h, Math.floor((i * h) / nh));
  const sum = new Float64Array(nw * n);
  for (let dy = 0; dy < nh; dy++) {
    sum.fill(0);
    const y0 = ys[dy];
    const y1 = Math.max(y0 + 1, ys[dy + 1]);
    for (let sy = y0; sy < y1; sy++) {
      const row = sy * ss;
      for (let dx = 0; dx < nw; dx++) {
        const x1 = Math.max(xs[dx] + 1, xs[dx + 1]);
        for (let sx = xs[dx]; sx < x1; sx++) {
          const p = row + sx * n;
          for (let c = 0; c < n; c++) sum[dx * n + c] += src[p + c];
        }
      }
    }
    for (let dx = 0; dx < nw; dx++) {
      const area = (y1 - y0) * Math.max(1, xs[dx + 1] - xs[dx]);
      // The target rounds to the nearest whole value by itself (it is a clamped byte array).
      for (let c = 0; c < n; c++) dst[dy * ds + dx * n + c] = sum[dx * n + c] / area;
    }
  }
  return out;
}

/** Writes dots into a picture object as Flate data with PNG predictors: no loss beyond what the dots already are. */
function storeLossless(doc: MuPdf, obj: MuObject, flate: { data: Uint8Array; colors: number }, width: number, height: number, space: MuObject): void {
  obj.writeRawStream(flate.data);
  obj.put('Width', width);
  obj.put('Height', height);
  obj.put('BitsPerComponent', 8);
  obj.put('ColorSpace', space);
  obj.put('Filter', doc.newName('FlateDecode'));
  const parms = doc.newDictionary();
  parms.put('Predictor', 15);
  parms.put('Colors', flate.colors);
  parms.put('BitsPerComponent', 8);
  parms.put('Columns', width);
  obj.put('DecodeParms', parms);
  for (const key of ['Decode', 'Interpolate', 'Intent']) obj.delete(key);
}

interface PicturePlan {
  /** The longest side kept, in dots. */
  side: number;
  quality: number;
  /** The most dots per inch kept at the size the picture is drawn. */
  dpi: number;
  /** Inches per dot of the picture's largest use on a page. Unknown when it was not seen drawn. */
  inchesPerDot?: number;
}

/**
 * Stores one picture of the file again, smaller, in place. Returns true when it did.
 *
 * - Its size follows how large it is drawn: at most `dpi` dots per inch at its largest use, and
 *   at most `side` dots across.
 * - It is stored either as JPEG at `quality`, or without further loss (Flate, as in a PNG),
 *   whichever is smaller. Small pictures and drawings with few colours usually come out smaller
 *   without loss.
 * - A picture with a soft mask (see-through parts) is shrunk together with its mask, by the same
 *   factor, so they still line up. Its mask is stored without loss.
 * - Left alone: stencil masks, pictures with a colour-key or stencil mask, pictures with fewer
 *   than 8 bits per colour (black-and-white scans: MuPDF has no encoder that stores them more
 *   tightly than they already are), a mask shared with another picture, and any picture the new
 *   version of which would not be smaller.
 */
function shrinkPicture(m: Mu, doc: MuPdf, obj: MuObject, plan: PicturePlan, sharedMasks: Set<number>): boolean {
  const flag = (o: MuObject, key: string) => {
    const v = o.get(key);
    return v.isBoolean() && v.asBoolean();
  };
  if (flag(obj, 'ImageMask') || !obj.get('Mask').isNull()) return false;
  const bits = obj.get('BitsPerComponent');
  if (bits.isNumber() && bits.asNumber() < 8) return false;
  const smask = obj.get('SMask');
  if (!smask.isNull()) {
    if (!smask.isIndirect() || !smask.isStream() || sharedMasks.has(smask.asIndirect()) || !smask.get('Matte').isNull()) return false;
    const maskBits = smask.get('BitsPerComponent');
    if (maskBits.isNumber() && maskBits.asNumber() < 8) return false;
  }
  if (!obj.get('SMaskInData').isNull()) return false;
  const oldSize = obj.readRawStream().getLength();
  const image = doc.loadImage(obj);
  let pix = image.toPixmap();
  let mask: import('mupdf').Pixmap | null = null;
  try {
    const space = pix.getColorSpace();
    if (!space || pix.getAlpha()) return false;
    let converted = false;
    if (space.getNumberOfComponents() !== 1 && space.getNumberOfComponents() !== 3) {
      const rgb = pix.convertToColorSpace(m.ColorSpace.DeviceRGB, false);
      pix.destroy();
      pix = rgb;
      converted = true;
    }
    const w = pix.getWidth();
    const h = pix.getHeight();
    let fit = Math.min(1, plan.side / Math.max(w, h));
    if (plan.inchesPerDot) fit = Math.min(fit, plan.inchesPerDot * plan.dpi);
    // Within a tenth of the target is near enough: shrinking by a few dots costs quality for little.
    if (fit > 0.9) fit = 1;
    const nw = Math.max(1, Math.round(w * fit));
    const nh = Math.max(1, Math.round(h * fit));
    const small = shrinkDots(m, pix, nw, nh);
    pix.destroy();
    pix = small;
    // The candidates: JPEG for photos, Flate for small pictures and flat drawings.
    const jpeg = oldSize >= 4096 ? pix.asJPEG(plan.quality, false) : null;
    const flate = pngData(pix.asPNG(), pix.getNumberOfComponents());
    const lossless = flate ? flate.data.length + 40 : Infinity;
    const lossy = jpeg ? jpeg.length : Infinity;
    // A JPEG must save a fair part: a picture stored again as JPEG loses a little each time.
    // Without loss, any saving of a few bytes is worth having.
    const useJpeg = lossy < lossless && (fit < 1 || lossy <= oldSize * 0.9);
    const newSize = useJpeg ? lossy : lossless;
    if (!(newSize < oldSize - 16) && fit === 1) return false;
    if (!(newSize < oldSize)) return false;

    // A soft mask is shrunk by the same factor, so that it covers the same dots of the picture.
    let maskFlate: { data: Uint8Array; colors: number } | null = null;
    let mw = 0;
    let mh = 0;
    if (!smask.isNull() && fit < 1) {
      const maskImage = doc.loadImage(smask);
      try {
        mask = maskImage.toPixmap();
      } finally {
        maskImage.destroy();
      }
      if (mask.getAlpha() || mask.getNumberOfComponents() !== 1) return false;
      mw = Math.max(1, Math.round(mask.getWidth() * fit));
      mh = Math.max(1, Math.round(mask.getHeight() * fit));
      const small = shrinkDots(m, mask, mw, mh);
      mask.destroy();
      mask = small;
      maskFlate = pngData(mask.asPNG(), 1);
      if (!maskFlate) return false;
    }

    const gray = pix.getColorSpace()!.getNumberOfComponents() === 1;
    // A colour profile the picture had is kept, so its colours stay exactly as they were.
    const original = obj.get('ColorSpace');
    const space0 = original.resolve();
    const keepSpace = !converted && space0.isArray() && space0.get(0).isName() && space0.get(0).asName() === 'ICCBased';
    const spaceObj = keepSpace ? original : doc.newName(gray ? 'DeviceGray' : 'DeviceRGB');
    if (useJpeg) {
      obj.writeRawStream(jpeg!);
      obj.put('Width', pix.getWidth());
      obj.put('Height', pix.getHeight());
      obj.put('BitsPerComponent', 8);
      obj.put('ColorSpace', spaceObj);
      obj.put('Filter', doc.newName('DCTDecode'));
      for (const key of ['DecodeParms', 'Decode', 'Interpolate', 'Intent']) obj.delete(key);
    } else {
      storeLossless(doc, obj, flate!, pix.getWidth(), pix.getHeight(), spaceObj);
    }
    if (maskFlate) storeLossless(doc, smask, maskFlate, mw, mh, doc.newName('DeviceGray'));
    return true;
  } finally {
    pix.destroy();
    mask?.destroy();
    image.destroy();
  }
}

/**
 * How far a page of the copy may differ from the original, when both are drawn at the size of the
 * check. Measured on the made-up test files and on one real document (docs/ARCHITECTURE.md#the-pdf-engine):
 * - Outside pictures, rewriting the drawing moved no dot by more than 15 out of 255 (edges drawn
 *   a hair differently, because MuPDF keeps numbers to about seven digits). A changed letter moves
 *   dots by well over 100.
 * - Inside pictures, shrinking changed a colour by 1.4 on average at most on the made-up photos,
 *   and by 8.9 at most on the real document (many tiny pictures, each with its edge). A mask that
 *   no longer fitted its picture changed it by 56.
 */
const SAME_PAGE = {
  /** Outside pictures, a dot counts as changed when a colour moves by more than this, out of 255. */
  dotStep: 24,
  /** Outside pictures, the share of dots that may change that much (at least 2 dots). */
  outsideShare: 0.00001,
  /** Inside pictures, the most the colours may change on average, out of 255. */
  insideAverage: 16,
};
/** The longest side of a page drawn for the check, in dots. */
const CHECK_SIDE = 1000;

/** Draws each page of both files and compares them. False when any page changed more than `SAME_PAGE` allows. */
function pagesLookTheSame(m: Mu, before: MuPdf, after: MuPdf, areas: Rect4[][]): boolean {
  for (let i = 0; i < before.countPages(); i++) {
    const a = before.loadPage(i);
    const b = after.loadPage(i);
    let pa: import('mupdf').Pixmap | null = null;
    let pb: import('mupdf').Pixmap | null = null;
    try {
      const [x0, y0, x1, y1] = a.getBounds();
      const scale = Math.min(1, CHECK_SIDE / Math.max(1, x1 - x0, y1 - y0));
      const matrix = m.Matrix.scale(scale, scale);
      pa = a.toPixmap(matrix, m.ColorSpace.DeviceRGB, false, true);
      pb = b.toPixmap(matrix, m.ColorSpace.DeviceRGB, false, true);
      if (pa.getWidth() !== pb.getWidth() || pa.getHeight() !== pb.getHeight()) return false;
      const w = pa.getWidth();
      const h = pa.getHeight();
      const ox = pa.getX();
      const oy = pa.getY();
      const inside = new Uint8Array(w * h);
      for (const [ax0, ay0, ax1, ay1] of areas[i] ?? []) {
        const left = Math.max(0, Math.floor(ax0 * scale - ox) - 2);
        const top = Math.max(0, Math.floor(ay0 * scale - oy) - 2);
        const right = Math.min(w, Math.ceil(ax1 * scale - ox) + 2);
        const bottom = Math.min(h, Math.ceil(ay1 * scale - oy) + 2);
        for (let y = top; y < bottom; y++) inside.fill(1, y * w + left, y * w + Math.max(left, right));
      }
      const da = pa.getPixels();
      const db = pb.getPixels();
      const sa = pa.getStride();
      let outsideDots = 0;
      let outsideChanged = 0;
      let insideDots = 0;
      let insideSum = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = y * sa + x * 3;
          const d0 = Math.abs(da[p] - db[p]);
          const d1 = Math.abs(da[p + 1] - db[p + 1]);
          const d2 = Math.abs(da[p + 2] - db[p + 2]);
          if (inside[y * w + x]) {
            insideDots++;
            insideSum += d0 + d1 + d2;
          } else {
            outsideDots++;
            if (d0 > SAME_PAGE.dotStep || d1 > SAME_PAGE.dotStep || d2 > SAME_PAGE.dotStep) outsideChanged++;
          }
        }
      }
      if (outsideChanged > Math.max(2, outsideDots * SAME_PAGE.outsideShare)) return false;
      if (insideDots && insideSum / (insideDots * 3) > SAME_PAGE.insideAverage) return false;
    } finally {
      pa?.destroy();
      pb?.destroy();
      a.destroy();
      b.destroy();
    }
  }
  return true;
}

/**
 * Says whether two PDFs look the same by the rule `compress` checks its copy with: same number of
 * pages, and each page drawn alike outside pictures, and nearly alike inside them. For tests.
 */
export function looksTheSame(before: Uint8Array, after: Uint8Array): boolean {
  const m = engine();
  const id = '\u0000looks';
  openPdf(id, before);
  const again = m.Document.openDocument(after, 'application/pdf').asPDF();
  try {
    const entry = fileOf(id);
    return !!again && again.countPages() === entry.doc.countPages() && pagesLookTheSame(m, entry.doc, again, studyOf(entry).pictureAreas);
  } finally {
    again?.destroy();
    closePdf(id);
  }
}

/**
 * Saves a smaller copy. Every level:
 * - writes the pages' drawing instructions out again, tightly (MuPDF's "sanitize"): the same
 *   shapes and text, with numbers written without trailing zeros and the streams packed again;
 * - packs the file's structure tightly and drops what it no longer uses.
 * Above 0 it also stores pictures again by the size they are drawn at (see `shrinkPicture`), and
 * cuts embedded fonts down to the letters used, unless the file has a form, whose fields may
 * need letters nobody has typed yet. Pictures changed this way cannot be changed back.
 * Text, notes, links, form contents and bookmarks are not touched.
 *
 * The saved file is opened again and must have the same pages with the same text, and every page
 * must look the same when drawn (pictures may change a little, by design; nothing else may). If
 * the tight rewrite fails that check, the copy is made again without it and without cutting fonts.
 * If that fails too, this throws.
 */
export function compress(id: string, level: CompressLevel, onProgress?: (fraction: number) => void): CompressReport {
  const m = engine();
  const entry = fileOf(id);
  const study = studyOf(entry);
  const step = stepOf(level);
  const setting = pictureSetting(step);
  const failed = new ToolError('not-same', t('The smaller copy did not come out the same as the original, so it was not saved. Try the level that keeps pictures as they are.'));
  const plans = [
    { rewrite: true, subset: step > 0 && !study.hasForm },
    { rewrite: false, subset: false },
  ];
  for (const plan of plans) {
    const copy = freshCopy(id);
    try {
      let shrunk = 0;
      let kept = 0;
      const count = copy.countObjects();
      // Soft masks used by more than one picture are left alone, with the pictures that use them.
      const maskUses = new Map<number, number>();
      for (let n = 1; n < count; n++) {
        const obj = copy.newIndirect(n);
        if (!isPictureObject(obj)) continue;
        const smask = obj.get('SMask');
        if (smask.isIndirect()) maskUses.set(smask.asIndirect(), (maskUses.get(smask.asIndirect()) ?? 0) + 1);
      }
      const sharedMasks = new Set([...maskUses].filter(([, uses]) => uses > 1).map(([n]) => n));
      for (let n = 1; n < count; n++) {
        if (n % 50 === 0) onProgress?.((n / count) * 0.5);
        const obj = copy.newIndirect(n);
        // A soft mask is handled with its picture.
        if (!isPictureObject(obj) || maskUses.has(n)) continue;
        let done = false;
        if (setting) {
          try {
            done = shrinkPicture(m, copy, obj, { ...setting, inchesPerDot: study.inchesPerDot.get(n) }, sharedMasks);
          } catch {
            // A picture MuPDF cannot read is left exactly as it was.
            done = false;
          }
        }
        if (done) shrunk++;
        else kept++;
      }
      onProgress?.(0.55);
      let subset = false;
      if (plan.subset) {
        copy.subsetFonts();
        subset = true;
      }
      onProgress?.(0.6);
      const options = plan.rewrite
        ? 'garbage=deduplicate,sanitize,compress,compress-fonts,compress-images,objstms,compression-effort=100,encrypt=none'
        : 'garbage=deduplicate,compress,compress-fonts,compress-images,objstms,encrypt=none';
      const buffer = copy.saveToBuffer(options);
      let bytes: Uint8Array;
      try {
        bytes = buffer.asUint8Array().slice();
      } finally {
        buffer.destroy();
      }
      onProgress?.(0.75);
      const again = m.Document.openDocument(bytes, 'application/pdf').asPDF();
      if (!again) continue;
      let same = false;
      try {
        same = !again.needsPassword() && again.countPages() === study.texts.length && study.texts.every((text, i) => textOf(again, i) === text);
        if (same) same = pagesLookTheSame(m, entry.doc, again, study.pictureAreas);
      } finally {
        again.destroy();
      }
      if (!same) continue;
      onProgress?.(1);
      return { bytes, before: entry.buffer.getLength(), after: bytes.length, picturesShrunk: shrunk, picturesKept: kept, fontsSubset: subset, drawingRewritten: plan.rewrite, makeup: study.makeup };
    } catch (error) {
      if (error instanceof ToolError) throw error;
      // This way of making the copy did not work. The next, plainer one is tried.
    } finally {
      copy.destroy();
    }
  }
  throw failed;
}

// ---------- finishing a PDF in one go ----------

export interface FinishOptions {
  /** Remove what the file says about itself outside its pages, and its attached files. */
  clean?: boolean;
  /** Make it smaller: a point from 0 to 4, as for `compress`. Left out: not at all. */
  smaller?: number;
  /** Lock it with this password. Left out or empty: no lock. */
  password?: string;
}

export interface FinishReport {
  bytes: Uint8Array;
  cleaned: boolean;
  /** Size going into the shrinking step, and coming out of it. Equal when it was not asked for or did not help. */
  sizeBefore: number;
  sizeAfter: number;
  picturesShrunk: number;
  locked: boolean;
}

/**
 * The last steps of PDF Studio, applied to a PDF that is already arranged. Always in this order:
 * remove hidden details, make smaller, lock. The lock comes last because nothing can be changed
 * in a locked file without unlocking it, and the details go first so that the shrinking step
 * never has to carry them.
 * Each step is one of the single tools' own functions, with its own check of the saved result.
 */
export function finishPdf(bytes: Uint8Array, options: FinishOptions, onProgress?: (fraction: number, note: string) => void): FinishReport {
  const id = '\u0000finish';
  let current = bytes;
  const report = { cleaned: false, sizeBefore: bytes.length, sizeAfter: bytes.length, picturesShrunk: 0, locked: false };
  try {
    if (options.clean) {
      onProgress?.(0.05, t('Removing hidden details…'));
      openPdf(id, current);
      current = cleanDetails(id, { attachments: true }).bytes;
      report.cleaned = true;
    }
    report.sizeBefore = current.length;
    report.sizeAfter = current.length;
    if (options.smaller !== undefined) {
      onProgress?.(0.3, t('Making it smaller…'));
      openPdf(id, current);
      const out = compress(id, options.smaller, (f) => onProgress?.(0.3 + f * 0.5, t('Making it smaller…')));
      // A copy that is not smaller is not used. The file goes on as it was.
      if (out.bytes.length < current.length) {
        current = out.bytes;
        report.picturesShrunk = out.picturesShrunk;
        report.sizeAfter = current.length;
      }
    }
    if (options.password) {
      onProgress?.(0.85, t('Locking it…'));
      openPdf(id, current);
      current = protect(id, options.password);
      report.locked = true;
    }
    onProgress?.(1, t('Done.'));
    return { bytes: current, ...report };
  } finally {
    closePdf(id);
  }
}

// ---------- adding things to pages (the editor) ----------

/** One thing to put on a page. Positions are fractions of the page as a reader sees it, like `RedactMark`. */
export interface EditItem {
  /** Counts from 0. */
  page: number;
  kind: 'text' | 'picture' | 'white';
  x: number;
  y: number;
  /** For a picture and a white box: its size. For text they are worked out from the words. */
  w: number;
  h: number;
  /** For text: the words. A line break starts a new line. */
  text?: string;
  /** For text: the letter size in points. Default 14. */
  size?: number;
  colour?: 'black' | 'blue' | 'red';
  /**
   * For a picture: its PNG or JPEG bytes. For text in a writing system the engine has no letters for,
   * a picture of the words, drawn by the browser: it is then placed in the box given by w and h.
   */
  picture?: Uint8Array;
}

export interface EditReport {
  bytes: Uint8Array;
  /** Pages that got at least one thing. */
  pages: number;
  texts: number;
  pictures: number;
  whites: number;
  /** Texts that were added as a picture of the words, and so cannot be selected or searched. */
  textsAsPictures: number;
}

const INK: Record<NonNullable<EditItem['colour']>, [number, number, number]> = { black: [0, 0, 0], blue: [0.1, 0.25, 0.75], red: [0.76, 0.1, 0.1] };
export { canDrawAsText };
const numbersOf = (o: MuObject, fallback: number[]): number[] => {
  if (!o.isArray()) return fallback;
  const out: number[] = [];
  for (let i = 0; i < o.length; i++) out.push(o.get(i).asNumber());
  return out;
};

/**
 * Makes a note part of the page itself, and removes the note. MuPDF draws the note's look (its
 * "appearance"), and this places that drawing in the page's own contents at the note's place, the way the
 * PDF standard says a reader would show it. Afterwards the text is ordinary page text: it can be selected
 * and searched, and no reader can drag it away as a note.
 * Only this one note is touched. Notes that were already on the page stay notes.
 */
function makePartOfPage(doc: MuPdf, index: number, page: import('mupdf').PDFPage, note: import('mupdf').PDFAnnotation): void {
  note.update();
  const dict = note.getObject();
  const look = dict.get('AP').get('N');
  if (!look.isStream()) throw new ToolError('not-added', t('Something could not be added for certain, so no file was made.'));
  const R = numbersOf(dict.get('Rect'), []);
  const B = numbersOf(look.get('BBox'), []);
  const M = numbersOf(look.get('Matrix'), [1, 0, 0, 1, 0, 0]);
  if (R.length !== 4 || B.length !== 4 || M.length !== 6) throw new ToolError('not-added', t('Something could not be added for certain, so no file was made.'));
  // Where the drawing's own box lands after its own matrix, and the scaling and shift that fit that onto the note's place.
  const corners = [[B[0], B[1]], [B[2], B[1]], [B[2], B[3]], [B[0], B[3]]].map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]);
  const tx0 = Math.min(...corners.map((c) => c[0]));
  const ty0 = Math.min(...corners.map((c) => c[1]));
  const tw = Math.max(...corners.map((c) => c[0])) - tx0;
  const th = Math.max(...corners.map((c) => c[1])) - ty0;
  const rx0 = Math.min(R[0], R[2]);
  const ry0 = Math.min(R[1], R[3]);
  const sx = tw > 0 ? Math.abs(R[2] - R[0]) / tw : 1;
  const sy = th > 0 ? Math.abs(R[3] - R[1]) / th : 1;
  const f = (n: number) => Number(n.toFixed(4));

  const pageObj = doc.findPage(index);
  // The page gets resources of its own. The ones it had may be shared with other pages, and those must not change.
  const resources = doc.newDictionary();
  const had = pageObj.getInheritable('Resources');
  if (had.isDictionary()) had.forEach((value: MuObject, key: string | number) => resources.put(String(key), value));
  const drawings = doc.newDictionary();
  const hadDrawings = resources.get('XObject');
  if (hadDrawings.isDictionary()) hadDrawings.forEach((value: MuObject, key: string | number) => drawings.put(String(key), value));
  let name = '';
  for (let n = 1; n < 100000; n++) {
    name = `UseThisKit${n}`;
    if (drawings.get(name).isNull()) break;
  }
  drawings.put(name, look);
  resources.put('XObject', drawings);
  pageObj.put('Resources', resources);

  // What was on the page is wrapped, so that whatever it left set (a colour, a scale) cannot reach the addition.
  const contents = doc.newArray();
  const old = pageObj.get('Contents');
  const NL = String.fromCharCode(10);
  contents.push(doc.addStream(`q${NL}`, {}));
  if (old.isArray()) for (let i = 0; i < old.length; i++) contents.push(old.get(i));
  else if (!old.isNull()) contents.push(old);
  contents.push(doc.addStream(`${NL}Q${NL}q ${f(sx)} 0 0 ${f(sy)} ${f(rx0 - tx0 * sx)} ${f(ry0 - ty0 * sy)} cm /${name} Do Q${NL}`, {}));
  pageObj.put('Contents', contents);
  page.deleteAnnotation(note);
}

/**
 * Adds text, pictures and white boxes to the pages of a PDF, and saves a copy.
 *
 * They become part of the page itself: added text is ordinary page text that can be selected and
 * searched. Nothing that was on a page is changed or removed: a white box COVERS what is under it,
 * and the text under it is still in the file. To remove text for good there is `redact`.
 * The saved file is opened again, and every added text must be readable on its page, or this throws.
 */
export function addToPages(id: string, items: EditItem[], onProgress?: (fraction: number) => void): EditReport {
  const m = engine();
  const copy = freshCopy(id);
  try {
    const total = copy.countPages();
    const report = { pages: 0, texts: 0, pictures: 0, whites: 0, textsAsPictures: 0 };
    const touched = new Set<number>();
    /** For the check afterwards: the first line of every real text, by page. */
    const expected = new Map<number, string[]>();
    const helvetica = new m.Font('Helvetica');
    let step = 0;
    for (const item of items) {
      if (!Number.isInteger(item.page) || item.page < 0 || item.page >= total) throw new ToolError('bad-page', t('One of the things to add is on a page that does not exist.'));
      if (![item.x, item.y].every(Number.isFinite)) continue;
      const page = copy.loadPage(item.page) as import('mupdf').PDFPage;
      try {
        const [x0, y0, x1, y1] = page.getBounds();
        const pw = x1 - x0;
        const ph = y1 - y0;
        const left = x0 + Math.min(Math.max(item.x, 0), 1) * pw;
        const top = y0 + Math.min(Math.max(item.y, 0), 1) * ph;
        const boxed = (): Rect4 | null => {
          const w = Math.abs(item.w) * pw;
          const h = Math.abs(item.h) * ph;
          return Number.isFinite(w) && Number.isFinite(h) && w >= 1 && h >= 1 ? [left, top, Math.min(x1, left + w), Math.min(y1, top + h)] : null;
        };
        if (item.kind === 'white') {
          const rect = boxed();
          if (!rect) continue;
          const note = page.createAnnotation('Square');
          note.setRect(rect);
          note.setColor([]);
          note.setInteriorColor([1, 1, 1]);
          note.setBorderWidth(0);
          makePartOfPage(copy, item.page, page, note);
          report.whites++;
        } else if (item.kind === 'picture' || (item.kind === 'text' && !canDrawAsText(item.text ?? ''))) {
          const asText = item.kind === 'text';
          if (asText && !(item.text ?? '').trim()) continue;
          const rect = boxed();
          if (!rect || !item.picture || item.picture.length < 8) {
            if (asText) throw new ToolError('no-letters', t('Some of the text is in a writing system that could not be drawn. Nothing was saved.'));
            continue;
          }
          let image: import('mupdf').Image;
          try {
            image = new m.Image(item.picture);
          } catch {
            throw new ToolError('bad-picture', t('One of the pictures could not be read. Use a JPG or PNG.'));
          }
          const note = page.createAnnotation('Stamp');
          note.setRect(rect);
          note.setStampImage(image);
          makePartOfPage(copy, item.page, page, note);
          if (asText) {
            report.texts++;
            report.textsAsPictures++;
          } else report.pictures++;
        } else {
          const words = (item.text ?? '').replace(/\r/g, '');
          if (!words.trim()) continue;
          const size = Math.min(96, Math.max(6, Number(item.size) || 14));
          // The box is made wide and tall enough for the words as typed, so that lines break only where the person broke them.
          const lines = words.split('\n');
          let widest = 0;
          for (const line of lines) {
            let width = 0;
            for (const ch of line) width += helvetica.advanceGlyph(helvetica.encodeCharacter(ch.codePointAt(0)!), 0);
            widest = Math.max(widest, width);
          }
          const rect: Rect4 = [left, top, left + widest * size + size, top + lines.length * size * 1.25 + size * 0.5];
          const note = page.createAnnotation('FreeText');
          note.setRect(rect);
          note.setContents(words);
          note.setDefaultAppearance('Helv', size, INK[item.colour ?? 'black'] ?? INK.black);
          note.setBorderWidth(0);
          makePartOfPage(copy, item.page, page, note);
          report.texts++;
          expected.set(item.page, [...(expected.get(item.page) ?? []), lines.find((l) => l.trim())!.trim()]);
        }
        touched.add(item.page);
      } finally {
        page.destroy();
      }
      onProgress?.((++step / items.length) * 0.8);
    }
    report.pages = touched.size;
    if (!touched.size) throw new ToolError('nothing-added', t('Nothing has been added yet. Add text, a picture or a white box first.'));
    const bytes = saveNew(copy);
    const failed = new ToolError('not-added', t('Something could not be added for certain, so no file was made.'));
    const again = m.Document.openDocument(bytes, 'application/pdf').asPDF();
    if (!again) throw failed;
    try {
      if (again.countPages() !== total) throw failed;
      const squeeze = (s: string) => s.replace(/\s+/g, '');
      for (const [index, texts] of expected) {
        const page = again.loadPage(index);
        try {
          const st = page.toStructuredText('preserve-whitespace');
          const all = squeeze(st.asText());
          st.destroy();
          for (const text of texts) if (!all.includes(squeeze(text))) throw failed;
        } finally {
          page.destroy();
        }
      }
    } finally {
      again.destroy();
    }
    onProgress?.(1);
    return { bytes, ...report };
  } finally {
    copy.destroy();
  }
}

// ---------- PDF Studio: edits on single pages, then the pages put together ----------

/** A mark or an added thing on one page of PDF Studio. Like `RedactMark` and `EditItem`, without the page number. */
export type StudioMark = Omit<RedactMark, 'page'>;
export type StudioItem = Omit<EditItem, 'page'>;

/** One page of PDF Studio's result: a page or a blank page, as for `assemble`, with what was blacked out or added on it. */
export type StudioPick = PagePick & { marks?: StudioMark[]; items?: StudioItem[] };

export interface StudioReport {
  bytes: Uint8Array;
  pages: number;
  /** Parts blacked out and removed, and the letters that were under them. */
  marks: number;
  letters: number;
  /** Texts, pictures and white boxes added. */
  added: number;
  textsAsPictures: number;
  whites: number;
}

/** A short fingerprint of a page's edits, so that two copies of a page with the same edits can share one edited file. */
function editsKey(pick: StudioPick): string {
  if ('blank' in pick || (!pick.marks?.length && !pick.items?.length)) return '';
  const items = (pick.items ?? []).map((item) => ({ ...item, picture: item.picture ? `${item.picture.length}:${Array.from(item.picture.subarray(0, 16)).join('.')}:${Array.from(item.picture.subarray(-16)).join('.')}` : undefined }));
  return JSON.stringify([pick.marks ?? [], items]);
}

/**
 * Builds PDF Studio's result: the pages in the order given, turned as given, with what was blacked out and what
 * was added on each page.
 *
 * Edits belong to the page they were made on. For each file whose pages carry edits, an edited copy is made:
 * first the marked parts are removed (`redact`, which checks its result), then the text, pictures and white boxes
 * are added (`addToPages`, which checks its result). The pages are then put together with `assemble`, from the
 * edited copy where a page has edits. When the same page is used twice with different edits (a copy made with
 * Duplicate, then edited), each gets its own edited copy, so the edits of one never show on the other.
 *
 * When every page comes from one file and no page is used twice, the result is still an edited copy of that one
 * file, so its notes, links, form contents and bookmarks are kept as with `assemble`.
 */
export function studioBuild(picks: StudioPick[], onProgress?: (fraction: number) => void): StudioReport {
  const report = { marks: 0, letters: 0, added: 0, textsAsPictures: 0, whites: 0 };
  type Variant = { pages: Map<number, string>; marks: RedactMark[]; items: EditItem[]; id: string };
  const variants = new Map<string, Variant[]>();
  const placed: { pick: StudioPick; variant: Variant | null }[] = [];
  for (const pick of picks) {
    if ('blank' in pick) {
      placed.push({ pick, variant: null });
      continue;
    }
    const key = editsKey(pick);
    const list = variants.get(pick.doc) ?? [];
    variants.set(pick.doc, list);
    let variant = list.find((v) => !v.pages.has(pick.page) || v.pages.get(pick.page) === key);
    if (!variant) {
      variant = { pages: new Map(), marks: [], items: [], id: pick.doc };
      list.push(variant);
    }
    if (!variant.pages.has(pick.page)) {
      variant.pages.set(pick.page, key);
      for (const mark of pick.marks ?? []) variant.marks.push({ ...mark, page: pick.page });
      for (const item of pick.items ?? []) variant.items.push({ ...item, page: pick.page });
    }
    placed.push({ pick, variant });
  }

  const temporary: string[] = [];
  const edited = [...variants.values()].flat().filter((v) => v.marks.length || v.items.length);
  try {
    edited.forEach((variant, n) => {
      const doc = variant.id;
      let current = doc;
      if (variant.marks.length) {
        const out = redact(current, variant.marks);
        report.marks += out.marks;
        report.letters += out.letters;
        current = `\u0000studio:${n}:redacted`;
        openPdf(current, out.bytes);
        temporary.push(current);
      }
      if (variant.items.length) {
        const out = addToPages(current, variant.items);
        report.added += out.texts + out.pictures + out.whites;
        report.textsAsPictures += out.textsAsPictures;
        report.whites += out.whites;
        current = `\u0000studio:${n}:added`;
        openPdf(current, out.bytes);
        temporary.push(current);
      }
      variant.id = current;
      onProgress?.(((n + 1) / edited.length) * 0.5);
    });
    const plain: PagePick[] = placed.map(({ pick, variant }) => ('blank' in pick ? { blank: true, width: pick.width, height: pick.height, like: pick.like } : { doc: variant!.id, page: pick.page, turn: pick.turn }));
    const bytes = assemble(plain, (f) => onProgress?.(edited.length ? 0.5 + f * 0.5 : f));
    return { bytes, pages: plain.length, ...report };
  } finally {
    for (const id of temporary) closePdf(id);
  }
}

// ---------- watermark ----------

export interface WatermarkOptions extends WatermarkLook {
  /** The words, on one line. */
  text: string;
  strength: WatermarkStrength;
  colour: WatermarkColour;
  /**
   * For words in a writing system the engine has no letters for: a picture of them (PNG), drawn by the
   * browser in the colour chosen. The words then go on the page as that picture.
   */
  picture?: Uint8Array;
}

export interface WatermarkReport {
  bytes: Uint8Array;
  pages: number;
  /** How many copies of the words each page got at most. */
  copies: number;
  /** True when the words went on as a picture, and so cannot be selected or searched. */
  asPicture: boolean;
}

/** The words a watermark is made of: one line, with the spaces at its ends and any line breaks taken out. */
export const watermarkWords = (text: string) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);

/**
 * Draws the watermark on one page of `doc`, as part of the page's own contents. Nothing that was on the
 * page is changed: the words are drawn over it, see-through. Returns how many copies were drawn.
 *
 * The words are first made by MuPDF as a text note (or a picture stamp), which gives them the right
 * letters and, on a page stored turned, the right way up. That drawing is then placed in the page's
 * contents once for each copy, turned about its middle, under a setting that makes it see-through.
 */
function watermarkPage(m: Mu, doc: MuPdf, index: number, words: string, options: WatermarkOptions, helvetica: import('mupdf').Font): number {
  const page = doc.loadPage(index) as import('mupdf').PDFPage;
  try {
    const [x0, y0, x1, y1] = page.getBounds();
    const asPicture = !canDrawAsText(words);
    let image: import('mupdf').Image | null = null;
    let wordsWidth = 0;
    if (asPicture) {
      if (!options.picture || options.picture.length < 8) throw new ToolError('no-letters', t('The text is in a writing system that could not be drawn. Nothing was saved.'));
      try {
        image = new m.Image(options.picture);
      } catch {
        throw new ToolError('no-letters', t('The text is in a writing system that could not be drawn. Nothing was saved.'));
      }
      // The picture's height stands for the box around the letters, which is a little taller than the letters.
      wordsWidth = (image.getWidth() / Math.max(1, image.getHeight())) * 1.15 - 0.2;
    } else {
      for (const ch of words) wordsWidth += helvetica.advanceGlyph(helvetica.encodeCharacter(ch.codePointAt(0)!), 0);
    }
    const plan = planWatermark({ width: x1 - x0, height: y1 - y0 }, wordsWidth, options);
    const [u, v] = plan.centres[0];
    // A page may be stored turned (a scan fed in sideways, say). MuPDF writes a text note so that it reads
    // upright on such a page, but puts a picture stamp on as the page is stored. So for a picture the note's
    // box is laid out as the page is stored, and the picture is turned upright below.
    const stored = ((Math.round(doc.findPage(index).getInheritable('Rotate').asNumber() / 90) * 90) % 360 + 360) % 360;
    const pictureTurn = image ? stored : 0;
    const [halfW, halfH] = pictureTurn % 180 ? [plan.boxHeight / 2, plan.boxWidth / 2] : [plan.boxWidth / 2, plan.boxHeight / 2];
    const rect: Rect4 = [x0 + u - halfW, y0 + v - halfH, x0 + u + halfW, y0 + v + halfH];
    const note = page.createAnnotation(image ? 'Stamp' : 'FreeText');
    note.setRect(rect);
    if (image) note.setStampImage(image);
    else {
      note.setContents(words);
      note.setDefaultAppearance('Helv', plan.size, COLOUR[options.colour]);
      note.setBorderWidth(0);
    }
    note.update();
    const look = note.getObject().get('AP').get('N');
    const failed = new ToolError('not-added', t('The watermark could not be added for certain, so no file was made.'));
    if (!look.isStream()) throw failed;
    const R = numbersOf(note.getObject().get('Rect'), []);
    const B = numbersOf(look.get('BBox'), []);
    const M = numbersOf(look.get('Matrix'), [1, 0, 0, 1, 0, 0]);
    if (R.length !== 4 || B.length !== 4 || M.length !== 6) throw failed;
    // Where the drawing's own box lands after its own matrix, and the scaling and shift that fit that onto the
    // note's place, the way the PDF standard says a reader shows a note (as in makePartOfPage).
    const corners = [[B[0], B[1]], [B[2], B[1]], [B[2], B[3]], [B[0], B[3]]].map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]);
    const tx0 = Math.min(...corners.map((p) => p[0]));
    const ty0 = Math.min(...corners.map((p) => p[1]));
    const tw = Math.max(...corners.map((p) => p[0])) - tx0;
    const th = Math.max(...corners.map((p) => p[1])) - ty0;
    const sx = tw > 0 ? Math.abs(R[2] - R[0]) / tw : 1;
    const sy = th > 0 ? Math.abs(R[3] - R[1]) / th : 1;
    const fit = [sx, 0, 0, sy, Math.min(R[0], R[2]) - tx0 * sx, Math.min(R[1], R[3]) - ty0 * sy];
    // From the page as a reader sees it (across and down from the top left) to the page's own measure.
    const [a, b, c, d, e, f] = m.Matrix.invert(page.getTransform());
    const own = (x: number, y: number): [number, number] => [a * x + c * y + e, b * x + d * y + f];
    // The point the copy is turned about. For a picture it is the middle of its box. Letters do not fill their
    // box evenly: capitals sit above its middle and start at its left edge. Their middle is used, so that
    // "CONFIDENTIAL" in the middle of the page is in the middle of the page.
    const up = image ? 0 : 0.135 * plan.size;
    const left = image ? 0 : 0.1 * plan.size;
    const middle: [number, number] = [(R[0] + R[2]) / 2 - c * up - a * left, (R[1] + R[3]) / 2 - d * up - b * left];
    const n = (value: number) => Number(value.toFixed(4));

    const pageObj = doc.findPage(index);
    // The page gets resources of its own. The ones it had may be shared with other pages, and those must not change.
    const resources = doc.newDictionary();
    const had = pageObj.getInheritable('Resources');
    if (had.isDictionary()) had.forEach((value: MuObject, key: string | number) => resources.put(String(key), value));
    const copyOf = (key: string) => {
      const out = doc.newDictionary();
      const before = resources.get(key);
      if (before.isDictionary()) before.forEach((value: MuObject, name: string | number) => out.put(String(name), value));
      return out;
    };
    const free = (dict: MuObject) => {
      for (let i = 1; i < 100000; i++) if (dict.get(`UseThisKit${i}`).isNull()) return `UseThisKit${i}`;
      throw failed;
    };
    const drawings = copyOf('XObject');
    const drawing = free(drawings);
    drawings.put(drawing, look);
    resources.put('XObject', drawings);
    const states = copyOf('ExtGState');
    const state = free(states);
    const seeThrough = doc.newDictionary();
    seeThrough.put('Type', doc.newName('ExtGState'));
    seeThrough.put('ca', doc.newReal(STRENGTH[options.strength]));
    seeThrough.put('CA', doc.newReal(STRENGTH[options.strength]));
    states.put(state, doc.addObject(seeThrough));
    resources.put('ExtGState', states);
    pageObj.put('Resources', resources);

    const NL = String.fromCharCode(10);
    let drawn = `${NL}Q${NL}`;
    for (const [cu, cv] of plan.centres) {
      const turn = turnAbout(middle, own(x0 + cu, y0 + cv), plan.degrees + pictureTurn);
      // First onto the note's place, then turned about its middle and moved to where this copy goes.
      const at = [turn[0] * fit[0], turn[1] * fit[0], turn[2] * fit[3], turn[3] * fit[3], turn[0] * fit[4] + turn[2] * fit[5] + turn[4], turn[1] * fit[4] + turn[3] * fit[5] + turn[5]];
      drawn += `q /${state} gs ${at.map(n).join(' ')} cm /${drawing} Do Q${NL}`;
    }
    // What was on the page is wrapped, so that whatever it left set (a colour, a scale) cannot reach the watermark.
    const contents = doc.newArray();
    const old = pageObj.get('Contents');
    contents.push(doc.addStream(`q${NL}`, {}));
    if (old.isArray()) for (let i = 0; i < old.length; i++) contents.push(old.get(i));
    else if (!old.isNull()) contents.push(old);
    contents.push(doc.addStream(drawn, {}));
    pageObj.put('Contents', contents);
    page.deleteAnnotation(note);
    return plan.centres.length;
  } finally {
    page.destroy();
  }
}

function checkedWatermark(options: WatermarkOptions): string {
  const words = watermarkWords(options.text);
  if (!words) throw new ToolError('no-words', t('Type the words for the watermark first.'));
  return words;
}

/**
 * Saves a copy with the words drawn across every page, see-through, as part of each page. The words are
 * real text that can be selected and searched (or a picture of them, for a writing system the engine has
 * no letters for). Notes, links, form contents and bookmarks stay as they are.
 * The saved file is opened again: it must have the same pages, and the words must be readable on every
 * page, or this throws.
 */
export function watermark(id: string, options: WatermarkOptions, onProgress?: (fraction: number) => void): WatermarkReport {
  const m = engine();
  const words = checkedWatermark(options);
  const copy = freshCopy(id);
  try {
    const total = copy.countPages();
    const helvetica = new m.Font('Helvetica');
    let copies = 0;
    for (let i = 0; i < total; i++) {
      copies = Math.max(copies, watermarkPage(m, copy, i, words, options, helvetica));
      onProgress?.(((i + 1) / total) * 0.8);
    }
    const bytes = saveNew(copy);
    const failed = new ToolError('not-added', t('The watermark could not be added for certain, so no file was made.'));
    const again = m.Document.openDocument(bytes, 'application/pdf').asPDF();
    if (!again) throw failed;
    const asPicture = !canDrawAsText(words);
    try {
      if (again.countPages() !== total) throw failed;
      const squeeze = (s: string) => s.replace(/\s+/g, '');
      for (let i = 0; i < total && !asPicture; i++) {
        const page = again.loadPage(i);
        try {
          const st = page.toStructuredText('preserve-whitespace');
          const all = squeeze(st.asText());
          st.destroy();
          if (!all.includes(squeeze(words))) throw failed;
        } finally {
          page.destroy();
        }
      }
    } finally {
      again.destroy();
    }
    onProgress?.(1);
    return { bytes, pages: total, copies, asPicture };
  } finally {
    copy.destroy();
  }
}

/** One page with the watermark on it, as a JPEG `width` dots wide, to show before anything is saved. The open file is not changed. */
export function watermarkPreview(id: string, options: WatermarkOptions, page: number, width: number): Thumbnail & { copies: number } {
  const m = engine();
  const words = checkedWatermark(options);
  const copy = freshCopy(id);
  try {
    if (!Number.isInteger(page) || page < 0 || page >= copy.countPages()) throw new ToolError('bad-page', t('That page does not exist.'));
    const copies = watermarkPage(m, copy, page, words, options, new m.Font('Helvetica'));
    const p = copy.loadPage(page);
    try {
      const [x0, y0, x1, y1] = p.getBounds();
      const scale = Math.max(0.05, Math.min(width / Math.max(1, x1 - x0), (width * 1.8) / Math.max(1, y1 - y0)));
      const pix = p.toPixmap(m.Matrix.scale(scale, scale), m.ColorSpace.DeviceRGB, false, true);
      try {
        return { bytes: pix.asJPEG(82, false).slice(), width: pix.getWidth(), height: pix.getHeight(), copies };
      } finally {
        pix.destroy();
      }
    } finally {
      p.destroy();
    }
  } finally {
    copy.destroy();
  }
}

// ---------- the words of a PDF ----------

export interface PageWords {
  /** The words of the page, in reading order, a line of the page to a line. Empty when the page has none. */
  text: string;
  /** How many letters, digits and signs the page has, not counting spaces. */
  letters: number;
  /** True when the page shows a picture and has no words: a scanned page, or a photo. Its words cannot be taken out. */
  picture: boolean;
}

/** Tidies the text MuPDF hands back: no spaces at line ends, no more than one empty line in a row, none at the ends. */
export const tidyText = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00a0]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * The words of every page, as they are stored in the PDF. Nothing is read off pictures: a page that is a
 * picture of writing (a scan) has no words in it, and is reported as a picture so the screen can say so.
 */
export function readWords(id: string, onProgress?: (fraction: number) => void): { pages: PageWords[] } {
  const doc = docOf(id);
  const total = doc.countPages();
  const pages: PageWords[] = [];
  for (let i = 0; i < total; i++) {
    const page = doc.loadPage(i);
    try {
      const st = page.toStructuredText('preserve-whitespace,preserve-images');
      try {
        const text = tidyText(st.asText());
        const letters = text.replace(/\s+/g, '').length;
        let pictures = 0;
        if (letters === 0) {
          try {
            st.walk({ onImageBlock: () => void pictures++ });
          } catch {
            /* a page whose parts cannot be walked is treated as having no picture */
          }
        }
        pages.push({ text, letters, picture: letters === 0 && pictures > 0 });
      } finally {
        st.destroy();
      }
    } finally {
      page.destroy();
    }
    onProgress?.((i + 1) / total);
  }
  return { pages };
}
