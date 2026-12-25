// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countWords, joinPages, kindOf, listPages, picturePages, textFile, type PageWords } from './words.ts';

const typed = (text: string): PageWords => ({ text, letters: text.replace(/\s+/g, '').length, picture: false });
const scan: PageWords = { text: '', letters: 0, picture: true };
const blank: PageWords = { text: '', letters: 0, picture: false };
const label = (n: number) => `Page ${n}`;

test('a document is words, partly pictures, all pictures, or empty', () => {
  assert.equal(kindOf([typed('a'), typed('b')]), 'words');
  assert.equal(kindOf([typed('a'), scan]), 'some-pictures');
  assert.equal(kindOf([scan, scan]), 'all-pictures');
  assert.equal(kindOf([scan, blank]), 'all-pictures');
  assert.equal(kindOf([blank]), 'empty');
  assert.equal(kindOf([]), 'empty');
  // An empty page among typed ones is nothing to remark on.
  assert.equal(kindOf([typed('a'), blank]), 'words');
  assert.deepEqual(picturePages([typed('a'), scan, blank, scan]), [2, 4]);
});

test('words are counted as a reader counts them', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords('One two\nthree   four.'), 4);
  assert.equal(countWords('Total: 1 234,50 EUR'), 4);
  assert.equal(countWords('- — ... !'), 0);
  assert.equal(countWords('こんにちは 世界'), 2);
});

test('all pages together: with page marks every page is named, without them only the words remain', () => {
  const pages = [typed('First page.\nSecond line.'), scan, typed('Third page.')];
  assert.equal(joinPages(pages, true, label), '--- Page 1 ---\nFirst page.\nSecond line.\n\n--- Page 2 ---\n\n--- Page 3 ---\nThird page.');
  assert.equal(joinPages(pages, false, label), 'First page.\nSecond line.\n\nThird page.');
  assert.equal(joinPages([scan, scan], false, label), '');
  assert.equal(joinPages([typed('Only')], true, label), '--- Page 1 ---\nOnly');
});

test('page numbers are listed the way a sentence needs them', () => {
  const more = (n: number) => `and ${n} more`;
  assert.equal(listPages([], 'and', more), '');
  assert.equal(listPages([4], 'and', more), '4');
  assert.equal(listPages([2, 5], 'and', more), '2 and 5');
  assert.equal(listPages([2, 5, 9], 'and', more), '2, 5 and 9');
  assert.equal(listPages([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'and', more), '1, 2, 3, 4, 5, 6, 7, 8 and 3 more');
});

test('the text file is UTF-8 with line ends every program understands', () => {
  const bytes = textFile('Zoë\nsaid “hi”\r\n日本');
  assert.equal(new TextDecoder('utf-8', { fatal: true }).decode(bytes), 'Zoë\r\nsaid “hi”\r\n日本');
  assert.equal(textFile('').length, 0);
});
