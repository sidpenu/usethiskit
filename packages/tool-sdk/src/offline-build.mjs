// SPDX-License-Identifier: AGPL-3.0-or-later
// Writes the offline worker into a built site (docs/SECURITY-MODEL.md#the-offline-copy).
//
//   node packages/tool-sdk/src/offline-build.mjs [folder]     default: apps/web/dist
//
// It lists the files a visitor's device needs, records a SHA-256 fingerprint of
// each, and writes them into sw.js together with the worker from offline-sw.ts.
// Each file is marked with its group (docs/ARCHITECTURE.md#languages): shared by every page, English,
// or one other language. A visitor's device keeps the shared files and only the
// languages that visitor has opened.
// Run it last. A file changed afterwards no longer matches its fingerprint, and
// the worker will refuse to keep a copy of the site.

import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OFFLINE_WORKER_PATH } from './policy.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');

/**
 * Files kept only once a tool has used them (docs/SECURITY-MODEL.md#the-offline-copy of 8 December 2026). They are
 * on the list, with their fingerprints, but the copy does not fetch them in advance.
 */
export const ON_DEMAND = /^\/_ondemand\//;

/** Files a host or a search engine needs, and a visitor's device does not. */
const LEFT_OUT = [/^\/sw\.js$/, /^\/_headers$/, /^\/_redirects$/, /^\/robots\.txt$/, /^\/sitemap[^/]*\.xml$/, /^\/og\.png$/];

/** The codes of the languages other than English that have folders of their own (apps/web/src/languages.ts). */
async function otherLanguageCodes() {
  const file = join(root, 'apps/web/src/languages.ts');
  if (!existsSync(file)) return [];
  const { languages } = await import(pathToFileURL(file).href);
  return languages.filter((l) => l.code !== 'en').map((l) => l.code);
}

/**
 * The group a file belongs to: '' for files every page needs (scripts, styles, icons, the engine, the
 * "not found" page), 'en' for English pages and frames, or the code of another language.
 */
export function groupOf(path, codes) {
  const first = path.split('/')[1] ?? '';
  if (codes.includes(first)) return first;
  if (first === '_tool') {
    const second = path.split('/')[2] ?? '';
    return codes.includes(second) ? second : 'en';
  }
  // A page is its folder (/merge-pdf/). Everything else with a file name is shared.
  return path.endsWith('/') ? 'en' : '';
}

/** The address a file is served at. A folder's index.html is the folder itself (docs/SEARCH-GUIDE.md#addresses). */
export function addressOf(file) {
  const path = '/' + file.split('\\').join('/');
  return path.endsWith('/index.html') ? path.slice(0, -'index.html'.length) : path;
}

async function filesIn(dir, prefix = '') {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await filesIn(join(dir, entry.name), name)));
    else if (entry.isFile()) out.push(name);
  }
  return out;
}

/** Everything the offline worker must keep for this build, small files first, and a name for the version. */
export async function offlineList(dist, codes) {
  codes ??= await otherLanguageCodes();
  const files = [];
  for (const file of await filesIn(dist)) {
    const path = addressOf(file);
    if (LEFT_OUT.some((rule) => rule.test(path))) continue;
    const bytes = await readFile(join(dist, file));
    files.push({ path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, group: groupOf(path, codes) });
  }
  files.sort((a, b) => a.bytes - b.bytes || (a.path < b.path ? -1 : 1));
  // The version is the content: the same files give the same name, and any change gives a new one.
  const version = createHash('sha256')
    .update(JSON.stringify(files.map((f) => [f.path, f.sha256])))
    .digest('hex')
    .slice(0, 12);
  return {
    version,
    files: files.filter((f) => !ON_DEMAND.test(f.path)),
    later: files.filter((f) => ON_DEMAND.test(f.path)),
    notFound: files.some((f) => f.path === '/404.html') ? '/404.html' : null,
  };
}

/** Writes sw.js into the built site and returns what it lists. */
export async function writeOfflineWorker(dist) {
  const list = await offlineList(dist);
  const result = await build({
    entryPoints: [join(here, 'offline-sw.ts')],
    bundle: true,
    format: 'iife',
    write: false,
    // Left readable on purpose: anyone can open /sw.js and see what it does.
    minify: false,
    platform: 'browser',
    target: ['es2022', 'safari16'],
    legalComments: 'none',
    logLevel: 'warning',
    define: { __OFFLINE__: JSON.stringify({ version: list.version, files: list.files.map((f) => [f.path, f.sha256, f.bytes, f.group]), languages: [...new Set(list.files.map((f) => f.group).filter(Boolean))].sort(), later: list.later.map((f) => [f.path, f.sha256, f.bytes]), notFound: list.notFound }) },
    banner: {
      js: [
        '// SPDX-License-Identifier: AGPL-3.0-or-later',
        '// The offline copy of this site. This worker keeps the files listed below on this device, each one',
        '// checked against its SHA-256 fingerprint, and answers for them when there is no connection.',
        '// The files under "later" are kept only once a tool has used them, checked the same way.',
        '// It keeps nothing else and sends nothing anywhere.',
        '// Written by packages/tool-sdk/src/offline-build.mjs from offline-sw.ts. Do not edit: build the site again.',
      ].join('\n'),
    },
  });
  await writeFile(join(dist, OFFLINE_WORKER_PATH.slice(1)), result.outputFiles[0].text);
  return list;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = resolve(process.argv[2] ?? join(root, 'apps/web/dist'));
  const list = await writeOfflineWorker(dist);
  const sum = (files) => files.reduce((total, f) => total + f.bytes, 0);
  const shared = list.files.filter((f) => f.group === '');
  console.log(`Offline copy ${list.version}: ${list.files.length} files, ${(sum(list.files) / 1e6).toFixed(1)} MB in all, and ${list.later.length} kept once used, ${(sum(list.later) / 1e6).toFixed(1)} MB. Wrote ${OFFLINE_WORKER_PATH.slice(1)}`);
  console.log(`  shared by every language: ${shared.length} files, ${(sum(shared) / 1e6).toFixed(2)} MB`);
  for (const group of [...new Set(list.files.map((f) => f.group).filter(Boolean))].sort()) {
    const own = list.files.filter((f) => f.group === group);
    console.log(`  ${group}: ${own.length} files, ${(sum(own) / 1e6).toFixed(2)} MB of its own`);
  }
}
