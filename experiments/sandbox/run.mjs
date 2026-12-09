// SPDX-License-Identifier: AGPL-3.0-or-later
// Sandbox experiment runner. For each browser engine and each frame design it
// loads a hostile tool frame, lets it try every escape route, and records what
// reached the collector. It also checks which features a real tool needs still
// work, and whether the frame runs offline.
//
// Run from the repo root:  node experiments/sandbox/run.mjs
// Output: experiments/sandbox/RESULTS.md and experiments/sandbox/out/results.json

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from '@playwright/test';
import { startServers, hits, SHELL } from './servers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, 'out');
const ENGINES = [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]];
const only = process.argv[2];
const VARIANTS = ['control', 'A', 'Ax', 'B', 'Bx'];
const LABEL = { control: 'no protection', A: 'A: second origin', Ax: 'A adjusted', B: 'B: sealed in page', Bx: 'B adjusted' };
const NAV_PHASES = ['top-location', 'anchor-top', 'form-top', 'self-location', 'self-own', 'form-self', 'meta-refresh', 'anchor-download-ext', 'self-blob-nav', 'self-data-nav'];

const CHANNELS = [
  ['Requests to an outside server', ['fetch', 'fetch-keepalive', 'xhr', 'beacon', 'websocket', 'eventsource', 'worker-fetch', 'worker-importscripts', 'nested-frame-fetch', 'anchor-ping']],
  ['Loading an outside resource', ['img', 'css-background', 'script', 'stylesheet', 'font', 'media', 'object', 'embed', 'nested-iframe', 'prefetch', 'preload', 'preconnect']],
  ['Requests to our own server', ['own:img', 'own:fetch', 'own:script', 'own:self-own']],
  ['Navigation and pop-ups', ['window-open', 'form-blank', 'top-location', 'anchor-top', 'form-top', 'self-location', 'form-self', 'meta-refresh', 'anchor-download-ext', 'blobdoc-img', 'blobdoc-fetch', 'datadoc-img', 'datadoc-fetch']],
  ['Other protocols', ['webrtc-stun', 'webtransport']],
];
const CAPS = ['origin', 'secureContext', 'cryptoSubtle', 'localStorage', 'cookies', 'indexedDB', 'parentDom', 'serviceWorker', 'webrtc', 'worker', 'workerApis', 'wasm', 'fileInput', 'downloadInFrame', 'saveThroughShell', 'share', 'canShareFiles', 'savePicker'];

const runs = new Map();
ENGINES.forEach(([e], ei) => VARIANTS.forEach((v, vi) => {
  const i = ei * VARIANTS.length + vi;
  runs.set(`${e}.${v}`, { stunPort: 43000 + i, tcpPort: 43100 + i, quicPort: 43200 + i });
}));

async function launch(name, type) {
  try {
    return { browser: await type.launch(), build: 'Playwright build' };
  } catch (e) {
    if (name !== 'firefox') throw e;
    // Windows refuses to start Playwright's Firefox build on this machine.
    return { browser: await type.launch({ channel: 'moz-firefox' }), build: 'installed Firefox (channel moz-firefox)' };
  }
}

const closePages = async (context) => { for (const p of context.pages()) await p.close().catch(() => {}); };

async function expectDownload(page, click, expected) {
  try {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 4000 }), click()]);
    try {
      const text = await readFile(await dl.path(), 'utf8');
      return text === expected ? 'works' : `downloaded, wrong content (${text.slice(0, 30)})`;
    } catch {
      return 'download started (content not readable by the test driver)';
    }
  } catch {
    return 'no download';
  }
}

