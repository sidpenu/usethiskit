// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assemble, closeAll, imagesToPdf, loadEngine, openPdf, readWords, tidyText } from './index.ts';
import { picture, rawPdf, richPdf, textPdf } from './fixtures.ts';

await loadEngine();
const open = (bytes: Uint8Array, id = 'a') => openPdf(id, bytes);

test('the words of every page come out, page by page, in order', async () => {
  closeAll();
  open(await textPdf('WORDS', 3));
  const { pages } = readWords('a');
  assert.deepEqual(pages.map((p) => p.text), ['WORDS page 1', 'WORDS page 2', 'WORDS page 3']);
  assert.deepEqual(pages.map((p) => p.letters), [10, 10, 10]);
  assert.ok(pages.every((p) => !p.picture));
});

test('a page that is only a picture has no words, and is reported as a picture', async () => {
  closeAll();
  open(imagesToPdf([await picture(600, 800, 'jpeg', 4), await picture(300, 200, 'png', 5)], { paper: 'a4', margin: 24 }));
  const { pages } = readWords('a');
  assert.equal(pages.length, 2);
  for (const page of pages) assert.deepEqual(page, { text: '', letters: 0, picture: true });
});

test('a document of typed pages and scanned pages says which is which', async () => {
  closeAll();
  open(await textPdf('TYPED', 2), 'typed');
  open(imagesToPdf([await picture(400, 500, 'jpeg', 6)], { paper: 'image', margin: 0 }), 'scan');
  open(assemble([{ doc: 'typed', page: 0, turn: 0 }, { doc: 'scan', page: 0, turn: 0 }, { doc: 'typed', page: 1, turn: 0 }]), 'mixed');
  const { pages } = readWords('mixed');
  assert.deepEqual(pages.map((p) => [p.text, p.picture]), [['TYPED page 1', false], ['', true], ['TYPED page 2', false]]);
});

test('an empty page has no words and is not called a picture', () => {
  closeAll();
  open(rawPdf(['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] >>']));
  assert.deepEqual(readWords('a').pages, [{ text: '', letters: 0, picture: false }]);
});

test('several lines stay several lines, in the order they are read', () => {
  closeAll();
  const lines = ['BT /F1 12 Tf 40 250 Td (First line of the letter) Tj ET', 'BT /F1 12 Tf 40 230 Td (Second line, with a number: 1 234,50) Tj ET', 'BT /F1 12 Tf 40 150 Td (A new paragraph further down) Tj ET'].join('\n');
  open(
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      `<< /Length ${lines.length} >>\nstream\n${lines}\nendstream`,
    ]),
  );
  const [page] = readWords('a').pages;
  assert.deepEqual(page.text.split('\n').filter(Boolean), ['First line of the letter', 'Second line, with a number: 1 234,50', 'A new paragraph further down']);
  assert.equal(page.picture, false);
});

test('a page with words and notes on it gives its words, and progress is told page by page', () => {
  closeAll();
  open(richPdf('RICH'));
  const seen: number[] = [];
  const { pages } = readWords('a', (f) => seen.push(f));
  assert.ok(pages[0].text.includes('RICH page 1'));
  assert.equal(seen.length, pages.length);
  assert.equal(seen[seen.length - 1], 1);
});

test('text is tidied: no spaces at line ends, one empty line at most, none at the ends', () => {
  assert.equal(tidyText('  one  \r\ntwo \t\n\n\n\nthree\u00a0\n\n'), 'one\ntwo\n\nthree');
  assert.equal(tidyText(''), '');
  assert.equal(tidyText(' \n \n'), '');
});
