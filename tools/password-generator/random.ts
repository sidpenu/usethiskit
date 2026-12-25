// SPDX-License-Identifier: AGPL-3.0-or-later
// Fair random choices for the Password Generator. Every choice comes from the browser's own source of
// randomness (crypto.getRandomValues), and is made so that no value is more likely than another.

/** Fills a list of 32-bit numbers with random values. The tests hand in their own, to check the arithmetic. */
export type Fill = (numbers: Uint32Array<ArrayBuffer>) => void;

const secure: Fill = (numbers) => {
  crypto.getRandomValues(numbers);
};

const RANGE = 0x1_0000_0000; // 2 to the power 32: how many values one draw can have

/**
 * A whole number from 0 up to, but not including, `n`, each equally likely.
 *
 * Taking a draw "modulo n" would favour the low numbers whenever n does not divide the range evenly.
 * So the draws at the uneven top of the range are thrown away and taken again.
 */
export function randomBelow(n: number, fill: Fill = secure): number {
  if (!Number.isInteger(n) || n < 1 || n > RANGE) throw new RangeError('randomBelow needs a whole number from 1 to 2^32');
  if (n === 1) return 0;
  const limit = Math.floor(RANGE / n) * n;
  const draw = new Uint32Array(1);
  for (;;) {
    fill(draw);
    if (draw[0] < limit) return draw[0] % n;
  }
}

/** One item of a list or one character of a text, each equally likely. */
export function pick<T>(from: ArrayLike<T>, fill: Fill = secure): T {
  if (from.length < 1) throw new RangeError('nothing to pick from');
  return from[randomBelow(from.length, fill)];
}
