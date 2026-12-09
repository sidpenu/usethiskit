// SPDX-License-Identifier: AGPL-3.0-or-later
// Real screenshots of Edit PDF while text is typed and pictures are placed, at an iPhone's and an Android
// phone's size and on a computer. Uses the synthetic test files only.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/edit-pdf-shots.mjs [filter] [--full]
//
// Pictures go to docs/design/edit-pdf/<size>-<state>.png (with --full: <size>-full-<state>.png).
import { chromium, devices, webkit } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/edit-pdf');
const fx = (name) => join(root, 'tests/fixtures/out', name);
const full = process.argv.includes('--full');
const filter = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '';
if (!existsSync(fx('alpha.pdf'))) throw new Error('Run "node tests/make-fixtures.mjs" first.');

const sizes = [
  { name: 'desktop-1440', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const frameOf = (page) => page.frameLocator('iframe.toolframe__frame');
const open = async (page) => {
  await page.goto('/edit-pdf/');
  await page.locator('.toolframe.is-ready').waitFor();
  const f = frameOf(page);
  await f.locator('input[type=file]').first().setInputFiles([fx('alpha.pdf')]);
  await f.locator('.editpage[src]').waitFor();
  await page.waitForTimeout(300);
  return f;
};
/** A finger on the page: a tap, or a drag from one point to another. Points are fractions of the page. */
const touch = (f, x0, y0, x1 = x0, y1 = y0) =>
  f.locator('.boxlayer').evaluate((layer, [ax, ay, bx, by]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type, x, y) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
    fire('pointerdown', ax, ay);
    if (bx !== ax || by !== ay) fire('pointermove', bx, by);
    fire('pointerup', bx, by);
  }, [x0, y0, x1, y1]);
/** Scrolls the page so that a part inside the sealed frame is near the top of the screen. */
const scrollTo = async (page, selector, above = 90) => {
  const box = await frameOf(page).locator(selector).first().boundingBox();
  if (box) await page.evaluate((y) => window.scrollBy({ top: y, behavior: 'instant' }), box.y - above);
  await page.waitForTimeout(300);
};

const shots = [
  {
    // Typing: the words appear in their own frame on the page; the size and colour are right under it.
    name: 'typing',
    run: async (page) => {
      const f = await open(page);
      // The owner's case: a tap that slips a little.
      await touch(f, 0.2, 0.42, 0.2, 0.47);
      await f.getByLabel('Your text').fill('The text is here to write\nNext is mine');
      await scrollTo(page, '.editkinds');
    },
  },
  {
    name: 'large-text',
    run: async (page) => {
      const f = await open(page);
      await touch(f, 0.1, 0.3);
      await f.getByLabel('Your text').fill('Asha Rao\n12 Hill Road');
      await f.getByRole('button', { name: 'Large', exact: true }).click();
      await f.getByRole('button', { name: 'Blue', exact: true }).click();
      await scrollTo(page, '.editstage', 40);
    },
  },
  {
    name: 'picture-and-white-box',
    run: async (page) => {
      const f = await open(page);
      await f.locator('.editeditor .toolbar input[type=file]').setInputFiles([fx('photo-wide.jpg')]);
      await touch(f, 0.5, 0.55);
      await f.getByRole('button', { name: 'White box' }).click();
      await touch(f, 0.08, 0.08, 0.6, 0.14);
      await scrollTo(page, '.editkinds');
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
      const context = await browser.newContext({ ...size.options, baseURL: origin, serviceWorkers: 'block' });
      if (full) await context.addInitScript(() => { try { localStorage.setItem('usethiskit-full', '1'); } catch { /* the sealed frame */ } });
      const page = await context.newPage();
      try {
        await shot.run(page, size.name);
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
