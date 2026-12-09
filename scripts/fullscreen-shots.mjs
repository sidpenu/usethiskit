// SPDX-License-Identifier: AGPL-3.0-or-later
// Real screenshots of full screen for tool pages (docs/ARCHITECTURE.md#full-screen), for the owner: PDF Studio with files open,
// Merge PDF empty, Resize Image and Image Studio with pictures, each in the normal page and in full screen, at desktop,
// a narrow desktop window (660 px, like the installed app), iPhone and Android sizes.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/fullscreen-shots.mjs [filter]
//
// Pictures go to docs/design/full-screen/<name>-<normal|full>-<size>.png. Each shows the first screen,
// as a person sees it on arrival.
import { chromium, devices, webkit } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/full-screen');
const fx = (name) => join(root, 'tests/fixtures/out', name);
const filter = process.argv[2] ?? '';
if (!existsSync(fx('alpha.pdf'))) throw new Error('Run "node tests/make-fixtures.mjs" first.');
mkdirSync(outDir, { recursive: true });

const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'narrow', engine: chromium, options: { viewport: { width: 660, height: 860 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const frameOf = (page) => page.frameLocator('iframe.toolframe__frame');
const ready = async (page, id) => {
  await page.goto(`/${id}/`);
  await page.locator('.toolframe.is-ready').waitFor();
  await frameOf(page).locator('.work').waitFor();
};
const add = (page, names) => frameOf(page).locator('input[type=file]').first().setInputFiles(names.map(fx));

const shots = [
  {
    name: 'pdf-studio',
    run: async (page) => {
      await ready(page, 'pdf-studio');
      await add(page, ['alpha.pdf', 'bravo.pdf']);
      await frameOf(page).locator('.pagecard__img:not([hidden])').nth(4).waitFor({ timeout: 20000 }).catch(() => {});
    },
  },
  { name: 'merge-pdf', run: async (page) => ready(page, 'merge-pdf') },
  {
    name: 'resize-image',
    run: async (page) => {
      await ready(page, 'resize-image');
      await add(page, ['photo-wide.jpg', 'photo-tall.png', 'photo-phone.jpg']);
      await frameOf(page).getByRole('button', { name: 'By percent' }).click();
      await frameOf(page).locator('.picsummary', { hasText: '3 pictures ready' }).waitFor();
    },
  },
  {
    name: 'image-studio',
    run: async (page) => {
      await ready(page, 'image-studio');
      await add(page, ['scene.png', 'scene-dusk.png']);
      await frameOf(page).locator('.studio__tool[data-tool="adjust"]').click();
      await frameOf(page).locator('.studio__stage').waitFor();
      // The picture takes its final size a moment after the frame's width is known.
      await page.waitForTimeout(800);
    },
  },
];

const { origin, stop } = await startServer(0);
for (const size of sizes) {
  const browser = await size.engine.launch();
  for (const shot of shots) {
    if (filter && !shot.name.includes(filter)) continue;
    for (const mode of ['normal', 'full']) {
      const context = await browser.newContext({ ...size.options, baseURL: origin, serviceWorkers: 'block' });
      // Full screen as a person who chose it before: remembered on this device, applied before the first paint.
      if (mode === 'full') await context.addInitScript(() => localStorage.setItem('usethiskit-full', '1'));
      const page = await context.newPage();
      await shot.run(page);
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(700);
      const file = join(outDir, `${shot.name}-${mode}-${size.name}.png`);
      await page.screenshot({ path: file, animations: 'disabled', caret: 'initial' });
      console.log(`${shot.name}-${mode}-${size.name}.png`);
      await context.close();
    }
  }
  await browser.close();
}
await stop();
