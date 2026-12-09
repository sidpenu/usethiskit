// SPDX-License-Identifier: AGPL-3.0-or-later
// Real screenshots of PDF Studio's workspace (docs/ARCHITECTURE.md#the-two-studios) at the sizes the owner reviews:
// a computer at 1440 and 1920 wide, an iPhone and an Android phone. Uses the synthetic test files only.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/studio-shots.mjs [filter] [--full]
//
// Pictures go to docs/design/studio/<size>-<state>.png. With --full, the site's full screen mode (docs/ARCHITECTURE.md#full-screen)
// is on, and the pictures are <size>-full-<state>.png.
import { chromium, devices, webkit } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/studio');
const fx = (name) => join(root, 'tests/fixtures/out', name);
const full = process.argv.includes('--full');
const filter = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
if (!existsSync(fx('long.pdf'))) throw new Error('Run "node tests/make-fixtures.mjs" first.');

const sizes = [
  { name: 'desktop-1440', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'desktop-1920', engine: chromium, options: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const frameOf = (page) => page.frameLocator('iframe.toolframe__frame');
const open = async (page) => {
  await page.goto('/pdf-studio/');
  await page.locator('.toolframe.is-ready').waitFor();
  await frameOf(page).locator('.studio').waitFor();
};
const load = async (page) => {
  await open(page);
  await frameOf(page).locator('input[type=file]').first().setInputFiles([fx('long.pdf'), fx('scan.pdf'), fx('rich.pdf')]);
  await frameOf(page).locator('.st-card').nth(5).waitFor();
  await frameOf(page).locator('.pagecard__img:not([hidden])').nth(5).waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
};
const toTool = (page) => page.evaluate(() => document.querySelector('.a-tool__stage')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
const tab = (page, name) => frameOf(page).locator('.st-tab', { hasText: name }).click();
const rail = (page, name) => frameOf(page).locator('.st-railitem', { hasText: name }).click();
const wideSize = (size) => size.startsWith('desktop');
/** Scrolls the page so that a part inside the sealed frame is near the top of the screen. */
const scrollTo = async (page, selector) => {
  const box = await frameOf(page).locator(selector).first().boundingBox();
  if (box) await page.evaluate((y) => window.scrollBy({ top: y - 90, behavior: 'instant' }), box.y);
  await page.waitForTimeout(300);
};
const settle = async (page) => {
  await frameOf(page).locator('#studio-size strong').waitFor({ timeout: 30000 }).catch(() => {});
};

const shots = [
  { name: 'empty', run: async (page) => open(page), top: true },
  {
    // Where every tool is listed: PDF Studio's icon is filled in the PDF colour, as the main PDF tool.
    name: 'shelf',
    run: async (page) => {
      await page.goto('/tools/');
      await page.locator('[data-shelf-list="pdf"]').scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy({ top: -140, behavior: 'instant' }));
    },
    keepScroll: true,
  },
  {
    name: 'pages-selected',
    run: async (page, size) => {
      await load(page);
      const f = frameOf(page);
      for (const n of size.startsWith('desktop') ? [4, 5, 6] : [2, 3]) await f.locator('.st-card .pagecard__main').nth(n - 1).click();
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'compress-protect',
    run: async (page, size) => {
      await load(page);
      const f = frameOf(page);
      for (const n of [4, 5, 6]) await f.locator('.st-card .pagecard__main').nth(n - 1).click();
      if (wideSize(size)) await rail(page, 'Compress');
      else await tab(page, 'Tools');
      await f.getByLabel('Compress how much').fill('75');
      await f.locator('label[for="studio-clean"]').click();
      if (!wideSize(size)) await f.locator('.st-card__head', { hasText: 'Password Protect' }).click();
      else await f.locator('.st-card__head', { hasText: 'Password Protect' }).click();
      await f.locator('label[for="studio-lock"]').click();
      await f.getByLabel('Password', { exact: true }).fill('four words in a row');
      await f.getByLabel('Type the password again').fill('four words in a row');
      await settle(page);
      if (!wideSize(size)) await scrollTo(page, '[data-card="compress"]');
    },
    keepScroll: true,
  },
  {
    name: 'tools-tab',
    phoneOnly: true,
    run: async (page) => {
      await load(page);
      await tab(page, 'Tools');
    },
  },
  {
    name: 'edit',
    run: async (page, size) => {
      await load(page);
      const f = frameOf(page);
      await f.locator('.st-card .pagecard__main').nth(0).click();
      if (wideSize(size)) await rail(page, 'Edit PDF');
      else await tab(page, 'Edit');
      await f.locator('.st-edit__page[src]').waitFor();
      await page.waitForTimeout(300);
      await f.locator('.st-kind', { hasText: 'Black out' }).click();
      await f.locator('.boxlayer').evaluate((layer) => {
        const rect = layer.getBoundingClientRect();
        const fire = (type, x, y) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
        fire('pointerdown', 0.07, 0.05);
        fire('pointermove', 0.6, 0.12);
        fire('pointerup', 0.6, 0.12);
      });
      await f.locator('.st-kind', { hasText: 'Text' }).click();
      await f.locator('.boxlayer').evaluate((layer) => {
        const rect = layer.getBoundingClientRect();
        const fire = (type) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 8, pointerType: 'mouse', isPrimary: true, button: 0, clientX: rect.left + rect.width * 0.12, clientY: rect.top + rect.height * 0.4 }));
        fire('pointerdown');
        fire('pointerup');
      });
      await f.getByLabel('Your text').fill('Checked and signed, 8 December');
      await page.waitForTimeout(300);
      if (!wideSize(size)) await scrollTo(page, '.st-edit');
    },
    keepScroll: true,
  },
  {
    name: 'more',
    phoneOnly: true,
    run: async (page) => {
      await load(page);
      await tab(page, 'More');
    },
  },
  {
    name: 'result',
    run: async (page, size) => {
      await load(page);
      const f = frameOf(page);
      if (wideSize(size)) await rail(page, 'Compress');
      else await tab(page, 'Tools');
      await f.getByLabel('Compress how much').fill('75');
      await f.locator('label[for="studio-clean"]').click();
      if (wideSize(size)) await f.locator('.st-top .st-export').click();
      else {
        await tab(page, 'Pages');
        await f.locator('.st-foot .btn-primary').click();
      }
      await f.getByText('Your PDF is ready').waitFor({ timeout: 60000 });
    },
  },
];

mkdirSync(outDir, { recursive: true });
const { origin, stop } = await startServer(0);
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    for (const shot of shots) {
      const name = `${size.name}${full ? '-full' : ''}-${shot.name}`;
      if (filter && !name.includes(filter)) continue;
      if (shot.phoneOnly && size.name.startsWith('desktop')) continue;
      const context = await browser.newContext({ ...size.options, baseURL: origin, serviceWorkers: 'block' });
      if (full) await context.addInitScript(() => { try { localStorage.setItem('usethiskit-full', '1'); } catch { /* the sealed frame */ } });
      const page = await context.newPage();
      try {
        await shot.run(page, size.name);
        if (!shot.top && !shot.keepScroll) await toTool(page);
        if (shot.keepScroll && size.name.startsWith('desktop')) await toTool(page);
        if (shot.keepScroll && !size.name.startsWith('desktop')) await page.evaluate(() => 0);
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(outDir, `${name}.png`) });
        console.log('saved', name);
      } catch (error) {
        console.log('FAILED', name, error.message.split('\n')[0]);
      } finally {
        await context.close();
      }
    }
    await browser.close();
  }
} finally {
  await stop();
}
