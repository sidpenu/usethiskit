// SPDX-License-Identifier: AGPL-3.0-or-later
// Real screenshots of the shelf of tools (components/ToolShelf.astro) for the owner: /apps/ with tools
// pinned, a description shown on pointing, a tool moved into Pinned (by dragging, and on a phone with
// Arrange), /tools/, a family page and the homepage, at desktop, very wide, iPhone and Android sizes.
//
//   pnpm build && node scripts/shelf-shots.mjs [filter]
//
// Pictures go to docs/design/tool-shelf/<name>-<size>.png.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/tool-shelf');
const filter = process.argv[2] ?? '';
mkdirSync(outDir, { recursive: true });

const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'wide', engine: chromium, options: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];
const PINS = ['compress-pdf', 'edit-pdf', 'blur-image'];
const pinned = (page) => page.evaluate((ids) => localStorage.setItem('usethiskit-pins', JSON.stringify(ids)), PINS);

/** Each shot: a name, the sizes it is for, and steps that leave the page in the state to capture. */
const shots = [
  {
    name: 'apps-pinned',
    full: true,
    run: async (page) => {
      await page.goto('/apps/');
      await pinned(page);
      await page.reload();
      await page.locator('[data-shelf-list="pinned"] li').nth(2).waitFor();
    },
  },
  {
    name: 'apps-hover',
    only: ['desktop', 'wide'],
    run: async (page) => {
      await page.goto('/apps/');
      await pinned(page);
      await page.reload();
      await page.locator('.shelf__item[data-tool="merge-pdf"] .appicon').hover();
      await page.locator('.shelf__item[data-tool="merge-pdf"] .appicon__tip').waitFor();
    },
  },
  {
    name: 'apps-drag-before',
    only: ['desktop'],
    run: async (page) => {
      await page.goto('/apps/');
      await pinned(page);
      await page.reload();
      await page.locator('.shelf__item[data-tool="resize-image"] .appicon').hover();
    },
  },
  {
    name: 'apps-drag-after',
    only: ['desktop'],
    run: async (page) => {
      await page.goto('/apps/');
      await pinned(page);
      await page.reload();
      // A real mouse drag: Resize Image, from Images into Pinned, dropped before Edit PDF.
      await page.locator('.shelf__item[data-tool="resize-image"] .appicon').dragTo(page.locator('[data-shelf-list="pinned"] li[data-tool="edit-pdf"]'), { targetPosition: { x: 8, y: 30 } });
      await page.locator('[data-shelf-list="pinned"] li[data-tool="resize-image"]').waitFor();
      await page.mouse.move(5, 5);
    },
  },
  {
    name: 'apps-arrange-before',
    only: ['iphone', 'android', 'desktop'],
    run: async (page) => {
      await page.goto('/apps/');
      await pinned(page);
      await page.reload();
      await page.getByRole('button', { name: 'Arrange' }).click();
    },
  },
  {
    name: 'apps-arrange-after',
    only: ['iphone', 'android', 'desktop'],
    run: async (page) => {
      await page.goto('/apps/');
      await pinned(page);
      await page.reload();
      await page.getByRole('button', { name: 'Arrange' }).click();
      await page.getByRole('button', { name: 'Pin Resize Image to the top of my tools' }).click();
      await page.locator('[data-shelf-list="pinned"] a[href="/resize-image/"]').focus();
      await page.keyboard.press('ArrowLeft');
      await page.locator(':focus').blur();
      await page.locator('[data-shelf-list="pinned"] li[data-tool="resize-image"]').waitFor();
    },
  },
  {
    name: 'apps-info',
    only: ['iphone', 'android'],
    run: async (page) => {
      await page.goto('/apps/');
      await pinned(page);
      await page.reload();
      // On a phone: the small "i" on Merge PDF opens what it does.
      await page.getByRole('button', { name: 'What Merge PDF does' }).tap();
      await page.locator('.shelf__item[data-tool="merge-pdf"] .appicon__tip').waitFor();
    },
  },
  { name: 'apps-empty', run: async (page) => page.goto('/apps/') },
  { name: 'tools', full: true, run: async (page) => page.goto('/tools/') },
  { name: 'pdf-tools', full: true, run: async (page) => page.goto('/pdf-tools/') },
  { name: 'image-tools', full: true, only: ['desktop', 'iphone'], run: async (page) => page.goto('/image-tools/') },
  { name: 'home', full: true, run: async (page) => page.goto('/') },
  { name: 'ja-tools', full: true, only: ['desktop', 'android'], run: async (page) => page.goto('/ja/tools/') },
  { name: 'ru-apps', only: ['desktop', 'android'], run: async (page) => page.goto('/ru/apps/') },
];

const { origin, stop } = await startServer(0);
for (const size of sizes) {
  const browser = await size.engine.launch();
  for (const shot of shots) {
    if (filter && !shot.name.includes(filter)) continue;
    if (shot.only && !shot.only.includes(size.name)) continue;
    const context = await browser.newContext({ ...size.options, baseURL: origin, serviceWorkers: 'block' });
    const page = await context.newPage();
    await shot.run(page);
    await page.waitForTimeout(250);
    const file = join(outDir, `${shot.name}-${size.name}.png`);
    await page.screenshot({ path: file, fullPage: !!shot.full, animations: 'disabled', caret: 'initial' });
    console.log(`${shot.name}-${size.name}.png`);
    await context.close();
  }
  await browser.close();
}
await stop();
