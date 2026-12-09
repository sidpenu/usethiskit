// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvToJson, guessSeparator, isExactNumber, jsonToCsv, parseCsv } from './core.ts';

const J = (text: string, header = true, values = true) => JSON.parse(csvToJson(text, { header, values }).text);

test('reads plain rows, quoted cells, doubled quotes and line breaks inside quotes', () => {
  assert.deepEqual(parseCsv('a,b,c\n1,2,3\n').rows, [['a', 'b', 'c'], ['1', '2', '3']]);
  assert.deepEqual(parseCsv('name,note\r\n"Rao, Asha","said ""hi""\nand left"\r\n').rows, [['name', 'note'], ['Rao, Asha', 'said "hi"\nand left']]);
  assert.deepEqual(parseCsv('a,,c\n,,\n').rows, [['a', '', 'c'], ['', '', '']]);
  assert.deepEqual(parseCsv('a,b').rows, [['a', 'b']], 'no line break at the end');
  assert.deepEqual(parseCsv('﻿a,b\n').rows, [['a', 'b']], 'a byte order mark is not part of the first name');
  assert.deepEqual(parseCsv('a\n\n\nb\n').rows, [['a'], ['b']], 'empty lines are not rows');
});

test('works out the separator from the first line', () => {
  assert.equal(guessSeparator('a;b;c\n1,5;2;3'), ';');
  assert.equal(guessSeparator('a\tb\tc'), '\t');
  assert.equal(guessSeparator('a|b|c'), '|');
  assert.equal(guessSeparator('"x;y;z",b,c'), ',', 'separators inside quotes do not count');
  assert.deepEqual(parseCsv('naam;prijs\nthee;4,50\n').rows, [['naam', 'prijs'], ['thee', '4,50']]);
});

test('a quote that is never closed is reported with its line', () => {
  assert.throws(() => parseCsv('a,b\n1,"two\n3,4\n'), /opened on line 2 is never closed/);
});

test('the first row gives the names', () => {
  assert.deepEqual(J('name,city\nAsha,Pune\nBen,Leeds\n'), [{ name: 'Asha', city: 'Pune' }, { name: 'Ben', city: 'Leeds' }]);
  assert.deepEqual(J('a,b\n1\n1,2,3\n'), [{ a: 1, b: '', 'column 3': '' }, { a: 1, b: 2, 'column 3': 3 }], 'short rows are filled, long rows get a named column');
  const twice = csvToJson('id,id,\n1,2,3\n', { header: true, values: true });
  assert.deepEqual(JSON.parse(twice.text), [{ id: 1, 'id (2)': 2, 'column 3': 3 }]);
  assert.deepEqual(twice.renamed, ['id (2)', 'column 3']);
  assert.deepEqual(J('a,b\n1,2\n', false), [['a', 'b'], [1, 2]]);
});

test('only numbers that survive exactly become numbers', () => {
  for (const yes of ['0', '7', '-12', '4.5', '1000000', '0.25']) assert.ok(isExactNumber(yes), yes);
  for (const no of ['007', '+4', '1e5', '4.50', '12345678901234567890', '0.1234567890123456789', '1,5', '', ' 5', '5 ', '.5', '5.', 'NaN', '0x10']) assert.ok(!isExactNumber(no), no);
  const result = csvToJson('id,code,price,phone,ok\n12345678901234567890,007,4.50,+44 20 7946 0000,true\n', { header: true, values: true });
  assert.equal(result.text, '[\n  {\n    "id": "12345678901234567890",\n    "code": "007",\n    "price": "4.50",\n    "phone": "+44 20 7946 0000",\n    "ok": true\n  }\n]');
  assert.equal(result.keptAsText, 3);
});

test('with values switched off every cell stays text', () => {
  assert.deepEqual(J('a,b\n1,true\n', true, false), [{ a: '1', b: 'true' }]);
});

test('JSON becomes a table, with the names of every record as columns', () => {
  const out = jsonToCsv('[{"name":"Asha","city":"Pune"},{"name":"Ben","age":41}]');
  assert.equal(out.text, 'name,city,age\r\nAsha,Pune,\r\nBen,,41\r\n');
  assert.equal(out.rows, 2);
  assert.equal(out.columns, 3);
});

test('numbers in JSON are copied as written, and awkward text is quoted', () => {
  const out = jsonToCsv('[{"id":12345678901234567890,"price":4.50,"note":"said \\"hi\\", twice","gap":" x","none":null,"yes":true}]');
  assert.equal(out.text, 'id,price,note,gap,none,yes\r\n12345678901234567890,4.50,"said ""hi"", twice"," x",,true\r\n');
});

test('a list or record inside a cell is kept as JSON text, and counted', () => {
  const out = jsonToCsv('[{"name":"Asha","tags":["a","b"],"home":{"city":"Pune"}}]');
  assert.equal(out.text, 'name,tags,home\r\nAsha,"[""a"",""b""]","{""city"":""Pune""}"\r\n');
  assert.equal(out.nested, 2);
});

test('lists of lists, one record and a list of plain values also work', () => {
  assert.equal(jsonToCsv('[["a","b"],[1,2]]').text, 'a,b\r\n1,2\r\n');
  assert.equal(jsonToCsv('{"a":1,"b":"x"}').text, 'a,b\r\n1,x\r\n');
  assert.equal(jsonToCsv('["x",2,null]').text, 'x\r\n2\r\n\r\n');
});

test('JSON that is broken or is not a table is explained', () => {
  assert.throws(() => jsonToCsv('[{"a":1,}]'), /not valid JSON: a name in quotes was expected on line 1/);
  assert.throws(() => jsonToCsv('[{"a":1}\n{"a":2}]'), /a comma or a closing \] was expected on line 2/);
  assert.throws(() => jsonToCsv('42'), /single value/);
  assert.throws(() => jsonToCsv('[{"a":1},2]'), /mixes records/);
  assert.throws(() => jsonToCsv('  '), /no JSON here yet/);
});

test('a table goes to JSON and back unchanged', () => {
  const csv = 'name,note,id\r\n"Rao, Asha","line one\nline two",007\r\nBen,"said ""hi""",12345678901234567890\r\n';
  const json = csvToJson(csv, { header: true, values: true }).text;
  assert.equal(jsonToCsv(json).text, csv);
});
