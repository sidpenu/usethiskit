// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { formatJson, repairJson, type FormatOutcome } from './core.ts';

const fmt = (text: string, indent: 2 | 4 | 'tab' = 2) => formatJson(text, { mode: 'format', indent });
const min = (text: string) => formatJson(text, { mode: 'minify', indent: 2 });
const text = (r: FormatOutcome) => {
  assert.ok(r.ok, r.ok ? '' : `expected valid JSON, got: ${r.problem.message}`);
  return r.ok ? r.text : '';
};
const problem = (r: FormatOutcome) => {
  assert.ok(!r.ok, 'expected a problem, but the text was accepted');
  return r.ok ? { message: '', line: 0, column: 0, offset: 0 } : r.problem;
};

test('formats with two spaces by default', () => {
  assert.equal(text(fmt('{"a":1,"b":[true,false,null],"c":{"d":"e"}}')), '{\n  "a": 1,\n  "b": [\n    true,\n    false,\n    null\n  ],\n  "c": {\n    "d": "e"\n  }\n}');
});

test('formats with four spaces and with tabs', () => {
  assert.equal(text(fmt('[1]', 4)), '[\n    1\n]');
  assert.equal(text(fmt('{"a":[1]}', 'tab')), '{\n\t"a": [\n\t\t1\n\t]\n}');
});

test('minifies', () => {
  assert.equal(text(min('{ "a" : 1 ,\n "b" : [ 1 , 2 ] }')), '{"a":1,"b":[1,2]}');
});

test('keeps empty objects and lists on one line', () => {
  assert.equal(text(fmt('{"a":{},"b":[],"c":[ ]}')), '{\n  "a": {},\n  "b": [],\n  "c": []\n}');
});

test('accepts every kind of top-level value', () => {
  for (const v of ['1', '-0', '"x"', 'true', 'false', 'null', '[]', '{}', ' 12 ']) assert.equal(text(min(v)), v.trim());
});

test('never changes a number: the failing case from the original starter', () => {
  assert.equal(text(min('{"n":12345678901234567890}')), '{"n":12345678901234567890}');
  assert.equal(text(fmt('{"n":12345678901234567890}')), '{\n  "n": 12345678901234567890\n}');
});

test('keeps long decimals, exponents and unusual spellings exactly as written', () => {
  for (const n of ['0.1000000000000000055511151231257827', '1E+2', '1e-0', '-0.0', '1.0', '100000000000000000000000000000000000000', '6.02214076e23', '0e0']) {
    assert.equal(text(min(`[${n}]`)), `[${n}]`);
  }
});

test('counts the numbers that other tools would change', () => {
  const r = min('[1, 2.5, 12345678901234567890, 9007199254740993, 0.12345678901234567890123, 9007199254740991]');
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.stats.numbers, 6);
    assert.equal(r.stats.exactNumbers, 3);
  }
});

test('keeps strings exactly as written, including escapes', () => {
  const src = '["\\u00e9", "é", "\\ud83d\\ude00", "😀", "a\\/b", "tab\\there", "\\"quoted\\"", "తెలుగు"]';
  assert.equal(text(min(src)), src.replace(/, /g, ','));
});

test('keeps key order and reports duplicate keys', () => {
  const r = min('{"b":1,"a":2,"b":3}');
  assert.equal(text(r), '{"b":1,"a":2,"b":3}');
  if (r.ok) assert.deepEqual(r.stats.duplicateKeys, ['b']);
});

test('counts what is inside', () => {
  const r = min('{"a":[1,"x",{"b":null}],"c":"d"}');
  assert.ok(r.ok);
  if (r.ok) assert.deepEqual({ ...r.stats, duplicateKeys: undefined }, { objects: 2, arrays: 1, keys: 3, strings: 2, numbers: 1, depth: 3, exactNumbers: 0, duplicateKeys: undefined });
});

test('ignores a byte order mark at the start', () => {
  assert.equal(text(min('﻿{"a":1}')), '{"a":1}');
});

test('formatting then minifying gives the same result as minifying', () => {
  const samples = ['{"a":[1,2,{"b":[[],{}]}],"c":"\\n","d":-1.5e-10}', '[[[[[["deep"]]]]]]', '{"":{"":{"":[null]}}}', '"just a string"'];
  for (const s of samples) {
    assert.equal(text(min(text(fmt(s)))), text(min(s)));
    assert.equal(text(min(text(fmt(s, 'tab')))), text(min(s)));
  }
});

test('points at the exact place of a problem', () => {
  const p = problem(fmt('{\n  "a": 1,\n  "b": \n}'));
  assert.equal(p.line, 4);
  assert.equal(p.column, 1);
  assert.equal(p.offset, 20);
});

