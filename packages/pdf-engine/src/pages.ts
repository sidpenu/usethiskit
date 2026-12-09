// SPDX-License-Identifier: AGPL-3.0-or-later
// Small helpers for choosing pages. No screen code, so they are tested in Node.

/**
 * Turns "1-3, 7" into page numbers counted from 0, sorted, without repeats.
 * "5-" means page 5 to the end. Returns null when the text makes no sense
 * for a document with `total` pages.
 */
export function parseRanges(text: string, total: number): number[] | null {
  const cleaned = text.replace(/[–—]/g, '-').replace(/\s*-\s*/g, '-').trim();
  if (!cleaned) return null;
  const picked = new Set<number>();
  for (const part of cleaned.split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d{1,7})(-(\d{1,7})?)?$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] ? (m[3] ? Number(m[3]) : total) : a;
    const from = Math.min(a, b);
    const to = Math.max(a, b);
    if (from < 1 || to > total) return null;
    for (let p = from; p <= to; p++) picked.add(p - 1);
  }
  return [...picked].sort((x, y) => x - y);
}

/** The reverse: page numbers counted from 0 become "1-3, 7". */
export function describeRanges(pages: number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    parts.push(i === j ? String(sorted[i] + 1) : `${sorted[i] + 1}-${sorted[j] + 1}`);
    i = j;
  }
  return parts.join(', ');
}

/** Cuts a list into pieces of `size`. The last piece may be shorter. */
export function chunk<T>(list: T[], size: number): T[][] {
  const n = Math.max(1, Math.floor(size) || 1);
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
}

/** A number padded with zeros so that file names sort in page order. */
export const padded = (n: number, largest: number): string => String(n).padStart(String(Math.max(1, largest)).length, '0');
