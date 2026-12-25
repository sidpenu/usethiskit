// SPDX-License-Identifier: AGPL-3.0-or-later
// What the screen shows of a PDF's words: all pages put together, counts, and which pages are only
// pictures. No screen and no PDF engine here: plain work on text, tested in words.test.ts.

export interface PageWords {
  text: string;
  letters: number;
  picture: boolean;
}

/** What kind of document this is, for the one line the screen says about it. */
export type Kind = 'words' | 'some-pictures' | 'all-pictures' | 'empty';

export function kindOf(pages: PageWords[]): Kind {
  const withWords = pages.filter((p) => p.letters > 0).length;
  const pictures = pages.filter((p) => p.picture).length;
  if (withWords === 0) return pictures > 0 ? 'all-pictures' : 'empty';
  return pictures > 0 ? 'some-pictures' : 'words';
}

/** The numbers of the pages that are only a picture, counted from 1. */
export const picturePages = (pages: PageWords[]): number[] => pages.flatMap((p, i) => (p.picture ? [i + 1] : []));

/** Words as a reader counts them: runs of letters and digits between spaces. */
export const countWords = (text: string): number => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/**
 * The words of all pages as one text. With `marks`, each page starts with a line that names it
 * (made by `label`), so a reader of the text file knows where they are. Pages without words are
 * left out of a text without marks, and named with nothing under them in a text with marks.
 */
export function joinPages(pages: PageWords[], marks: boolean, label: (page: number) => string): string {
  if (!marks) return pages.map((p) => p.text).filter(Boolean).join('\n\n');
  return pages.map((p, i) => `--- ${label(i + 1)} ---${p.text ? `\n${p.text}` : ''}`).join('\n\n');
}

/** A short list of page numbers for a sentence: "2, 5 and 9", or the first few and how many more. */
export function listPages(numbers: number[], and: string, more: (count: number) => string, most = 8): string {
  if (numbers.length <= 1) return numbers.join('');
  if (numbers.length > most) return `${numbers.slice(0, most).join(', ')} ${more(numbers.length - most)}`;
  return `${numbers.slice(0, -1).join(', ')} ${and} ${numbers[numbers.length - 1]}`;
}

/** The text file's bytes: UTF-8, with the line ends Windows expects, so every program opens it with its lines apart. */
export const textFile = (text: string): Uint8Array => new TextEncoder().encode(text.replace(/\r?\n/g, '\r\n'));
