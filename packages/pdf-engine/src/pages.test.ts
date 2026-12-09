// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chunk, describeRanges, padded, parseRanges } from './pages.ts';

test('reads page numbers the way people type them', () => {
  assert.deepEqual(parseRanges('1-3, 7', 10), [0, 1, 2, 6]);
  assert.deepEqual(parseRanges('7,1 - 3', 10), [0, 1, 2, 6]);
  assert.deepEqual(parseRanges('2 4;6', 10), [1, 3, 5]);
  assert.deepEqual(parseRanges('3–5', 10), [2, 3, 4], 'a long dash from a phone keyboard');
  assert.deepEqual(parseRanges('5-3', 10), [2, 3, 4], 'a range typed backwards');
  assert.deepEqual(parseRanges('8-', 10), [7, 8, 9], 'an open range runs to the last page');
  assert.deepEqual(parseRanges('1,1,1-2', 10), [0, 1], 'repeats count once');
});

test('refuses page numbers that do not exist, rather than guessing', () => {
  assert.equal(parseRanges('', 10), null);
  assert.equal(parseRanges('   ', 10), null);
  assert.equal(parseRanges('0', 10), null);
  assert.equal(parseRanges('11', 10), null);
  assert.equal(parseRanges('2-11', 10), null);
  assert.equal(parseRanges('one', 10), null);
  assert.equal(parseRanges('1.5', 10), null);
  assert.equal(parseRanges('-3', 10), null);
  assert.equal(parseRanges('1--3', 10), null);
});

test('writes page numbers back as short ranges', () => {
  assert.equal(describeRanges([0, 1, 2, 6]), '1-3, 7');
  assert.equal(describeRanges([4]), '5');
  assert.equal(describeRanges([3, 1, 2, 2]), '2-4');
  assert.equal(describeRanges([]), '');
  assert.deepEqual(parseRanges(describeRanges([0, 2, 3, 9]), 10), [0, 2, 3, 9]);
});

test('cuts a list into parts of a given size', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([1, 2, 3], 5), [[1, 2, 3]]);
  assert.deepEqual(chunk([1, 2], 0), [[1], [2]], 'a size below one is treated as one');
  assert.deepEqual(chunk([], 3), []);
});

test('pads numbers so file names sort in page order', () => {
  assert.equal(padded(7, 120), '007');
  assert.equal(padded(7, 9), '7');
  assert.equal(padded(12, 12), '12');
});
