// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanDetails, closeAll, details, loadEngine, openPdf, pageText } from './index.ts';
import { detailedPdf, richPdf, textPdf } from './fixtures.ts';

const m = await loadEngine();
const HIDDEN = ['Salary review', 'Priya Nair', 'Confidential draft', 'WordMaker', 'PrintToPdf', '20261103', 'xmpmeta', 'app-private-data', 'private-notes.txt', 'do not share this attachment'];

/** The whole file with nothing compressed, as text. */
function laidOpen(bytes: Uint8Array): string {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  try {
    return Buffer.from(doc.saveToBuffer('decompress').asUint8Array()).toString('latin1');
  } finally {
    doc.destroy();
  }
}
const open = (bytes: Uint8Array) => {
  closeAll();
  openPdf('a', bytes);
};

test('reads what a PDF says about itself', async () => {
  open(await detailedPdf('PAY', 2));
  assert.deepEqual(details('a'), {
    title: 'Salary review 2026', author: 'Priya Nair', subject: 'Confidential draft', keywords: 'salary, review', creator: 'WordMaker 12', producer: 'PrintToPdf 3.1',
    created: '2026-11-03 18:22', modified: '2026-11-04 09:05', description: true, attachments: ['private-notes.txt'], previews: 1, appData: 1,
  });
});

test('a cleaned copy holds none of it anywhere in the file, and the pages are the same', async () => {
  const source = await detailedPdf('PAY', 2);
  const raw = laidOpen(source);
  for (const word of HIDDEN) assert.ok(raw.includes(word), `the test file does not hold "${word}" to begin with`);
  open(source);
  const result = cleanDetails('a', { attachments: true });
  assert.equal(result.before.author, 'Priya Nair');
  assert.deepEqual(result.after, { title: '', author: '', subject: '', keywords: '', creator: '', producer: '', created: '', modified: '', description: false, attachments: [], previews: 0, appData: 0 });
  const cleaned = laidOpen(result.bytes);
  for (const word of HIDDEN) assert.ok(!cleaned.includes(word), `"${word}" is still in the cleaned file`);
  open(result.bytes);
  assert.equal(pageText('a', 0), 'PAY page 1');
  assert.equal(pageText('a', 1), 'PAY page 2');
});

test('attached files can be kept', async () => {
  open(await detailedPdf('PAY', 1));
  const result = cleanDetails('a', { attachments: false });
  assert.deepEqual(result.after.attachments, ['private-notes.txt']);
  assert.equal(result.after.author, '');
  assert.ok(laidOpen(result.bytes).includes('do not share this attachment'));
});

test('a PDF with nothing to remove comes back with its pages intact', async () => {
  open(await textPdf('PLAIN', 2));
  const result = cleanDetails('a', { attachments: true });
  assert.equal(result.before.author, '');
  open(result.bytes);
  assert.equal(pageText('a', 1), 'PLAIN page 2');
});

test('notes, links, form contents and bookmarks are part of the document and are kept', () => {
  open(richPdf('RICH'));
  const cleaned = laidOpen(cleanDetails('a', { attachments: true }).bytes);
  for (const kept of ['Asha Rao', 'Check this', 'A comment', 'example.com', 'Chapter One']) assert.ok(cleaned.includes(kept), `"${kept}" was lost`);
});
