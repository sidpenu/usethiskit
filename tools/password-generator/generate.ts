// SPDX-License-Identifier: AGPL-3.0-or-later
// Makes passwords and passphrases. Plain functions: options in, text out, with the number of bits of
// randomness that went into it. The random choices are in random.ts.

import { pick, randomBelow, type Fill } from './random.ts';

/** The four kinds of character a password can be made of. */
export const KINDS = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  symbols: '!@#$%^&*-_=+?',
} as const;
export type Kind = keyof typeof KINDS;
export const KIND_NAMES = Object.keys(KINDS) as Kind[];

/** Characters that are easily taken for one another when a password is read or typed. */
export const LOOKALIKES = '0Oo1lI|';

export const MIN_LENGTH = 8;
export const MAX_LENGTH = 64;
export const MIN_WORDS = 3;
export const MAX_WORDS = 10;
export const SEPARATORS = ['-', ' ', '.', '_'] as const;

export interface PasswordOptions {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  /** Leave out the characters in LOOKALIKES. */
  noLookalikes: boolean;
}

export interface PassphraseOptions {
  words: number;
  separator: string;
  /** Start each word with a capital letter. */
  capitals: boolean;
  /** Put one digit after one of the words. */
  number: boolean;
}

export interface Made {
  text: string;
  /** How many bits of randomness chose it. Each bit doubles the number of guesses needed. */
  bits: number;
}

/** The characters of each chosen kind, after the look-alikes are taken out if asked. */
export function alphabets(options: PasswordOptions): string[] {
  return KIND_NAMES.filter((kind) => options[kind])
    .map((kind) => (options.noLookalikes ? [...KINDS[kind]].filter((c) => !LOOKALIKES.includes(c)).join('') : KINDS[kind]))
    .filter((set) => set.length > 0);
}

const whole = (value: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(Number(value)) || low));

/**
 * A random password of exactly the length asked for, holding at least one character of every chosen kind.
 *
 * Every character is drawn from all the chosen characters together. A draw that happens to miss one of the
 * kinds is thrown away whole and made again, so every password that fits the rule is as likely as any other.
 * Returns null when no kind is chosen.
 */
export function makePassword(options: PasswordOptions, fill?: Fill): Made | null {
  const sets = alphabets(options);
  if (!sets.length) return null;
  const length = whole(options.length, Math.max(MIN_LENGTH, sets.length), MAX_LENGTH);
  const all = sets.join('');
  const complete = (text: string) => sets.every((set) => [...text].some((c) => set.includes(c)));
  let text = '';
  for (let tries = 0; tries < 500; tries++) {
    text = '';
    for (let i = 0; i < length; i++) text += pick(all, fill);
    if (complete(text)) return { text, bits: length * Math.log2(all.length) };
  }
  // Not reached with the lengths this tool offers: at 8 characters about half the draws are complete, and 500 are tried. Kept so the
  // promise holds whatever happens: one character of each kind is put at a place of its own.
  const chars = [...text];
  const places = chars.map((_, i) => i);
  for (const set of sets) chars[places.splice(randomBelow(places.length, fill), 1)[0]] = pick(set, fill);
  return { text: chars.join(''), bits: length * Math.log2(all.length) };
}

/**
 * A passphrase: several words, each drawn from the whole list with every word equally likely, and a word
 * may come up twice. Capital letters add nothing to guess, so they add no bits; the digit adds a few.
 */
export function makePassphrase(options: PassphraseOptions, list: readonly string[], fill?: Fill): Made {
  if (list.length < 2) throw new RangeError('the word list is empty');
  const count = whole(options.words, MIN_WORDS, MAX_WORDS);
  const words: string[] = [];
  for (let i = 0; i < count; i++) {
    const word = pick(list, fill);
    words.push(options.capitals ? word[0].toUpperCase() + word.slice(1) : word);
  }
  let bits = count * Math.log2(list.length);
  if (options.number) {
    words[randomBelow(count, fill)] += pick(KINDS.digits, fill);
    bits += Math.log2(count * 10);
  }
  return { text: words.join(options.separator), bits };
}

/**
 * The words of the EFF long word list (third-party/eff-wordlist). Each line is five dice numbers, a tab and
 * a word. A list that is not the one this tool was built for is refused, so a passphrase is never made from
 * a short or doubled list.
 */
export function parseWordList(text: string): string[] {
  const words: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const found = /^[1-6]{5}\t([a-z][a-z-]{1,})$/.exec(line.trim());
    if (found) words.push(found[1]);
  }
  if (words.length !== 7776 || new Set(words).size !== 7776) throw new RangeError('the word list is not the 7,776 words this tool was built for');
  return words;
}
