// SPDX-License-Identifier: AGPL-3.0-or-later
// A line of a tool's page text that holds a colon followed by a space, and is not in quotes, is read by the
// page-text format as a name and a value. The page then shows "[object Object]" where the sentence should be.
// It happened on Compress PDF and on PDF Studio; no browser test saw it. This test reads every page text.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const tools = resolve(dirname(fileURLToPath(import.meta.url)), '../../../tools');
// A list item that starts a sentence (not one of the format's own names) and is not quoted.
const item = /^\s+- (?!["'])(?!(?:title|q|text|a): )(.*)$/;

test('no sentence in a page text is read as a name and a value', () => {
  const found: string[] = [];
  for (const tool of readdirSync(tools, { withFileTypes: true })) {
    if (!tool.isDirectory()) continue;
    for (const file of readdirSync(join(tools, tool.name))) {
      if (!/^content(\.[a-z]+)?\.md$/.test(file)) continue;
      const lines = readFileSync(join(tools, tool.name, file), 'utf8').split(/\r?\n/);
      const end = lines.indexOf('---', 1);
      lines.slice(1, end < 0 ? lines.length : end).forEach((line, at) => {
        const sentence = item.exec(line)?.[1];
        if (sentence !== undefined && (/: /.test(sentence) || / #/.test(sentence) || sentence.endsWith(':'))) found.push(`tools/${tool.name}/${file}:${at + 2}`);
      });
    }
  }
  assert.deepEqual(found, [], 'put these lines in quotes');
});
