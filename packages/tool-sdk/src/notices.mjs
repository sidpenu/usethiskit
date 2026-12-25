// SPDX-License-Identifier: AGPL-3.0-or-later
// Writes the licence notices of everything UseThisKit ships, from third-party/inventory.json.
//
//   node packages/tool-sdk/src/notices.mjs            write THIRD-PARTY-NOTICES.txt and the site's /licenses/ files
//   node packages/tool-sdk/src/notices.mjs --check    fail if THIRD-PARTY-NOTICES.txt differs from the inventory
//
// Output:
//   THIRD-PARTY-NOTICES.txt                               at the root of the repository, committed
//   apps/web/public/licenses/third-party-notices.txt      the same text, served with the site
//   apps/web/public/licenses/agpl-3.0.txt                 the licence of UseThisKit (a copy of LICENSE)
//   apps/web/public/licenses/notice.txt                   UseThisKit's own copyright notice (a copy of NOTICE)
//
// The credits page (apps/web/src/views/OpenSource.astro) reads the inventory itself, so the page,
// this file and the inventory cannot disagree. notices.test.ts checks that the committed file is current
// and that every package the site's code depends on is in the inventory.

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt';
const RULE = '='.repeat(78);
const THIN = '-'.repeat(78);

/** Our own copyright line, as written in NOTICE. */
export async function ourCopyright() {
  const line = (await readFile(join(root, 'NOTICE'), 'utf8')).split(/\r?\n/).find((l) => l.startsWith('Copyright (C) '));
  if (!line) throw new Error('NOTICE has no line starting "Copyright (C) "');
  return line.trim();
}

export async function readInventory() {
  return JSON.parse(await readFile(join(root, 'third-party/inventory.json'), 'utf8'));
}

/** Line endings as LF, no trailing spaces, so the result does not depend on how Git checked files out. */
const clean = (text) => text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trimEnd();

/** The text of THIRD-PARTY-NOTICES.txt, made from the inventory and the licence files it names. */
export async function renderNotices(inventory) {
  inventory ??= await readInventory();
  const out = [
    'UseThisKit: third-party notices',
    '',
    `UseThisKit is ${await ourCopyright()}.`,
    '',
    'UseThisKit is free software under the GNU Affero General Public License, version 3 or (at',
    'your option) any later version. Its own copyright notice is in NOTICE and its licence in',
    'LICENSE. This file lists the work of other people that the site sends to visitors\' browsers,',
    'with the notice and licence text each one asks for.',
    '',
    'Made by packages/tool-sdk/src/notices.mjs from third-party/inventory.json. Do not edit by hand.',
    'The site serves the same text at /licenses/third-party-notices.txt.',
  ];
  for (const entry of inventory.shipped) {
    out.push('', RULE, `${entry.name}${entry.version ? ` ${entry.version}` : ''}`, `Licence: ${entry.license}`, `Source: ${entry.source}`, `Used for: ${entry.role}`);
    if (entry.onlyWhenUsed) out.push(`Sent to a visitor: ${entry.onlyWhenUsed}`);
    out.push(`Changes: ${entry.changes}`, `Notice: ${entry.attribution}`);
    if (entry.correspondingSource) {
      const s = entry.correspondingSource;
      out.push('', 'Source code of this component:', `  MuPDF: ${s.mupdf}`, `  MuPDF.js: ${s.wrapper}`);
    }
    // A part whose whole build recipe is public names each piece of it (libheif).
    if (entry.sourceCode) out.push('', 'Source code of this component, and how it was built:', ...entry.sourceCode.parts.map((part) => `  ${part}`));
    if (entry.bundled) {
      out.push('', 'Compiled into this component, each under its own licence:');
      for (const part of [...entry.bundled.libraries, ...entry.bundled.fonts]) {
        out.push('', `  ${part.name}`, `    Licence: ${part.license}`, `    Source: ${part.source}`, `    Notice: ${part.notice}`);
      }
      out.push('', `  ${entry.bundled.note}`);
    }
    for (const file of entry.licenseFiles ?? []) {
      const path = join(root, file);
      if (!existsSync(path)) throw new Error(`${entry.name}: the licence file ${file} named in third-party/inventory.json does not exist. Run pnpm install, or fix the inventory.`);
      out.push('', THIN, `${file.replace(/^.*node_modules\//, '')}:`, '', clean(await readFile(path, 'utf8')));
    }
  }
  out.push('', RULE, 'Used only by the tests, not sent to visitors', '');
  for (const entry of inventory.testData ?? []) out.push(`${entry.name} (${entry.license}), ${entry.source}`);
  out.push('', 'Tools used to build and test the site (not sent to visitors) are listed in third-party/inventory.json.', '');
  return out.join('\n');
}

/** Writes the root file and the files the site serves under /licenses/. */
export async function writeNotices() {
  const text = await renderNotices();
  await writeFile(join(root, NOTICES_FILE), text);
  const dir = join(root, 'apps/web/public/licenses');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'third-party-notices.txt'), text);
  await writeFile(join(dir, 'agpl-3.0.txt'), await readFile(join(root, 'LICENSE')));
  await writeFile(join(dir, 'notice.txt'), await readFile(join(root, 'NOTICE')));
  return text;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const now = existsSync(join(root, NOTICES_FILE)) ? clean(await readFile(join(root, NOTICES_FILE), 'utf8')) : '';
    if (now !== clean(await renderNotices())) {
      console.error(`${NOTICES_FILE} is out of date. Run: node packages/tool-sdk/src/notices.mjs`);
      process.exit(1);
    }
    console.log(`${NOTICES_FILE} matches third-party/inventory.json`);
  } else {
    const text = await writeNotices();
    console.log(`Wrote ${NOTICES_FILE} and apps/web/public/licenses/ (${Math.round(text.length / 1024)} KB of notices)`);
  }
}
