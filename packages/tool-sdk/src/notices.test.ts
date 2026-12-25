// SPDX-License-Identifier: AGPL-3.0-or-later
// The licence notices must match what is shipped (docs/LICENSING.md). These tests fail when a package is
// added without an inventory entry, when a version moves without the inventory, or when
// THIRD-PARTY-NOTICES.txt was not made again after the inventory changed.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
// @ts-expect-error: a plain JavaScript build script, without type declarations
import { NOTICES_FILE, ourCopyright, readInventory, renderNotices } from './notices.mjs';

/** The owner's copyright line, decided 8 December 2026. The credits page and the notices file read it from NOTICE. */
const COPYRIGHT = 'Copyright (C) 2026 The UseThisKit authors';

test('NOTICE carries the copyright line, and no placeholder is left', async () => {
  const notice = readFileSync(join(root, 'NOTICE'), 'utf8');
  assert.equal(await ourCopyright(), COPYRIGHT);
  assert.doesNotMatch(notice, /PLACEHOLDER|\[YEAR\]|\[COPYRIGHT HOLDER\]/);
});

test('the notices file names our copyright line', async () => {
  assert.ok((await renderNotices()).includes(`UseThisKit is ${COPYRIGHT}.`));
});

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const json = (file: string) => JSON.parse(readFileSync(join(root, file), 'utf8'));

interface Entry {
  name: string;
  package?: string;
  version?: string;
  license: string;
  licenseFiles?: string[];
}

test('THIRD-PARTY-NOTICES.txt is made from the current inventory', async () => {
  const clean = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trimEnd();
  const committed = clean(readFileSync(join(root, NOTICES_FILE), 'utf8'));
  assert.equal(committed, clean(await renderNotices()), 'Run: node packages/tool-sdk/src/notices.mjs');
});

test('every package the site sends to browsers is in the inventory, at the installed version', async () => {
  const inventory = await readInventory();
  const shipped: Entry[] = inventory.shipped;
  const known: Entry[] = [...shipped, ...inventory.buildAndTest];
  // The packages whose dependencies end up in the built site. Development tools are listed apart.
  for (const pkg of ['packages/ui', 'packages/tool-sdk', 'packages/pdf-engine', 'packages/face-finder', 'packages/heic-decoder', 'apps/web']) {
    const deps: Record<string, string> = json(`${pkg}/package.json`).dependencies ?? {};
    for (const [name, wanted] of Object.entries(deps)) {
      if (wanted.startsWith('workspace:')) continue;
      const entry = known.find((e) => e.package === name);
      assert.ok(entry, `${pkg} depends on ${name}, which is not in third-party/inventory.json`);
      const installed = json(`${pkg}/node_modules/${name}/package.json`).version;
      assert.equal(entry.version, installed, `${name}: the inventory says ${entry.version}, ${installed} is installed`);
    }
  }
});

test('every shipped entry names a licence file that exists', async () => {
  const inventory = await readInventory();
  for (const entry of inventory.shipped as Entry[]) {
    assert.ok(entry.licenseFiles?.length, `${entry.name} has no licenseFiles in third-party/inventory.json`);
    for (const file of entry.licenseFiles) assert.ok(existsSync(join(root, file)), `${entry.name}: ${file} does not exist`);
  }
});

test('LICENSE is the GNU AGPL version 3, unaltered at its start and end', () => {
  const text = readFileSync(join(root, 'LICENSE'), 'utf8');
  assert.match(text, /^\s+GNU AFFERO GENERAL PUBLIC LICENSE\n\s+Version 3, 19 November 2007\n/);
  // The FSF's file has said http:// and, more recently, https:// here. Both are the official text.
  assert.match(text, /<https?:\/\/www\.gnu\.org\/licenses\/>\.\s*$/);
  assert.equal(text.split('\n').length, 662);
});
