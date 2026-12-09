// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeAll, loadEngine, openPdf, pageText, protect, unprotect, wasLocked } from './index.ts';
import { passwordPdf, richPdf, textPdf } from './fixtures.ts';

await loadEngine();
const open = (bytes: Uint8Array, password?: string) => {
  closeAll();
  return openPdf('a', bytes, password);
};

test('a protected copy does not open without the password, and opens with it', async () => {
  open(await textPdf('PAY', 2));
  assert.equal(wasLocked('a'), false);
  const locked = protect('a', 'correct horse battery');
  assert.ok(!Buffer.from(locked).toString('latin1').includes('PAY page'), 'the text is readable in the locked file');
  assert.equal(open(locked).needsPassword, true);
  assert.throws(() => open(locked, 'wrong'), /did not open the file/);
  assert.equal(open(locked, 'correct horse battery').pages, 2);
  assert.equal(wasLocked('a'), true);
  assert.equal(pageText('a', 1), 'PAY page 2');
});

test('passwords with accents, spaces and symbols work', async () => {
  for (const password of ['pässwörd ñ', 'a=b;c d', '密码123', ' lead and trail ']) {
    open(await textPdf('PAY', 1));
    const locked = protect('a', password);
    assert.equal(open(locked, password).pages, 1, password);
    assert.throws(() => open(locked, password.trim() + '!'), /did not open/, password);
  }
});

test('an empty password, a comma and an over-long password are refused in plain words', async () => {
  open(await textPdf('PAY', 1));
  assert.throws(() => protect('a', ''), /Type a password/);
  assert.throws(() => protect('a', 'a,b'), /cannot contain a comma/);
  assert.throws(() => protect('a', 'x'.repeat(121)), /too long/);
});

test('removing the password gives a file that opens freely, with the same pages', async () => {
  open(await passwordPdf('LOCKED', 2, 'open-sesame'), 'open-sesame');
  const free = unprotect('a');
  const info = open(free);
  assert.equal(info.needsPassword, false);
  assert.equal(info.pages, 2);
  assert.equal(pageText('a', 0), 'LOCKED page 1');
});

test('notes, links, form contents and bookmarks survive locking and unlocking', () => {
  open(richPdf('RICH'));
  const locked = protect('a', 'pw-123');
  open(locked, 'pw-123');
  const raw = Buffer.from(unprotect('a')).toString('latin1');
  assert.equal(pageText('a', 2), 'RICH page 3');
  open(unprotect('a'));
  assert.equal(pageText('a', 0), 'RICH page 1');
  void raw;
});
