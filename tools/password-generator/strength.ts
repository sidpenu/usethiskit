// SPDX-License-Identifier: AGPL-3.0-or-later
// Estimates how hard a password is to guess. Our own code, small enough to read in one sitting.
//
// The idea is the one attackers use: they do not try every string in order, they try what people really
// choose. So the password is cut into pieces of kinds a guesser knows (a common password, an everyday word,
// a run of keys, a run like "abc" or "123", a date, a repeat) and pieces that are plain random characters.
// Each piece costs a number of guesses, written in bits (each bit doubles the guesses). The cheapest way to
// cut the whole password up is the estimate.
//
// It is an estimate, and it leans cautious where it knows something and generous where it does not: it
// knows a few hundred common passwords and 7,776 everyday English words, not the billions of leaked
// passwords and the names, places and words of other languages that a real attacker has.

import { COMMON_PASSWORDS } from './common.ts';

/** 0 very weak, 1 weak, 2 fair, 3 strong, 4 very strong. */
export type Level = 0 | 1 | 2 | 3 | 4;
export type PieceKind = 'common' | 'word' | 'keyboard' | 'run' | 'date' | 'repeat' | 'random';
/** Why a password is weaker than its length suggests. The screen turns each into a sentence. */
export type Reason = 'common' | 'common-base' | 'word' | 'words' | 'keyboard' | 'run' | 'date' | 'repeat' | 'short' | 'one-kind';
/** How long guessing would take at ten billion guesses a second, to the nearest plain unit. */
export type GuessTime = 'instant' | 'seconds' | 'minutes' | 'hours' | 'days' | 'months' | 'years' | 'centuries' | 'thousands' | 'millions';

export interface Piece {
  from: number;
  to: number;
  kind: PieceKind;
  bits: number;
}

export interface Verdict {
  level: Level;
  /** The estimate: about 2 to this power guesses. */
  bits: number;
  length: number;
  reasons: Reason[];
  time: GuessTime;
  pieces: Piece[];
}

/** The bits at which each level starts: weak, fair, strong, very strong. */
export const LEVEL_STARTS = [25, 40, 60, 80] as const;
/** The speed the time is worked out for: a fast attack on a stolen, poorly protected list of passwords. */
export const GUESSES_A_SECOND = 1e10;
/** A password longer than this is looked at up to here, and the rest is counted as random characters. */
const LOOK_AT = 128;

