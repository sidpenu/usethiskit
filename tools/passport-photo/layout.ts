// SPDX-License-Identifier: AGPL-3.0-or-later
// Passport Photo's arithmetic: the size of the photo in dots, the head guide drawn in the frame,
// and how copies are laid out on photo paper. Plain functions, tested in layout.test.ts.

import type { Country } from './countries.ts';
import { msg } from '@usethiskit/tool-sdk/i18n';

/** Dots per inch of what this tool saves. Germany's sheet asks for at least 600 when printed. */
export const DPI = 600;

export const mmToDots = (mm: number, dpi = DPI) => Math.round((mm / 25.4) * dpi);

/** The shape of the photo: width divided by height. */
export function shapeOf(country: Country): number {
  if (country.print) return country.print.widthMm / country.print.heightMm;
  if (country.file) return country.file.width / country.file.height;
  return 35 / 45;
}

/** The size in dots of a single photo: the file size the country gives, or its printed size at 600 dots per inch. */
export function photoDots(country: Country): { width: number; height: number } {
  if (country.file) return { ...country.file };
  if (country.print) return { width: mmToDots(country.print.widthMm), height: mmToDots(country.print.heightMm) };
  return { width: 630, height: 810 };
}

/**
 * Where the head guide goes, as shares of the photo's height from its top: the line for the top of the head,
 * and the band where the chin should fall (the country's smallest and largest head).
 * The head sizes come from the country. Where it states no gap above the head, this tool puts the top line
 * at 40% of the room that is left above the largest head: a choice of this tool, not a rule of the country.
 */
export function headGuide(country: Country): { top: number; chinMin: number; chinMax: number } | null {
  const head = country.head;
  if (!head) return null;
  const height = country.print ? country.print.heightMm : 1;
  const min = head.unit === 'mm' ? head.min / height : head.min;
  const max = head.unit === 'mm' ? head.max / height : head.max;
  const top = country.topMm !== undefined && country.print ? country.topMm / height : (1 - max) * 0.4;
  return { top, chinMin: top + min, chinMax: top + max };
}

export interface Paper {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
}

/**
 * The standard photo print, 4 by 6 inches (101.6 by 152.4 mm). Where it is sold as "10 × 15 cm" it is the same
 * print, so one paper is enough. The copies keep 2 mm from every edge, so a print shop that trims a little still
 * leaves them whole.
 */
export const PAPER: Paper = { id: '4x6in', label: msg('4 × 6 inch'), widthMm: 101.6, heightMm: 152.4 };

/** The most copies put on one sheet: eight when eight fit, otherwise as many as fit. */
export const MAX_COPIES = 8;

/** Space between copies, for the cut lines, and the margin kept clear at the paper's edge. */
export const GAP_MM = 2;
export const MARGIN_MM = 2;

export interface Sheet {
  /** The paper as laid out: turned on its side when more copies fit that way. */
  widthMm: number;
  heightMm: number;
  columns: number;
  rows: number;
  /** Top left corner of each copy, in millimetres from the paper's top left corner. */
  copies: { x: number; y: number }[];
  /** The copies touch each other and the paper's edges, with no gap or margin, because more fit that way. */
  edgeToEdge: boolean;
}

/**
 * How many copies of a photo fit on the paper, at most `max`, and where they go, centred, in rows.
 * Copies are kept `gap` apart and `margin` from the edges. When more fit with no gap and no margin at all
 * (2 by 2 inch photos: six instead of two on 4 by 6 inch paper), they are laid edge to edge instead.
 */
export function sheetLayout(paper: Paper, photo: { widthMm: number; heightMm: number }, gap = GAP_MM, margin = MARGIN_MM, max = MAX_COPIES): Sheet {
  const spaced = place(paper, photo, gap, margin, max);
  const tight = place(paper, photo, 0, 0, max);
  return tight.copies.length > spaced.copies.length ? { ...tight, edgeToEdge: true } : spaced;
}

function place(paper: Paper, photo: { widthMm: number; heightMm: number }, gap: number, margin: number, max: number): Sheet {
  const fit = (room: number, size: number) => Math.max(0, Math.floor((room - 2 * margin + gap) / (size + gap) + 1e-9));
  const lay = (widthMm: number, heightMm: number): Sheet => {
    let columns = Math.min(fit(widthMm, photo.widthMm), max);
    let rows = fit(heightMm, photo.heightMm);
    // More than `max` fit: keep whole rows up to `max` copies.
    if (columns * rows > max) rows = Math.max(1, Math.floor(max / columns));
    if (rows === 0) columns = 0;
    const x0 = (widthMm - (columns * photo.widthMm + (columns - 1) * gap)) / 2;
    const y0 = (heightMm - (rows * photo.heightMm + (rows - 1) * gap)) / 2;
    const copies: { x: number; y: number }[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) copies.push({ x: x0 + c * (photo.widthMm + gap), y: y0 + r * (photo.heightMm + gap) });
    return { widthMm, heightMm, columns, rows, copies, edgeToEdge: false };
  };
  const upright = lay(paper.widthMm, paper.heightMm);
  const turned = lay(paper.heightMm, paper.widthMm);
  return turned.copies.length > upright.copies.length ? turned : upright;
}

/**
 * Writes the dots per inch into a JPG made by a browser (in its JFIF header), so that a printer
 * prints it at its real size. A file without that header is returned unchanged.
 */
export function withDpi(jpeg: Uint8Array, dpi: number): Uint8Array {
  const isJfif = jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg[2] === 0xff && jpeg[3] === 0xe0 && String.fromCharCode(...jpeg.subarray(6, 11)) === 'JFIF\0';
  if (!isJfif) return jpeg;
  const out = jpeg.slice();
  const d = Math.max(1, Math.min(65535, Math.round(dpi)));
  out[13] = 1; // the units are dots per inch
  out[14] = d >> 8;
  out[15] = d & 0xff;
  out[16] = d >> 8;
  out[17] = d & 0xff;
  return out;
}
