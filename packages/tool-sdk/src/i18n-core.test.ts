// SPDX-License-Identifier: AGPL-3.0-or-later
// Words in other languages (docs/ARCHITECTURE.md#languages): fallback to English, places, plurals, numbers and sizes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeTranslator, mergeDictionaries } from './i18n-core.ts';

test('a string without a translation is shown in English, with its places filled', () => {
  const t = makeTranslator('es', { strings: { 'Merge {n} files': 'Unir {n} archivos' } }).t;
  assert.equal(t('Merge {n} files', { n: 2 }), 'Unir 2 archivos');
  assert.equal(t('Download'), 'Download');
  assert.equal(t('Open {name}', { name: 'a.pdf' }), 'Open a.pdf');
});

test('English plurals and sizes are exactly what the screens showed before', () => {
  const en = makeTranslator('en');
  assert.equal(en.plural(1, 'page'), '1 page');
  assert.equal(en.plural(3, 'page'), '3 pages');
  assert.equal(en.plural(1200, 'file'), '1,200 files');
  assert.equal(en.bytes(512), '512 B');
  assert.equal(en.bytes(2048), '2 KB');
  assert.equal(en.bytes(1.5 * 1048576), '1.5 MB');
  assert.equal(en.bytes(25 * 1048576), '25 MB');
});

test('each language picks its own plural form: Russian has three, Japanese one', () => {
  const ru = makeTranslator('ru', { plurals: { page: { one: '{n} страница', few: '{n} страницы', many: '{n} страниц', other: '{n} страницы' } } });
  assert.deepEqual([1, 2, 5, 21, 22, 25].map((n) => ru.plural(n, 'page')), ['1 страница', '2 страницы', '5 страниц', '21 страница', '22 страницы', '25 страниц']);
  const ja = makeTranslator('ja', { plurals: { page: { other: '{n} ページ' } } });
  assert.deepEqual([1, 2].map((n) => ja.plural(n, 'page')), ['1 ページ', '2 ページ']);
  const es = makeTranslator('es', { plurals: { page: { one: '{n} página', other: '{n} páginas' } } });
  assert.equal(es.plural(1, 'page'), '1 página');
  assert.equal(es.plural(3, 'page'), '3 páginas');
});

test('numbers and sizes are written the language\'s way, and unit names can be translated', () => {
  const es = makeTranslator('es');
  assert.equal(es.bytes(1.5 * 1048576), '1,5 MB');
  const fr = makeTranslator('fr', { strings: { MB: 'Mo' } });
  assert.equal(fr.bytes(1.5 * 1048576), '1,5 Mo');
});

test('dictionaries join, the later one winning', () => {
  const joined = mergeDictionaries({ strings: { a: '1', b: '2' } }, undefined, { strings: { b: '3' }, plurals: { page: { other: 'x' } } });
  assert.deepEqual(joined, { strings: { a: '1', b: '3' }, plurals: { page: { other: 'x' } } });
});
