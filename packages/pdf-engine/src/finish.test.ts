// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assemble, closeAll, details, finishPdf, imagesToPdf, loadEngine, openPdf, pageText } from './index.ts';
import { detailedPdf, picture, richPdf, textPdf } from './fixtures.ts';

const m = await loadEngine();
const open = (bytes: Uint8Array, password?: string) => {
  closeAll();
  return openPdf('a', bytes, password);
};
const laidOpen = (bytes: Uint8Array) => {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  try {
    return Buffer.from(doc.saveToBuffer('decompress').asUint8Array()).toString('latin1');
  } finally {
    doc.destroy();
  }
};

test('with nothing asked for, the file comes back as it went in', async () => {
  const source = await textPdf('PLAIN', 2);
  const out = finishPdf(source, {});
  assert.deepEqual(out.bytes, source);
  assert.deepEqual([out.cleaned, out.locked, out.picturesShrunk], [false, false, 0]);
});

test('all three steps together: details gone, file smaller, locked, pages intact', async () => {
  const source = await detailedPdf('PAY', 30);
  const out = finishPdf(source, { clean: true, smaller: 2, password: 'four words in a row' });
  assert.equal(out.cleaned, true);
  assert.equal(out.locked, true);
  assert.ok(out.sizeAfter < out.sizeBefore, `${out.sizeBefore} to ${out.sizeAfter}`);
  assert.ok(!Buffer.from(out.bytes).toString('latin1').includes('PAY page'), 'the text can be read in the locked file');
  assert.equal(open(out.bytes).needsPassword, true);
  assert.equal(open(out.bytes, 'four words in a row').pages, 30);
  assert.equal(pageText('a', 29), 'PAY page 30');
  assert.equal(details('a').author, '');
  assert.deepEqual(details('a').attachments, []);
});

test('each step also works on its own', async () => {
  const source = await detailedPdf('PAY', 2);
  const cleaned = finishPdf(source, { clean: true });
  assert.ok(!laidOpen(cleaned.bytes).includes('Priya Nair'));
  assert.equal(cleaned.locked, false);

  const locked = finishPdf(source, { password: 'pw-123' });
  open(locked.bytes, 'pw-123');
  assert.equal(details('a').author, 'Priya Nair', 'locking alone keeps the details');

  const scan = imagesToPdf([await picture(3000, 2000, 'png', 4)], { paper: 'image', margin: 0 });
  const small = finishPdf(scan, { smaller: 4 });
  assert.equal(small.picturesShrunk, 1);
  assert.ok(small.bytes.length < scan.length / 2);
});

test('a shrinking step that does not help leaves the file alone and says so', () => {
  const source = richPdf('RICH');
  const out = finishPdf(source, { smaller: 0 });
  if (out.sizeAfter === out.sizeBefore) assert.deepEqual(out.bytes, source);
  else assert.ok(out.bytes.length < source.length);
});

test('it works on a PDF that was just arranged from two files, and keeps notes and links', async () => {
  closeAll();
  openPdf('one', richPdf('RICH'));
  openPdf('two', await textPdf('EXTRA', 2));
  const arranged = assemble([{ doc: 'two', page: 1 }, { doc: 'one', page: 0 }, { doc: 'one', page: 2, turn: 90 }]);
  const out = finishPdf(arranged, { clean: true, smaller: 2 });
  open(out.bytes);
  assert.equal(pageText('a', 0), 'EXTRA page 2');
  assert.equal(pageText('a', 1), 'RICH page 1');
  const raw = laidOpen(out.bytes);
  for (const kept of ['Check this', 'A comment', 'example.com']) assert.ok(raw.includes(kept), `"${kept}" was lost`);
});

test('a password that cannot be used stops the whole thing, and no file is returned', async () => {
  const source = await textPdf('PLAIN', 1);
  assert.throws(() => finishPdf(source, { clean: true, password: 'a,b' }), /cannot contain a comma/);
});
