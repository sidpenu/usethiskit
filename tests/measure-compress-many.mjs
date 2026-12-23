// SPDX-License-Identifier: AGPL-3.0-or-later
// Measures Compress PDF with ten PDFs of a few MB each, at iPhone and Android screen sizes: how long until every
// row has its copy, and, in Chromium, how much memory the whole browser uses at its peak.
// The PDFs are made up here (photos of noise, two pages each). Nothing real is used.
//
//   pnpm build:test && node tests/measure-compress-many.mjs [one]
//
// With "one", the first of the PDFs alone, on the one-file screen, for comparison.
import { chromium, devices, webkit } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { picture } from '@usethiskit/pdf-engine/fixtures';
import { imagesToPdf } from '@usethiskit/pdf-engine';
import { startServer } from '../scripts/serve.mjs';

const ONE = process.argv[2] === 'one';
const COUNT = 10;
const dir = join(tmpdir(), 'usethiskit-compress-many');
mkdirSync(dir, { recursive: true });
const files = [];
for (let n = 1; n <= COUNT; n++) {
  const path = join(dir, `document-${n}.pdf`);
  writeFileSync(path, imagesToPdf([await picture(2600, 1800, 'jpeg', n * 7), await picture(2600, 1800, 'jpeg', n * 7 + 1)], { paper: 'image', margin: 0 }));
  files.push(path);
}
const total = files.reduce((sum, f) => sum + statSync(f).size, 0);
console.log(`${COUNT} PDFs, ${(total / 1048576).toFixed(1)} MB together, ${(total / COUNT / 1048576).toFixed(2)} MB each`);

/** The memory of a browser and every process it started, in MB (Windows). */
function treeMemory(pid) {
  const out = execFileSync('powershell', ['-NoProfile', '-Command', `$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize; $ids = @(${pid}); do { $n = $ids.Count; $ids = @($ids + ($all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId)) | Select-Object -Unique } while ($ids.Count -gt $n); ($all | Where-Object { $ids -contains $_.ProcessId } | Measure-Object WorkingSetSize -Sum).Sum`], { encoding: 'utf8' });
  return Math.round(Number(out.trim()) / 1048576);
}

const { origin, close } = await startServer(0);
try {
  for (const [label, engine, device] of [['Android size (Chromium)', chromium, devices['Pixel 7']], ['iPhone size (WebKit)', webkit, devices['iPhone 15']]]) {
    // Started as a server, so that its process, and those it starts, can be measured.
    const server = await engine.launchServer();
    const browser = await engine.connect(server.wsEndpoint());
    const pid = engine === chromium ? server.process().pid : undefined;
    const page = await (await browser.newContext(device)).newPage();
    await page.goto(`${origin}/compress-pdf/`);
    const frame = page.frameLocator('iframe.toolframe__frame');
    await frame.locator('input[type=file]').first().waitFor({ state: 'attached' });
    await frame.locator('.drop').first().waitFor();
    const idle = pid ? treeMemory(pid) : null;
    let peak = idle ?? 0;
    let sampling = !!pid;
    const sampler = (async () => {
      while (sampling) {
        peak = Math.max(peak, treeMemory(pid));
        await new Promise((r) => setTimeout(r, 300));
      }
    })();
    const started = Date.now();
    if (ONE) {
      await frame.locator('input[type=file]').first().setInputFiles(files[0]);
      await frame.locator('.smallresult__text', { hasText: 'Checked after saving' }).waitFor({ timeout: 600_000 });
      // The background measuring for estimates and the preview, as a person would wait for them.
      await page.waitForTimeout(8000);
      sampling = false;
      await sampler;
      console.log(`${label}, one PDF: copy made after ${((Date.now() - started) / 1000).toFixed(1)} s.` + (pid ? ` Browser memory: ${idle} MB with the tool open, ${peak} MB at most while working.` : ''));
      await browser.close();
      await server.close();
      continue;
    }
    await frame.locator('input[type=file]').first().setInputFiles(files);
    await frame.locator('.manyrow').nth(COUNT - 1).waitFor();
    // Wait until no row is still working.
    const busy = frame.locator('.manyform .sizeline[data-state="waiting"], .manyform .sizeline[data-state="updating"]');
    while ((await busy.count()) > 0) await page.waitForTimeout(250);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const saved = await frame.locator('.manytotal .sizeline__saved').innerText();
    const rows = await frame.locator('.manyrow .sizeline__saved').count();
    sampling = false;
    await sampler;
    console.log(`${label}: ${rows} of ${COUNT} rows with a smaller copy after ${seconds} s, total ${saved}.` + (pid ? ` Browser memory: ${idle} MB with the tool open, ${peak} MB at most while working.` : ' Memory not measured in WebKit.'));
    await browser.close();
    await server.close();
  }
} finally {
  await close();
}
