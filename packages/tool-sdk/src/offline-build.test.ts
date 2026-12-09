// SPDX-License-Identifier: AGPL-3.0-or-later
// What goes into the offline copy, and what stays out (docs/SECURITY-MODEL.md#the-offline-copy).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
// @ts-ignore: a plain JavaScript module, shared with the build
import { addressOf, groupOf, offlineList, writeOfflineWorker } from './offline-build.mjs';

function site(files: Record<string, string | Buffer>): string {
  const dir = mkdtempSync(join(tmpdir(), 'offline-list-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

const sample = () =>
  site({
    'index.html': '<h1>home</h1>',
    'merge-pdf/index.html': '<h1>merge, a longer page</h1>',
    '404.html': '<h1>not found, the longest page of all</h1>',
    '_astro/site.abc.js': 'x',
    '_tool/merge-pdf.123.html': Buffer.alloc(3000, 1),
    '_engine/engine.456.wasm': Buffer.alloc(2 * 1024 * 1024, 2),
    'manifest.webmanifest': '{}',
    // What a host or a search engine needs, and a visitor's device does not:
    'sw.js': 'old worker',
    '_headers': '/*\n  X: y\n',
    'robots.txt': 'User-agent: *',
    'sitemap.xml': '<urlset/>',
    'og.png': Buffer.alloc(500, 3),
  });

test('a file is listed under the address it is served at', () => {
  assert.equal(addressOf('index.html'), '/');
  assert.equal(addressOf('merge-pdf/index.html'), '/merge-pdf/');
  assert.equal(addressOf('merge-pdf\\index.html'), '/merge-pdf/');
  assert.equal(addressOf('404.html'), '/404.html');
  assert.equal(addressOf('_astro/site.abc.js'), '/_astro/site.abc.js');
});

test('the list holds what a visitor needs, small files first, each with its fingerprint', async () => {
  const dir = sample();
  try {
    const list = await offlineList(dir);
    assert.deepEqual(
      list.files.map((f: { path: string }) => f.path),
      ['/_astro/site.abc.js', '/manifest.webmanifest', '/', '/merge-pdf/', '/404.html', '/_tool/merge-pdf.123.html', '/_engine/engine.456.wasm'],
    );
    const home = list.files.find((f: { path: string }) => f.path === '/');
    assert.equal(home.sha256, createHash('sha256').update('<h1>home</h1>').digest('hex'));
    assert.equal(home.bytes, 13);
    assert.equal(list.notFound, '/404.html');
    assert.match(list.version, /^[0-9a-f]{12}$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the version is the content: the same files give the same name, any change gives a new one', async () => {
  const one = sample();
  const two = sample();
  try {
    const first = await offlineList(one);
    assert.equal((await offlineList(two)).version, first.version);
    writeFileSync(join(two, 'merge-pdf/index.html'), '<h1>merge, a changed page!</h1>');
    assert.notEqual((await offlineList(two)).version, first.version);
    // A change to a file that is left out changes nothing.
    writeFileSync(join(one, 'sitemap.xml'), '<urlset><url/></urlset>');
    assert.equal((await offlineList(one)).version, first.version);
  } finally {
    rmSync(one, { recursive: true, force: true });
    rmSync(two, { recursive: true, force: true });
  }
});

test('a site without a "not found" page says so', async () => {
  const dir = site({ 'index.html': 'x' });
  try {
    assert.equal((await offlineList(dir)).notFound, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the worker file carries the list, names no other site and loads no other script', async () => {
  const dir = sample();
  try {
    const list = await writeOfflineWorker(dir);
    const worker = readFileSync(join(dir, 'sw.js'), 'utf8');
    assert.ok(worker.startsWith('// SPDX-License-Identifier: AGPL-3.0-or-later'));
    assert.ok(worker.includes(list.version));
    for (const file of list.files) assert.ok(worker.includes(`"${file.path}"`) && worker.includes(file.sha256), file.path);
    for (const out of ['/sw.js', '/_headers', '/robots.txt', '/sitemap.xml', '/og.png']) assert.ok(!worker.includes(`"${out}"`), out);
    assert.ok(!/https?:\/\//.test(worker), 'no address of any site is written into it');
    assert.ok(!worker.includes('importScripts'));
    // Writing it again over the old one gives the same file: the worker never lists itself.
    assert.equal((await writeOfflineWorker(dir)).version, list.version);
    assert.equal(readFileSync(join(dir, 'sw.js'), 'utf8'), worker);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('each file belongs to the shared group, to English, or to one other language (docs/ARCHITECTURE.md#languages)', () => {
  const codes = ['es', 'fr'];
  assert.equal(groupOf('/_astro/site.abc.js', codes), '');
  assert.equal(groupOf('/_engine/mupdf.123.wasm', codes), '');
  assert.equal(groupOf('/404.html', codes), '');
  assert.equal(groupOf('/manifest.webmanifest', codes), '');
  assert.equal(groupOf('/', codes), 'en');
  assert.equal(groupOf('/merge-pdf/', codes), 'en');
  assert.equal(groupOf('/_tool/merge-pdf.123.html', codes), 'en');
  assert.equal(groupOf('/es/', codes), 'es');
  assert.equal(groupOf('/es/merge-pdf/', codes), 'es');
  assert.equal(groupOf('/_tool/es/merge-pdf.123.html', codes), 'es');
  assert.equal(groupOf('/fr/tools/', codes), 'fr');
  // A language that is not listed is not a folder of its own.
  assert.equal(groupOf('/de/', codes), 'en');
  // A file fetched only on demand belongs to no language.
  assert.equal(groupOf('/_ondemand/faces-model.abc.onnx', codes), '');
});

test('files fetched only on demand are on a second list, with their fingerprints, and not on the first', async () => {
  const dir = site({ 'index.html': '<h1>home</h1>', '_ondemand/faces-model.abc.onnx': Buffer.alloc(4000, 7), '_ondemand/faces-worker.def.js': 'worker' });
  try {
    const list = await offlineList(dir);
    assert.deepEqual(list.files.map((f: { path: string }) => f.path), ['/']);
    assert.deepEqual(list.later.map((f: { path: string }) => f.path), ['/_ondemand/faces-worker.def.js', '/_ondemand/faces-model.abc.onnx']);
    assert.equal(list.later[1].sha256, createHash('sha256').update(Buffer.alloc(4000, 7)).digest('hex'));
    // Both lists count for the version: a changed on-demand file is a new version.
    const before = list.version;
    writeFileSync(join(dir, '_ondemand/faces-worker.def.js'), 'worker, changed');
    assert.notEqual((await offlineList(dir)).version, before);
    // The worker carries the second list.
    await writeOfflineWorker(dir);
    const worker = readFileSync(join(dir, 'sw.js'), 'utf8');
    assert.match(worker, /later: \[\s*\[\s*"\/_ondemand\/faces-worker\.def\.js"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