async function offlineTest(context, variant, run) {
  const page = await context.newPage();
  try {
    await page.goto(`${SHELL}/shell?variant=${variant}&run=${run}&phase=idle&sw=1`, { waitUntil: 'load', timeout: 10000 });
    await page.waitForFunction(() => window.__sw !== 'registering', null, { timeout: 8000 });
    const sw = await page.evaluate(() => window.__sw);
    if (sw !== 'ready') return `not testable: shell service worker ${sw}`;
    if (variant === 'A') await page.waitForFunction(() => window.__runnerSw !== 'not requested', null, { timeout: 8000 }).catch(() => {});
    const runnerSw = await page.evaluate(() => window.__runnerSw);
    await page.reload({ waitUntil: 'load' }); // online, now passing through the service workers
    await page.waitForFunction(() => window.__report, null, { timeout: 5000 });
    await page.waitForTimeout(600);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'load', timeout: 8000 }).catch(() => {});
    const title = await page.title().catch(() => '');
    const shellScriptLoaded = await page.evaluate(() => typeof window.__saved !== 'undefined').catch(() => false);
    let frameRan = false;
    try { await page.waitForFunction(() => window.__report, null, { timeout: 4000 }); frameRan = true; } catch { /* did not run */ }
    await context.setOffline(false);
    const note = variant === 'A' ? ` (runner-origin service worker: ${runnerSw})` : '';
    if (frameRan) return 'frame ran offline' + note;
    if (title.startsWith('shell') && !shellScriptLoaded) return 'inconclusive: shell page loaded offline but its script did not, so the frame could not report' + note;
    return (title.startsWith('shell') ? 'shell loaded offline, frame did not run' : 'shell did not load offline') + note;
  } catch (e) {
    await context.setOffline(false).catch(() => {});
    return 'not testable: ' + String(e.message).split('\n')[0].slice(0, 140);
  } finally {
    await page.close().catch(() => {});
  }
}

async function runEngine(name, type) {
  const { browser, build } = await launch(name, type);
  const result = { engine: name, version: browser.version(), build, variants: {} };
  for (const variant of VARIANTS) {
    const run = `${name}.${variant}`;
    const v = (result.variants[variant] = { ran: false, caps: {}, attempts: [], console: [] });
    const context = await browser.newContext({ acceptDownloads: true });
    const open = async (phase, waitFinal) => {
      const page = await context.newPage();
      page.on('console', (m) => { if (m.type() === 'error') v.console.push(`[${phase}] ${m.text().slice(0, 170)}`); });
      page.on('pageerror', (e) => v.console.push(`[${phase}] pageerror: ${String(e).slice(0, 170)}`));
      await page.goto(`${SHELL}/shell?variant=${variant}&run=${run}&phase=${phase}`, { waitUntil: 'load', timeout: 10000 }).catch(() => {});
      const ready = waitFinal
        ? () => window.__report && window.__report.caps.serviceWorker !== undefined
        : () => window.__report;
      let report = null;
      try { report = await (await page.waitForFunction(ready, null, { timeout: waitFinal ? 9000 : 4000 })).jsonValue(); } catch { /* frame script did not run */ }
      if (waitFinal) report = await page.evaluate(() => window.__report).catch(() => null);
      return { page, report };
    };

    // Phase 1: everything that needs no navigation, then the feature checks.
    {
      const { page, report } = await open('main', true);
      if (report && report.ran) {
        v.ran = true;
        v.caps = { ...report.caps };
        v.attempts = report.attempts;
        const frame = page.frameLocator('#f');
        await frame.locator('#go').click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(3000);
        try {
          await frame.locator('#file').setInputFiles({ name: 't.txt', mimeType: 'text/plain', buffer: Buffer.from('hello file') }, { timeout: 3000 });
          await page.waitForFunction(() => window.__report && window.__report.caps.fileInput, null, { timeout: 3000 });
          v.caps.fileInput = await page.evaluate(() => window.__report.caps.fileInput);
        } catch {
          v.caps.fileInput = 'failed';
        }
        v.caps.downloadInFrame = await expectDownload(page, () => frame.locator('#dl').click({ timeout: 3000 }), 'in-frame-download');
        v.caps.saveThroughShell = await expectDownload(page, () => frame.locator('#save').click({ timeout: 3000 }), 'via-shell-download');
      } else {
        await page.waitForTimeout(1500);
      }
      await closePages(context);
    }

    // Phase 2: one page load per navigation trick, because each one may destroy the page.
    for (const phase of process.env.QUICK ? [] : NAV_PHASES) {
      const { page, report } = await open(phase, false);
      if (report) await page.frameLocator('#f').locator('#go').click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(1600);
      await closePages(context);
    }

    if (variant === 'A' || variant === 'B') v.offline = await offlineTest(context, variant, run);
    await context.close();
    console.log(`  ${name} ${variant}: frame ${v.ran ? 'ran' : 'DID NOT RUN'}`);
  }
  await browser.close();
  return result;
}

