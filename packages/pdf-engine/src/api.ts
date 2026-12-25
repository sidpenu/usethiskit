// SPDX-License-Identifier: AGPL-3.0-or-later
// The functions a PDF tool's worker offers to its screen. Every PDF tool uses
// this same set, so they share one engine file and behave the same way.

import { ToolError } from '@usethiskit/tool-sdk/protocol';
import { t } from '@usethiskit/tool-sdk/i18n';
import type { WorkContext } from '@usethiskit/tool-sdk/worker';
import { addToPages, assemble, cleanDetails, compress, finishPdf, pageBox, closeAll, closePdf, details, imagesToPdf, loadEngine, openPdf, protect, redact, renderPage, studioBuild, thumbnail, pagePart,
  readWords, unprotect, wasLocked, watermark, watermarkPreview, type WatermarkOptions, type CompressLevel, type EditItem, type FinishOptions, type ImagePageOptions, type PagePick, type RedactMark, type RenderOptions, type StudioPick } from './index.ts';
import { zipStore } from './zip.ts';

export interface NamedBytes {
  name: string;
  bytes: Uint8Array;
}

/** Results are held in memory before they are saved. Past this size a browser tab is likely to fail. */
const OUTPUT_LIMIT = 900 * 1024 * 1024;
const tooLarge = () => new ToolError('too-large', t('The result would be larger than a browser can hold at once. Choose fewer pages or a smaller size.'));

/**
 * MuPDF reports a memory failure in several ways. Whatever the wording, the
 * person needs the same advice, and the engine cannot be trusted afterwards.
 */
function guard<A, R>(work: (args: A, ctx: WorkContext) => R): (args: A, ctx: WorkContext) => R {
  return (args, ctx) => {
    try {
      return work(args, ctx);
    } catch (error) {
      if (error instanceof ToolError) throw error;
      const text = error instanceof Error ? error.message : String(error);
      if (error instanceof RangeError || /malloc|out of memory|memory access|Aborted|allocation/i.test(text)) {
        throw new ToolError('out-of-memory', t('This needs more memory than the browser gave the tool. Reload the page, then try a smaller file or fewer pages.'));
      }
      throw error;
    }
  };
}

