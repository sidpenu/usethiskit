// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of Compress PDF with several PDFs at once (tools/compress-pdf/batch.ts), at desktop, iPhone and
// Android screen sizes: four PDFs, one of which cannot get smaller. A computer draws each screen size; no phone is used.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/compress-many-shots.mjs
//
// Pictures go to docs/design/compress-many/<size>.png.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/compress-many');
mkdirSync(outDir, { recursive: true });
const fx = (name) => join(root, 'tests/fixtures/out', name);
const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'], deviceScaleFactor: 2 } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'], deviceScaleFactor: 2 } },
];

const { origin, close } = await startServer(0);
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    const page = await (await browser.newContext(size.options)).newPage();
    await page.goto(`${origin}/compress-pdf/`);
    const frame = page.frameLocator('iframe.toolframe__frame');
    await frame.locator('.drop').first().waitFor();
    await frame.locator('input[type=file]').first().setInputFiles(['scan.pdf', 'long.pdf', 'details.pdf', 'tight.pdf'].map(fx));
    await frame.locator('.manyrow').nth(3).waitFor();
    const busy = frame.locator('.manyform .sizeline[data-state="waiting"], .manyform .sizeline[data-state="updating"]');
    while ((await busy.count()) > 0) await page.waitForTimeout(250);
    await page.waitForTimeout(400);
    // The tool's box, from its top, as far as one screen goes.
    await page.locator('.a-tool__stage').evaluate((el) => scrollTo({ top: el.getBoundingClientRect().top + scrollY - (innerWidth < 900 ? 70 : 90), behavior: 'instant' }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(outDir, `${size.name}.png`) });
    // And the end of the list, with its buttons. (A picture of the whole box would be stitched together with the
    // page's floating bars in it, so a second screen is taken instead.)
    // The page scrolls, not the frame: the frame is as tall as the tool.
    const end = (await frame.locator('.manyform .smallactions').boundingBox());
    await page.evaluate((y) => scrollBy({ top: y - innerHeight / 2, behavior: 'instant' }), end.y);
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(outDir, `${size.name}-end.png`) });
    await browser.close();
  }
} finally {
  await close();
}