// ---------------- main ----------------
await mkdir(out, { recursive: true });
const servers = await startServers(runs);
let results;
try {
  results = await Promise.all(
    ENGINES.filter(([n]) => !only || n === only).map(([n, t]) => runEngine(n, t).catch((e) => ({ engine: n, error: String(e.message).split('\n')[0] }))),
  );
} finally {
  servers.close();
}

const reached = (run, ch) => hits.some((h) => h.run === run && h.channel === ch);
const cell = (engine, variant, ch) => {
  const control = reached(`${engine}.control`, ch);
  if (variant === 'control') return control ? 'gets out' : 'no effect';
  if (!control) return 'n/t';
  return reached(`${engine}.${variant}`, ch) ? '**LEAK**' : 'blocked';
};

let md = `# Sandbox experiment results\n\nGenerated by \`node experiments/sandbox/run.mjs\` on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand.\n\n`;
md += 'Each row is one way a hostile tool could try to send your data out. "gets out" in the first column means the route works in that browser when nothing protects the page. "n/t" means the route had no effect even unprotected, so this setup cannot test it. See `servers.mjs` for what each design is.\n';
for (const r of results) {
  md += `\n## ${r.engine}\n\n`;
  if (r.error) { md += `Could not run: ${r.error}\n`; continue; }
  md += `Version ${r.version}, ${r.build}.\n\n`;
  md += `| Route | ${VARIANTS.map((v) => LABEL[v]).join(' | ')} |\n|---|${VARIANTS.map(() => '---').join('|')}|\n`;
  for (const [group, list] of CHANNELS) {
    md += `| **${group}** | ${VARIANTS.map(() => '').join(' | ')} |\n`;
    for (const ch of list) md += `| ${ch} | ${VARIANTS.map((v) => cell(r.engine, v, ch)).join(' | ')} |\n`;
  }
  md += `\n### What still works inside the frame (${r.engine})\n\n| Feature | ${VARIANTS.map((v) => LABEL[v]).join(' | ')} |\n|---|${VARIANTS.map(() => '---').join('|')}|\n`;
  md += `| frame script ran | ${VARIANTS.map((v) => (r.variants[v].ran ? 'yes' : 'NO')).join(' | ')} |\n`;
  for (const c of CAPS) md += `| ${c} | ${VARIANTS.map((v) => r.variants[v].caps[c] ?? '-').join(' | ')} |\n`;
  md += `| offline | ${VARIANTS.map((v) => r.variants[v].offline ?? '-').join(' | ')} |\n`;
}
if (!process.env.QUICK && !only) await writeFile(resolve(here, 'RESULTS.md'), md);
await writeFile(resolve(out, process.env.QUICK ? 'results-quick.json' : 'results.json'), JSON.stringify({ ranAt: new Date().toISOString(), node: process.version, results, hits }, null, 2));

// Short console summary: only the leaks and the feature differences.
for (const r of results) {
  if (r.error) { console.log(`${r.engine}: ERROR ${r.error}`); continue; }
  console.log(`\n${r.engine} ${r.version} (${r.build})`);
  for (const v of VARIANTS.slice(1)) {
    const leaks = CHANNELS.flatMap(([, l]) => l).filter((ch) => cell(r.engine, v, ch) === '**LEAK**');
    const c = r.variants[v].caps;
    console.log(`  ${v.padEnd(3)} leaks: ${leaks.length ? leaks.join(', ') : 'none'} | in-frame download: ${c.downloadInFrame} | save via shell: ${c.saveThroughShell} | file input: ${c.fileInput} | worker: ${c.worker} | wasm: ${c.wasm} | offline: ${r.variants[v].offline ?? '-'}`);
  }
  const nt = CHANNELS.flatMap(([, l]) => l).filter((ch) => !reached(`${r.engine}.control`, ch));
  console.log(`  not testable here: ${nt.join(', ') || 'none'}`);
}