export const api = {
  /** Loads MuPDF from the bytes the shell fetched. Call once, before anything else. */
  async init(args: { wasm: ArrayBuffer }) {
    await loadEngine(args.wasm);
    return true;
  },
  open: guard((args: { id: string; bytes: ArrayBuffer; password?: string }) => openPdf(args.id, new Uint8Array(args.bytes), args.password)),
  close: (args: { id: string }) => closePdf(args.id),
  reset: () => closeAll(),
  thumbnail: (args: { id: string; page: number; width: number; quality?: number }) => thumbnail(args.id, args.page, args.width, args.quality),
  /** A rectangle of a page, sharp at a zoomed size. See `pagePart` in index.ts. */
  pagePart: (args: { id: string; page: number; width: number; x: number; y: number; w: number; h: number; quality?: number }) => pagePart(args.id, args.page, args.width, args.x, args.y, args.w, args.h, args.quality),
  /** One new PDF from the listed pages. */
  assemble: guard((args: { picks: PagePick[] }, ctx: WorkContext) => {
    const bytes = assemble(args.picks, (f) => ctx.progress(f, t('Building your PDF…')));
    return { bytes, pages: args.picks.length };
  }),
  /** Several new PDFs, one per group of pages. */
  split: guard((args: { groups: { name: string; picks: PagePick[] }[] }, ctx: WorkContext) => {
    const files: NamedBytes[] = [];
    let total = 0;
    args.groups.forEach((group, i) => {
      const bytes = assemble(group.picks);
      total += bytes.length;
      if (total > OUTPUT_LIMIT) throw tooLarge();
      files.push({ name: group.name, bytes });
      ctx.progress((i + 1) / args.groups.length, t('Made {n} of {count} files…', { n: i + 1, count: args.groups.length }));
    });
    return { files };
  }),
  /** Pictures of the chosen pages. */
  render: guard((args: { id: string; pages: number[]; turns?: number[]; options: RenderOptions; baseName: string }, ctx: WorkContext) => {
    const ext = args.options.format === 'png' ? 'png' : 'jpg';
    const width = String(Math.max(...args.pages) + 1).length;
    const files: NamedBytes[] = [];
    let total = 0;
    args.pages.forEach((page, i) => {
      const picture = renderPage(args.id, page, args.options, args.turns?.[i] ?? 0);
      total += picture.bytes.length;
      if (total > OUTPUT_LIMIT) throw tooLarge();
      files.push({ name: `${args.baseName}-page-${String(page + 1).padStart(width, '0')}.${ext}`, bytes: picture.bytes });
      ctx.progress((i + 1) / args.pages.length, t('Drew {n} of {count} pages…', { n: i + 1, count: args.pages.length }));
    });
    return { files };
  }),
  fromImages: guard((args: { images: ArrayBuffer[]; options: ImagePageOptions }, ctx: WorkContext) => {
    const bytes = imagesToPdf(args.images.map((b) => new Uint8Array(b)), args.options, (f) => ctx.progress(f, t('Adding your pictures…')));
    return { bytes, pages: args.images.length };
  }),
  /** Packs several files into one ZIP download. */
  /** The last steps of PDF Studio on an arranged PDF: remove details, make smaller, lock. See `finishPdf` in index.ts. */
  finish: guard((args: { bytes: Uint8Array; options: FinishOptions }, ctx: WorkContext) => finishPdf(args.bytes, args.options, (f, note) => ctx.progress(f, note))),
  /**
   * How large PDF Studio's result would be for these pages and these choices, without handing the file over.
   * It puts the pages together and runs the steps for real, so the sizes are the true ones. No password is involved.
   */
  finishSize: guard((args: { picks: PagePick[]; options: FinishOptions }) => {
    const out = finishPdf(assemble(args.picks), { clean: args.options.clean, smaller: args.options.smaller });
    return { sizeBefore: out.sizeBefore, sizeAfter: out.sizeAfter, picturesShrunk: out.picturesShrunk };
  }),
  /**
   * Builds PDF Studio's result for these pages and choices and keeps it open under the name "studio:preview",
   * so that its pages can be shown before anything is saved. The password is left out: a locked file could not be shown.
   */
  finishPreview: guard((args: { picks: PagePick[]; options: FinishOptions }) => {
    const out = finishPdf(assemble(args.picks), { clean: args.options.clean, smaller: args.options.smaller });
    const info = openPdf('studio:preview', out.bytes);
    return { pages: info.pages, size: out.bytes.length };
  }),
  /**
   * PDF Studio's save: the edits on each page, the pages put together, then the ticked last steps.
   * See `studioBuild` and `finishPdf` in index.ts.
   */
  studioExport: guard((args: { picks: StudioPick[]; options: FinishOptions }, ctx: WorkContext) => {
    const built = studioBuild(args.picks, (f) => ctx.progress(f * 0.4, t('Building your PDF…')));
    const wanted = args.options.clean || args.options.smaller !== undefined || args.options.password;
    if (!wanted) return { ...built, cleaned: false, sizeBefore: built.bytes.length, sizeAfter: built.bytes.length, picturesShrunk: 0, locked: false };
    const done = finishPdf(built.bytes, args.options, (f, note) => ctx.progress(0.4 + f * 0.6, note));
    return { ...built, ...done };
  }),
  /** How large PDF Studio's result would be, with its edits and choices, but without a password. */
  studioSize: guard((args: { picks: StudioPick[]; options: FinishOptions }) => {
    const out = finishPdf(studioBuild(args.picks).bytes, { clean: args.options.clean, smaller: args.options.smaller });
    return { sizeBefore: out.sizeBefore, sizeAfter: out.sizeAfter, picturesShrunk: out.picturesShrunk };
  }),
  /** Builds PDF Studio's result as for studioSize and keeps it open as "studio:preview", so its pages can be shown. */
  studioPreview: guard((args: { picks: StudioPick[]; options: FinishOptions }) => {
    const out = finishPdf(studioBuild(args.picks).bytes, { clean: args.options.clean, smaller: args.options.smaller });
    const info = openPdf('studio:preview', out.bytes);
    return { pages: info.pages, size: out.bytes.length };
  }),
  /** Width and height of a page in points, as a reader sees it. */
  pageSize: guard((args: { id: string; page: number }) => pageBox(args.id, args.page)),
  /** Adds text, pictures and white boxes to pages. See `addToPages` in index.ts. */
  edit: guard((args: { id: string; items: EditItem[] }, ctx: WorkContext) => addToPages(args.id, args.items, (f) => ctx.progress(f, t('Adding to the pages…')))),
  /** The words of every page as the PDF stores them, and which pages are only a picture. See `readWords` in index.ts. */
  words: guard((args: { id: string }, ctx: WorkContext) => readWords(args.id, (f) => ctx.progress(f, t('Reading the pages…')))),
  /** The words across every page, see-through, as part of each page. See `watermark` in index.ts. */
  watermark: guard((args: { id: string; options: WatermarkOptions }, ctx: WorkContext) => watermark(args.id, args.options, (f) => ctx.progress(f, t('Adding the watermark…')))),
  /** One page as it will look with the watermark. Nothing is saved and the open file is not changed. */
  watermarkPreview: guard((args: { id: string; options: WatermarkOptions; page: number; width: number }) => watermarkPreview(args.id, args.options, args.page, args.width)),
  /** A smaller copy. See `compress` in index.ts. */
  compress: guard((args: { id: string; level: CompressLevel; preview?: boolean }, ctx: WorkContext) => {
    const out = compress(args.id, args.level, (f) => ctx.progress(f, t('Compressing…')));
    // The copy stays open under its own name, so that its pages can be shown before it is downloaded.
    // Several files at once show no preview, so they leave it out and the engine holds less (preview: false).
    if (args.preview !== false) openPdf(`${args.id}:smaller`, out.bytes);
    return out;
  }),
  /** Only how large the copy would be at this setting, without handing the copy over. For estimates. */
  compressSize: guard((args: { id: string; level: CompressLevel }) => {
    const out = compress(args.id, args.level);
    return { before: out.before, after: out.after, makeup: out.makeup };
  }),
  /** What the open file says about itself outside its pages. */
  details: guard((args: { id: string }) => details(args.id)),
  /** A copy without those details. See `cleanDetails` in index.ts. */
  cleanDetails: guard((args: { id: string; attachments: boolean }) => cleanDetails(args.id, { attachments: args.attachments })),
  /** A copy that needs the password to open, or one that needs none. */
  protect: guard((args: { id: string; password: string }) => ({ bytes: protect(args.id, args.password) })),
  unprotect: guard((args: { id: string }) => ({ bytes: unprotect(args.id) })),
  wasLocked: (args: { id: string }) => wasLocked(args.id),
  /** Removes what is under the marked parts, and checks the saved file. See `redact` in index.ts. */
  redact: guard((args: { id: string; marks: RedactMark[] }, ctx: WorkContext) => redact(args.id, args.marks, (f) => ctx.progress(f, t('Removing the covered parts…')))),
  zip: guard((args: { files: NamedBytes[] }) => ({ bytes: zipStore(args.files) })),
};

export type PdfApi = typeof api;