const KEY_ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz', '2wsx', '3edc', '4rfv', '5tgb', '6yhn', '7ujm', '8ik', '9ol', 'qaz', 'wsx', 'edc', 'rfv', 'tgb', 'yhn', 'ujm'];
/** Numbers and signs people put in place of letters. */
const SWAPS: Record<string, string> = { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', $: 's', '!': 'i' };

const commonPlace = new Map(COMMON_PASSWORDS.map((password, place) => [password, place]));
const isDigit = (c: string) => c >= '0' && c <= '9';
const isLower = (c: string) => c >= 'a' && c <= 'z';
const isUpper = (c: string) => c >= 'A' && c <= 'Z';

/** How many different characters a guesser must allow for, going by the kinds the password uses. */
export function poolSize(password: string): number {
  let pool = 0;
  const chars = [...password];
  if (chars.some(isLower)) pool += 26;
  if (chars.some(isUpper)) pool += 26;
  if (chars.some(isDigit)) pool += 10;
  if (chars.some((c) => c.charCodeAt(0) < 128 && !isLower(c) && !isUpper(c) && !isDigit(c))) pool += 33;
  if (chars.some((c) => c.charCodeAt(0) >= 128)) pool += 100;
  return Math.max(pool, 10);
}

const unswap = (text: string, one: string) => [...text].map((c) => (c === '1' ? one : (SWAPS[c] ?? c))).join('');

/** The pieces a guesser would know, wherever they sit in the password. */
function knownPieces(text: string, words: ReadonlySet<string>): Piece[] {
  const pieces: Piece[] = [];
  const lower = text.toLowerCase();
  const n = text.length;

  // Common passwords and everyday words, also with a capital or with numbers standing in for letters.
  // A short one counts only when it is the whole password: "max" inside a random password is chance.
  const plain = [lower, unswap(lower, 'l'), unswap(lower, 'i')];
  for (let from = 0; from < n; from++) {
    for (let to = from + 3; to <= Math.min(n, from + 24); to++) {
      if (to - from < 4 && !(from === 0 && to === n)) continue;
      const shown = text.slice(from, to);
      const extra = shown !== shown.toLowerCase() ? 1 : 0;
      let best: Piece | null = null;
      plain.forEach((version, which) => {
        const part = version.slice(from, to);
        const swapped = which > 0 && part !== lower.slice(from, to) ? 1 : 0;
        if (which > 0 && !swapped) return;
        const place = commonPlace.get(part);
        if (place !== undefined) {
          const bits = Math.log2(place + 2) + extra + swapped;
          if (!best || bits < best.bits) best = { from, to, kind: 'common', bits };
        } else if (words.has(part)) {
          const bits = Math.log2(Math.max(words.size, 2)) + extra + swapped;
          if (!best || bits < best.bits) best = { from, to, kind: 'word', bits };
        }
      });
      if (best) pieces.push(best);
    }
  }

  // A sign that joins words or numbers (a hyphen, a dot, a space) is one of a handful, not a random character.
  for (let at = 1; at < n - 1; at++) if ('-_. ,/'.includes(text[at])) pieces.push({ from: at, to: at + 1, kind: 'random', bits: 1 });

  // Runs of keys, along a row or down a column of the keyboard, either way.
  for (const row of KEY_ROWS) {
    for (const keys of [row, [...row].reverse().join('')]) {
      for (let size = keys.length; size >= 3; size--) {
        for (let start = 0; start + size <= keys.length; start++) {
          const run = keys.slice(start, start + size);
          for (let from = lower.indexOf(run); from >= 0; from = lower.indexOf(run, from + 1)) pieces.push({ from, to: from + size, kind: 'keyboard', bits: Math.log2(KEY_ROWS.length * 2 * 10) + Math.log2(size) });
        }
      }
    }
  }

  // Runs that count up or down: abc, 4321, xyz.
  for (let from = 0; from < n - 2; ) {
    const step = lower.charCodeAt(from + 1) - lower.charCodeAt(from);
    let to = from + 1;
    if (step === 1 || step === -1) while (to < n && lower.charCodeAt(to) - lower.charCodeAt(to - 1) === step && sameKind(lower[to], lower[from])) to++;
    if (to - from >= 3) {
      pieces.push({ from, to, kind: 'run', bits: Math.log2(isDigit(lower[from]) ? 10 : 26) + 1 + Math.log2(to - from) });
      from = to;
    } else from++;
  }

  // The same character over and over, or the same few characters over and over.
  for (const found of text.matchAll(/(.)\1{2,}/gsu)) pieces.push({ from: found.index, to: found.index + found[0].length, kind: 'repeat', bits: Math.log2(poolSize(found[1])) + Math.log2(found[0].length) });
  for (const found of text.matchAll(/(.{2,8}?)\1+/gsu)) {
    const times = found[0].length / found[1].length;
    if (found[0].length >= 6) pieces.push({ from: found.index, to: found.index + found[0].length, kind: 'repeat', bits: found[1].length * Math.log2(poolSize(found[1])) + Math.log2(times) + 1 });
  }

  // Dates and years. A day and a month with a year: about 365 days in each of 200 years.
  const dayMonth = (a: number, b: number) => (a >= 1 && a <= 31 && b >= 1 && b <= 12) || (a >= 1 && a <= 12 && b >= 1 && b <= 31);
  const year = (y: number) => y >= 1900 && y <= 2099;
  for (const found of text.matchAll(/\d{1,2}([\/.\- ]?)\d{1,2}\1\d{4}|\d{4}([\/.\- ]?)\d{1,2}\2\d{1,2}|\d{6}|(?:19|20)\d\d/g)) {
    const digits = found[0].replace(/\D/g, '');
    const parts = found[0].split(/\D/).map(Number);
    let bits = 0;
    if (digits.length === 4) bits = Math.log2(200);
    else if (parts.length === 3 && (year(parts[2]) ? dayMonth(parts[0], parts[1]) : year(parts[0]) && dayMonth(parts[1], parts[2]))) bits = Math.log2(365 * 200) + 1;
    else if (digits.length === 8 && ((year(+digits.slice(4)) && dayMonth(+digits.slice(0, 2), +digits.slice(2, 4))) || (year(+digits.slice(0, 4)) && dayMonth(+digits.slice(4, 6), +digits.slice(6))))) bits = Math.log2(365 * 200) + 1;
    else if (digits.length === 6 && found[0].length === 6 && (dayMonth(+digits.slice(0, 2), +digits.slice(2, 4)) || dayMonth(+digits.slice(2, 4), +digits.slice(4)))) bits = Math.log2(365 * 100) + 1;
    if (bits) pieces.push({ from: found.index, to: found.index + found[0].length, kind: 'date', bits });
  }
  return pieces;
}

const sameKind = (a: string, b: string) => (isDigit(a) && isDigit(b)) || (isLower(a) && isLower(b));

export function timeFor(bits: number): GuessTime {
  // On average a guesser finds it half way through.
  const seconds = 2 ** (bits - 1) / GUESSES_A_SECOND;
  const year = 31_557_600;
  if (seconds < 1) return 'instant';
  if (seconds < 60) return 'seconds';
  if (seconds < 3600) return 'minutes';
  if (seconds < 86_400) return 'hours';
  if (seconds < 30 * 86_400) return 'days';
  if (seconds < year) return 'months';
  if (seconds < 100 * year) return 'years';
  if (seconds < 1000 * year) return 'centuries';
  if (seconds < 1e6 * year) return 'thousands';
  return 'millions';
}

export const levelFor = (bits: number): Level => (LEVEL_STARTS.filter((start) => bits >= start).length as Level);

/**
 * The estimate for one password. `words` is the list of everyday words (the passphrase list); without it,
 * words are not recognised and count as random letters.
 */
export function checkPassword(password: string, words: ReadonlySet<string> = new Set()): Verdict {
  const length = [...password].length;
  if (!password) return { level: 0, bits: 0, length: 0, reasons: [], time: 'instant', pieces: [] };
  const text = password.slice(0, LOOK_AT);
  const n = text.length;
  const each = Math.log2(poolSize(password));

  // The cheapest way to cover the first k characters, for every k. A known piece costs its own bits, and
  // one more for each piece before it, because a guesser must also guess how the pieces are put together.
  const cost = new Array<number>(n + 1).fill(Infinity);
  const last = new Array<Piece | null>(n + 1).fill(null);
  cost[0] = 0;
  const byEnd = new Map<number, Piece[]>();
  for (const piece of knownPieces(text, words)) byEnd.set(piece.to, [...(byEnd.get(piece.to) ?? []), piece]);
  for (let k = 1; k <= n; k++) {
    cost[k] = cost[k - 1] + each;
    last[k] = { from: k - 1, to: k, kind: 'random', bits: each };
    for (const piece of byEnd.get(k) ?? []) {
      const total = cost[piece.from] + piece.bits + (piece.from > 0 ? 1 : 0);
      if (total < cost[k]) {
        cost[k] = total;
        last[k] = piece;
      }
    }
  }
  const pieces: Piece[] = [];
  for (let k = n; k > 0; k = last[k]!.from) {
    const piece = last[k]!;
    const before = pieces[0];
    if (piece.kind === 'random' && before?.kind === 'random') pieces[0] = { from: piece.from, to: before.to, kind: 'random', bits: before.bits + piece.bits };
    else pieces.unshift({ ...piece });
  }
  const bits = cost[n] + (password.length - n) * each;
  const level = levelFor(bits);

  const reasons: Reason[] = [];
  const known = pieces.filter((p) => p.kind !== 'random');
  const has = (kind: PieceKind) => known.some((p) => p.kind === kind);
  const common = known.find((p) => p.kind === 'common');
  if (level < 4) {
    if (common) reasons.push(common.to - common.from === n ? 'common' : 'common-base');
    // A long passphrase of everyday words is a good password, so words are named only while it is not yet strong.
    const wordCount = known.filter((p) => p.kind === 'word').length;
    if (level < 3 && wordCount === 1) reasons.push('word');
    else if (level < 3 && wordCount > 1) reasons.push('words');
    for (const kind of ['keyboard', 'run', 'date', 'repeat'] as const) if (has(kind)) reasons.push(kind);
    if (level < 3) {
      const chars = [...password];
      if (chars.every(isDigit) || chars.every(isLower) || chars.every(isUpper)) reasons.push('one-kind');
      if (length < 12) reasons.push('short');
    }
  }
  return { level, bits, length, reasons, time: timeFor(bits), pieces };
}
