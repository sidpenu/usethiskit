// SPDX-License-Identifier: AGPL-3.0-or-later
// Checks a deployed copy of the site against a build of the same commit, and changes nothing
// (docs/HOSTING.md). It only asks for pages, the way a visitor's browser does.
//
//   pnpm build && node tests/make-fixtures.mjs
//   node scripts/check-deploy.mjs https://<project>.pages.dev
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const origin = process.argv[2]?.replace(/\/+$/, '');
if (!origin) {
  console.error('Give the address to check, for example https://usethiskit.pages.dev');
  process.exit(2);
}
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(repo, 'apps/web/dist');
const { chromium } = createRequire(join(repo, 'package.json'))('@playwright/test');
const sha = (b) => createHash('sha256').update(b).digest('hex');
let bad = 0;
const report = (ok, text) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); };

const walk = (dir, pre = '') => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name), `${pre}/${e.name}`) : [`${pre}/${e.name}`]));
const files = walk(dist).filter((f) => f !== '/_headers').map((f) => f.replace(/\/index\.html$/, '/'));

// 1. Every file, byte for byte.
const differ = [], redirected = [], types = {};
const queue = [...files];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let path = queue.shift(); path; path = queue.shift()) {
    const r = await fetch(origin + path);
    const body = Buffer.from(await r.arrayBuffer());
    const local = readFileSync(join(dist, path.endsWith('/') ? `${path}index.html` : path));
    if (sha(body) !== sha(local)) differ.push(`${path} (${r.status})`);
    if (r.redirected) redirected.push(path);
    const ext = path.endsWith('/') ? 'page' : path.split('.').pop();
    (types[ext] ??= new Set()).add(r.headers.get('content-type'));
  }
}));
report(!differ.length, `${files.length} files fetched, ${files.length - differ.length} identical to the build${differ.length ? `. Differ: ${differ.slice(0, 8).join(', ')}` : ''}`);
console.log(`     redirected before arriving: ${redirected.length} (e.g. ${redirected.slice(0, 2).join(', ') || 'none'})`);
for (const [ext, set] of Object.entries(types)) console.log(`     ${ext}: ${[...set].join(' | ')}`);

