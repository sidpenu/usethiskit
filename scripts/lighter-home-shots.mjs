// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of the homepage's first screen and its tools, and of the how-to under a tool (docs/DESIGN.md), at desktop, iPhone and
// Android screen sizes, and their heights in pixels.
//
//   pnpm build && node scripts/lighter-home-shots.mjs <before|after> [a built site, when not apps/web/dist]
//
// Pictures go to docs/design/lighter-home/<before|after>/. Each is a computer drawing a screen of that size, not a phone.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST, startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const when = process.argv[2];
if (when !== 'before' && when !== 'after') throw new Error('Say "before" or "after".');
const dist = process.argv[3] ? resolve(process.argv[3]) : DIST;
const outDir = join(root, 'docs/design/lighter-home', when);
mkdirSync(outDir, { recursive: true });

const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'], deviceScaleFactor: 2 } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'], deviceScaleFactor: 2 } },
];

const { origin, close } = await startServer(0, '127.0.0.1', { dist });
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    const page = await (await browser.newContext(size.options)).newPage();
    const shot = (name) => page.screenshot({ path: join(outDir, `${name}-${size.name}.png`) });
    const height = (selector) => page.locator(selector).first().evaluate((el) => Math.round(el.getBoundingClientRect().height));

    await page.goto(`${origin}/`);
    await page.waitForTimeout(500);
    await shot('home');
    console.log(`${when} ${size.name}: the top part of the homepage ${await height('.a-hero')} px`);
    if (when === 'after') {
      // The tools follow the first screen, pinned ones first.
      await page.locator('#tools').evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - 88, behavior: 'instant' }));
      await page.waitForTimeout(400);
      await shot('home-tools');
    }
    for (const lang of ['', 'ru/']) {
      await page.goto(`${origin}/${lang}compress-pdf/`);
      await page.frameLocator('iframe.toolframe__frame').locator('.promisechips').first().waitFor({ timeout: 20000 });
      const steps = 'section[aria-labelledby="how-h"]';
      await page.locator(steps).evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - 160, behavior: 'instant' }));
      await page.waitForTimeout(400);
      await shot(`compress-pdf-steps${lang ? '-ru' : ''}`);
      console.log(`${when} ${size.name}: the how-to of /${lang}compress-pdf/ ${await height(steps)} px`);
    }
    await browser.close();
  }
} finally {
  await close();
}
