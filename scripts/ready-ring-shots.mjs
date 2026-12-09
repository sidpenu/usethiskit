// SPDX-License-Identifier: AGPL-3.0-or-later
// Real screenshots of the "getting this tool ready" ring, at desktop, iPhone and Android sizes, into
// docs/design/ready-ring: half way through a first download of the PDF engine, the "Tool ready" tick,
// and the tool as it is after. The download is slowed by scripts/slow-engine.mjs and held at half way.
// Also prints where the tool's button and the tags under it are while the ring shows.
//
//   pnpm build && node scripts/ready-ring-shots.mjs [tool-id]

import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { startSlowServer } from './slow-engine.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs/design/ready-ring');
mkdirSync(out, { recursive: true });
const tool = process.argv[2] ?? 'merge-pdf';

const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const site = await startServer(0);
let failures = 0;
for (const size of sizes) {
  const slow = await startSlowServer(site.origin, { pieces: 40, every: 40, pauseAt: 0.5 });
  const browser = await size.engine.launch();
  try {
    // No offline worker: every visit is a first visit. Reduced motion, so the pictures are still.
    const context = await browser.newContext({ ...size.options, baseURL: slow.origin, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(`/${tool}/`);
    const frame = page.frameLocator('iframe.toolframe__frame');
    const ring = frame.locator('.drop .readyring');
    await ring.waitFor({ timeout: 20_000 });
    // Held at half way by the slow server.
    await page.waitForFunction(() => true);
    await frame.locator('.drop .readyring__pct').filter({ hasText: /^(4[5-9]|50)%$/ }).waitFor({ timeout: 20_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(out, `${tool}-loading-${size.name}.png`) });

    // Where things are while the ring shows.
    const tabbar = await page.locator('.tabbar').boundingBox();
    const bottom = tabbar && tabbar.height > 0 ? tabbar.y : page.viewportSize().height;
    const button = await frame.locator('.drop .btn-primary').boundingBox();
    const tags = await frame.locator('.drop .promisechips').boundingBox();
    console.log(`${size.name}: button ${Math.round(button.y)}-${Math.round(button.y + button.height)}, tags end ${Math.round(tags.y + tags.height)}, first screen ends ${Math.round(bottom)}`);

    slow.release();
    await frame.locator('.drop .readyring[data-state="ready"]').waitFor({ timeout: 20_000 });
    await page.screenshot({ path: join(out, `${tool}-ready-${size.name}.png`) });
    await ring.waitFor({ state: 'detached', timeout: 10_000 });
    await page.screenshot({ path: join(out, `${tool}-after-${size.name}.png`) });
    await context.close();
  } catch (error) {
    failures++;
    console.error(`${size.name}: ${error instanceof Error ? error.message : error}`);
  } finally {
    await browser.close();
    await slow.stop();
  }
}
await site.stop();
process.exit(failures ? 1 : 0);
