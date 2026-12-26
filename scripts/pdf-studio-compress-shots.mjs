// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF Studio on a phone, the tool that was called Shrink and is called Compress now: its row of tools and its slim
// line, in all six languages, at iPhone size (the narrower of the two), to see that the word fits the button.
// Run after `pnpm build`: node scripts/pdf-studio-compress-shots.mjs. Pictures go to docs/design/pdf-studio-compress/.
import { devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/pdf-studio-compress');
mkdirSync(outDir, { recursive: true });
const pdf = join(root, 'tests/fixtures/out/alpha.pdf');

const { origin, close } = await startServer(0);
try {
  const browser = await webkit.launch();
  const context = await browser.newContext({ ...devices['iPhone 15'] });
  const page = await context.newPage();
  const frame = page.frameLocator('iframe.toolframe__frame');
  for (const lang of ['', 'es', 'fr', 'hi', 'ru', 'ja']) {
    await page.goto(`${origin}/${lang ? `${lang}/` : ''}pdf-studio/`);
    await frame.locator('.drop').first().waitFor();
    await frame.locator('input[type=file]').first().setInputFiles([pdf]);
    await frame.locator('.st-card img:not([hidden])').first().waitFor();
    await frame.locator('.st-ptool[data-tool="shrink"]').click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(outDir, `iphone-${lang || 'en'}.png`) });
  }
  await browser.close();
} finally {
  await close();
}
