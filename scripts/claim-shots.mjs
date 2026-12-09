// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of the owner's headline claim ("100% secure and private", AGENTS.md) where it appears: the homepage,
// a tool page's promise tags and the privacy page, at desktop, iPhone and Android sizes.
//
//   pnpm build && node scripts/claim-shots.mjs [lang]
//
// Pictures go to docs/design/secure-claim/<page>-<size>[-<lang>].png.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lang = process.argv[2] ?? '';
const outDir = join(root, 'docs/design/secure-claim');
mkdirSync(outDir, { recursive: true });

const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];
const pages = [
  { name: 'home', path: '' },
  { name: 'compress-image', path: 'compress-image/', wait: '.promisechips' },
  { name: 'privacy', path: 'privacy/' },
];

const { origin, close } = await startServer(0);
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    const context = await browser.newContext(size.options);
    const page = await context.newPage();
    for (const p of pages) {
      await page.goto(`${origin}/${lang ? `${lang}/` : ''}${p.path}`);
      if (p.wait) await page.frameLocator('iframe.toolframe__frame').locator(p.wait).first().waitFor({ timeout: 20000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(outDir, `${p.name}-${size.name}${lang ? `-${lang}` : ''}.png`) });
    }
    await browser.close();
  }
} finally {
  await close();
}