// 2. Headers, as _headers says.
const rules = [];
for (const line of readFileSync(join(dist, '_headers'), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  if (!line.startsWith(' ')) rules.push({ pattern: line.trim(), headers: [] });
  else rules.at(-1).headers.push([line.slice(0, line.indexOf(':')).trim().toLowerCase(), line.slice(line.indexOf(':') + 1).trim()]);
}
const host = new URL(origin).hostname;
const applies = (pattern, path) => {
  if (pattern.startsWith('https://')) return /^[^.]+\.pages\.dev$/.test(host);
  return pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : path === pattern;
};
const sample = (re) => files.find((f) => re.test(f));
for (const path of ['/', '/merge-pdf/', '/es/', sample(/^\/_tool\/merge-pdf\./), sample(/^\/_tool\/es\/merge-pdf\./), sample(/^\/_engine\//), sample(/^\/_ondemand\/.*wasm/), sample(/^\/_astro\//), '/sw.js']) {
  const r = await fetch(origin + path);
  await r.arrayBuffer();
  const want = {};
  for (const rule of rules) if (applies(rule.pattern, path)) for (const [k, v] of rule.headers) (want[k] ??= []).push(v);
  const wrong = Object.entries(want).filter(([k, v]) => (r.headers.get(k) ?? '') !== v.join(', '));
  report(r.ok && !wrong.length, `headers ${path} ${wrong.map(([k, v]) => `\n       ${k}: wanted "${v.join(', ')}" got "${r.headers.get(k)}"`).join('')}`);
}
const front = await fetch(origin + '/merge-pdf/');
await front.arrayBuffer();
console.log('     all response headers on /merge-pdf/:');
for (const [k, v] of front.headers) console.log(`       ${k}: ${v.slice(0, 160)}`);

// 3. Addresses.
const slash = await fetch(origin + '/merge-pdf', { redirect: 'manual' });
report([301, 308].includes(slash.status) && /\/merge-pdf\/$/.test(slash.headers.get('location') ?? ''), `/merge-pdf sends to /merge-pdf/ (${slash.status})`);
const missing = await fetch(origin + '/no-such-page/');
report(missing.status === 404 && sha(Buffer.from(await missing.arrayBuffer())) === sha(readFileSync(join(dist, '404.html'))), `an unknown address gets our "not found" page (${missing.status})`);
const hidden = await fetch(origin + '/_headers');
report(hidden.status === 404, `/_headers is not served as a file (${hidden.status})`);

// 4. In a real browser.
const browser = await chromium.launch();
const context = await browser.newContext({ acceptDownloads: true });
const elsewhere = [], problems = [];
context.on('request', (q) => { if (!/^(blob|data):/.test(q.url()) && !q.url().startsWith(origin + '/')) elsewhere.push(q.url()); });
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(String(e)));
const step = async (name, run) => { try { const extra = await run(); report(true, `${name}${extra ? `: ${extra}` : ''}`); } catch (e) { report(false, `${name}: ${String(e).split('\n')[0]}`); } };
const tool = async (id) => {
  await page.goto(`${origin}/${id}/`);
  await page.locator('.toolframe.is-ready').waitFor({ timeout: 90_000 });
  const frame = page.frameLocator('iframe.toolframe__frame');
  await frame.locator('.work').waitFor({ timeout: 90_000 });
  return frame;
};
const fixture = (n) => join(repo, 'tests/fixtures/out', n);
await step('offline copy completes', async () => {
  await page.goto(origin + '/');
  await page.waitForFunction(() => document.documentElement.dataset.offline === 'ready', null, { timeout: 180_000 });
  return `version ${await page.evaluate(() => document.documentElement.dataset.offlineVersion)}`;
});
const merge = async () => {
  const frame = await tool('merge-pdf');
  await frame.locator('input[type=file]').first().setInputFiles(['alpha.pdf', 'bravo.pdf'].map(fixture));
  await frame.getByRole('button', { name: 'Merge 2 files' }).click();
  await frame.getByText('Your PDF is ready').waitFor({ timeout: 90_000 });
};
await step('Merge PDF loads its engine and joins two files', merge);
await step('Blur Image finds faces (drawn test faces)', async () => {
  const frame = await tool('blur-image');
  await frame.locator('input[type=file]').first().setInputFiles(fixture('faces.png'));
  await frame.getByRole('button', { name: 'Find faces' }).click();
  const answer = frame.locator('.facefind__answer .notice');
  await answer.waitFor({ timeout: 120_000 });
  const words = (await answer.textContent()) ?? '';
  if (!words.includes('Found 4 faces')) throw new Error(words);
  return 'found 4 of 4';
});
await step('/es/ loads in Spanish', async () => {
  const r = await page.goto(origin + '/es/');
  const lang = await page.locator('html').getAttribute('lang');
  if (!r.ok() || lang !== 'es') throw new Error(`${r.status()} ${lang}`);
  await page.waitForFunction(() => document.documentElement.dataset.offline === 'ready', null, { timeout: 180_000 });
  return await page.locator('h1').innerText();
});
await step('with the connection off, Merge PDF still works', async () => { await context.setOffline(true); await merge(); });
report(!elsewhere.length, `requests to any other host: ${elsewhere.length ? elsewhere.join(', ') : 'none'}`);
report(!(await context.cookies()).length, `cookies set: ${(await context.cookies()).map((c) => c.name).join(', ') || 'none'}`);
console.log(`     console errors: ${problems.length ? [...new Set(problems)].slice(0, 6).join(' | ') : 'none'}`);
await browser.close();
console.log(bad ? `\n${bad} check(s) failed` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