test('explains common mistakes in plain words', () => {
  assert.match(problem(fmt('{"a":1,}')).message, /comma before this closing \}/);
  assert.match(problem(fmt('[1,2,]')).message, /comma before this closing \]/);
  assert.match(problem(fmt("{'a':1}")).message, /double quotes/);
  assert.match(problem(fmt('{a:1}')).message, /needs double quotes/);
  assert.match(problem(fmt('{"a":1} // note')).message, /more text follows/);
  assert.match(problem(fmt('// note\n{"a":1}')).message, /does not allow comments/);
  assert.match(problem(fmt('{"a":True}')).message, /lower case/);
  assert.match(problem(fmt('{"a":undefined}')).message, /not a JSON value/);
  assert.match(problem(fmt('[01]')).message, /cannot start with 0/);
  assert.match(problem(fmt('[.5]')).message, /cannot start with \+ or with a decimal point/);
  assert.match(problem(fmt('[1.]')).message, /decimal point must be followed/);
  assert.match(problem(fmt('{"a":1')).message, /closing \} is missing/);
  assert.match(problem(fmt('[1')).message, /closing \] is missing/);
  assert.match(problem(fmt('["a\nb"]')).message, /line break/);
  assert.match(problem(fmt('["a\tb"]')).message, /control character/);
  assert.match(problem(fmt('["\\x"]')).message, /backslash/);
  assert.match(problem(fmt('{"a" 1}')).message, /colon/);
  assert.match(problem(fmt('[1 2]')).message, /comma is missing/);
  assert.match(problem(fmt('{"a":1]')).message, /must close with \}/);
  assert.match(problem(fmt('')).message, /nothing here yet/);
  assert.match(problem(fmt('   ')).message, /nothing here yet/);
  assert.match(problem(fmt('{"a":1}{"b":2}')).message, /more text follows/);
  assert.match(problem(fmt('["abc')).message, /closing double quote/);
});

test('refuses absurd nesting without crashing', () => {
  assert.match(problem(min('['.repeat(200000))).message, /nested more than/);
  const deep = '['.repeat(4000) + ']'.repeat(4000);
  assert.equal(text(min(deep)), deep);
});

test('handles a large document', () => {
  const rows = Array.from({ length: 20000 }, (_, i) => `{"id":${i},"name":"row ${i}","tags":["a","b"],"big":${'9'.repeat(25)}}`);
  const src = `[${rows.join(',')}]`;
  const r = fmt(src);
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.stats.objects, 20000);
    assert.equal(r.stats.exactNumbers, 20000);
    assert.equal(text(min(r.text)), src);
  }
});

// ---- the public JSONTestSuite: y_ must be accepted, n_ must be rejected, i_ may go either way ----
const suite = resolve(dirname(fileURLToPath(import.meta.url)), '../../third-party/JSONTestSuite/test_parsing');
const decode = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);

test('JSONTestSuite: accepts every file that must be accepted, and keeps its meaning', () => {
  const files = readdirSync(suite).filter((f) => f.startsWith('y_'));
  assert.ok(files.length > 90, `expected the suite to be present, found ${files.length} files`);
  for (const file of files) {
    const src = decode(readFileSync(join(suite, file)));
    const r = min(src);
    assert.ok(r.ok, `${file} should be accepted${r.ok ? '' : ': ' + r.problem.message}`);
    if (r.ok) {
      assert.deepEqual(JSON.parse(r.text), JSON.parse(src), `${file} changed meaning when minified`);
      const pretty = fmt(src);
      assert.ok(pretty.ok && JSON.stringify(JSON.parse(pretty.text)) === JSON.stringify(JSON.parse(src)), `${file} changed meaning when formatted`);
    }
  }
});

test('JSONTestSuite: rejects every file that must be rejected', () => {
  const files = readdirSync(suite).filter((f) => f.startsWith('n_'));
  assert.ok(files.length > 180, `expected the suite to be present, found ${files.length} files`);
  const wronglyAccepted: string[] = [];
  for (const file of files) {
    let src: string;
    try {
      src = decode(readFileSync(join(suite, file)));
    } catch {
      continue; // not valid UTF-8: the tool refuses such a file before formatting
    }
    if (min(src).ok) wronglyAccepted.push(file);
  }
  assert.deepEqual(wronglyAccepted, []);
});

test('JSONTestSuite: never crashes on the files that may go either way', () => {
  for (const file of readdirSync(suite).filter((f) => f.startsWith('i_'))) {
    let src: string;
    try {
      src = decode(readFileSync(join(suite, file)));
    } catch {
      continue;
    }
    const r = min(src);
    assert.equal(typeof r.ok, 'boolean', file);
  }
});

// ---- repair ----
const fixed = (src: string) => {
  const r = repairJson(src);
  return { json: text(min(r.text)), fixes: r.fixes };
};

test('repair: removes comments and commas after the last entry', () => {
  const r = fixed('{\n  // a note\n  "a": 1, /* inline */\n  "b": [1, 2, ],\n}');
  assert.equal(r.json, '{"a":1,"b":[1,2]}');
  assert.deepEqual(r.fixes.sort(), ['removed commas after the last entry', 'removed comments']);
});

test('repair: quotes keys and converts single and curly quotes', () => {
  assert.equal(fixed("{name: 'Ada', 'age': 36}").json, '{"name":"Ada","age":36}');
  assert.equal(fixed('{“name”: “Ada”}').json, '{"name":"Ada"}');
  assert.equal(fixed("{'say': 'He said \"hi\"', 'it': 'it\\'s'}").json, '{"say":"He said \\"hi\\"","it":"it\'s"}');
});

test('repair: converts Python-style literals and closes what was left open', () => {
  assert.equal(fixed('{"a": True, "b": False, "c": None}').json, '{"a":true,"b":false,"c":null}');
  assert.equal(fixed('{"a": [1, 2, {"b": 3').json, '{"a":[1,2,{"b":3}]}');
});

test('repair: leaves valid JSON and its numbers untouched', () => {
  const src = '{"n": 12345678901234567890, "s": "// not a comment", "t": "it\'s"}';
  const r = repairJson(src);
  assert.equal(r.text, src);
  assert.deepEqual(r.fixes, []);
});

test('repair: does not pretend to fix what it does not understand', () => {
  const r = repairJson('{"a": 1 "b": 2}');
  assert.equal(min(r.text).ok, false);
});
