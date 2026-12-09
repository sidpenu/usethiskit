// SPDX-License-Identifier: AGPL-3.0-or-later
// Real screenshots for the phone review of the single-purpose tools (docs/DESIGN.md):
// each tool at iPhone and Android sizes, empty and in use, in the normal page and in full screen
// (docs/ARCHITECTURE.md#full-screen), plus one desktop picture of the tools whose result changed.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/phone-review-shots.mjs <before|after> [filter]
//
// Pictures go to docs/design/phone-review/<before|after>/<tool>-<empty|use>-<normal|full>-<size>.png.
// An "in use" picture in the normal page shows the tool's box; in full screen, the window.
import { chromium, devices, webkit } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const when = process.argv[2];
if (when !== 'before' && when !== 'after') throw new Error('Say "before" or "after".');
const filter = process.argv[3] ?? '';
const outDir = join(root, 'docs/design/phone-review', when);
const fx = (name) => join(root, 'tests/fixtures/out', name);
if (!existsSync(fx('alpha.pdf'))) throw new Error('Run "node tests/make-fixtures.mjs" first.');
mkdirSync(outDir, { recursive: true });

const sizes = [
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, only: ['compress-image', 'resize-image', 'compress-pdf', 'remove-photo-location', 'blur-image', 'protect-pdf', 'remove-pdf-metadata', 'passport-photo'] },
];

const frameOf = (page) => page.frameLocator('iframe.toolframe__frame');
const add = (page, names, which = 0) => frameOf(page).locator('input[type=file]').nth(which).setInputFiles(names.map(fx));
const thumbs = async (page, count) => {
  await frameOf(page).locator('.pagecard__img:not([hidden])').nth(Math.max(0, count - 1)).waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
};
const settle = (page, locator, timeout = 20000) => locator.waitFor({ timeout }).catch(() => {}).then(() => page.waitForTimeout(500));

/** What "in use" means for each tool: the state a person looks at most. */
const tools = {
  'compress-image': async (page) => {
    await add(page, ['photo-phone.jpg']);
    await frameOf(page).locator('#pic-step').fill('90');
    await settle(page, frameOf(page).getByRole('button', { name: /^Download/ }).first());
  },
  'resize-image': async (page) => {
    await add(page, ['photo-wide.jpg', 'photo-tall.png', 'photo-phone.jpg']);
    await frameOf(page).getByRole('button', { name: 'By percent' }).click();
    await settle(page, frameOf(page).getByRole('button', { name: /^Download all/ }));
  },
  'compress-pdf': async (page) => {
    await add(page, ['scan.pdf']);
    await settle(page, frameOf(page).locator('.smallpreview__page[src]'));
  },
  'remove-photo-location': async (page) => {
    await add(page, ['photo-phone.jpg', 'photo-phone-2.jpg']);
    await settle(page, frameOf(page).locator('.photorow.is-done').nth(1));
  },
  'blur-image': async (page) => {
    await add(page, ['photo-wide.jpg']);
    await frameOf(page).getByRole('button', { name: 'Add a box' }).click();
    await frameOf(page).getByRole('button', { name: 'Hide this part' }).click();
    await settle(page, frameOf(page).getByText('Your picture is ready'));
  },
  'protect-pdf': async (page) => {
    await add(page, ['alpha.pdf']);
    await frameOf(page).getByLabel('Password', { exact: true }).fill('four words in a row');
    await frameOf(page).getByLabel('Type it again').fill('four words in a row');
    await frameOf(page).getByRole('button', { name: 'Lock this PDF' }).click().catch(() => {});
    await settle(page, frameOf(page).getByText('Your locked PDF is ready'));
  },
  'remove-pdf-metadata': async (page) => {
    await add(page, ['details.pdf']);
    await settle(page, frameOf(page).locator('.metalist'));
  },
  'redact-pdf': async (page) => {
    await add(page, ['alpha.pdf']);
    await frameOf(page).locator('.redactpage').waitFor();
    await frameOf(page).getByRole('button', { name: 'Add a box' }).click();
    await frameOf(page).getByRole('button', { name: 'Redact this part' }).click();
    await settle(page, frameOf(page).getByText('Your PDF is ready'));
  },
  'passport-photo': async (page) => {
    await frameOf(page).getByLabel('Country').selectOption('uk');
    await add(page, ['photo-upright.jpg']);
    await settle(page, frameOf(page).locator('.passeditor .picstatus', { hasText: /\S/ }));
  },
  'merge-pdf': async (page) => {
    await add(page, ['alpha.pdf', 'bravo.pdf', 'charlie.pdf']);
    await settle(page, frameOf(page).locator('.filerow').nth(2));
  },
  'split-pdf': async (page) => {
    await add(page, ['long.pdf']);
    await thumbs(page, 6);
  },
  'rotate-pdf': async (page) => {
    await add(page, ['alpha.pdf']);
    await thumbs(page, 3);
    await frameOf(page).locator('.pagecard__main').nth(0).click();
    await page.waitForTimeout(400);
  },
  'delete-pdf-pages': async (page) => {
    await add(page, ['long.pdf']);
    await thumbs(page, 6);
    await frameOf(page).locator('.pagecard__main').nth(1).click();
    await page.waitForTimeout(300);
  },
  'organize-pdf': async (page) => {
    await add(page, ['alpha.pdf', 'bravo.pdf']);
    await thumbs(page, 5);
  },
  'add-pages-to-pdf': async (page) => {
    await add(page, ['alpha.pdf']);
    await thumbs(page, 3);
  },
  'pdf-to-jpg': async (page) => {
    await add(page, ['alpha.pdf']);
    await thumbs(page, 3);
  },
  'jpg-to-pdf': async (page) => {
    await add(page, ['photo-wide.jpg', 'photo-tall.png', 'photo-sideways.jpg']);
    await thumbs(page, 3);
  },
  'json-formatter': async (page) => {
    await frameOf(page).getByRole('button', { name: 'Example' }).click();
    await page.waitForTimeout(500);
  },
  'csv-to-json': async (page) => {
    await frameOf(page).getByRole('button', { name: 'Example' }).click().catch(() => {});
    await page.waitForTimeout(500);
  },
};

const { origin, stop } = await startServer(0);
for (const size of sizes) {
  const browser = await size.engine.launch();
  for (const [id, use] of Object.entries(tools)) {
    if (filter && !id.includes(filter)) continue;
    if (size.only && !size.only.includes(id)) continue;
    for (const mode of ['normal', 'full']) {
      if (size.name === 'desktop' && mode === 'full') continue;
      for (const state of ['empty', 'use']) {
        const context = await browser.newContext({ ...size.options, baseURL: origin, serviceWorkers: 'block' });
        if (mode === 'full') await context.addInitScript(() => { try { localStorage.setItem('usethiskit-full', '1'); } catch { /* the sealed frame */ } });
        const page = await context.newPage();
        const file = join(outDir, `${id}-${state}-${mode}-${size.name}.png`);
        try {
          await page.goto(`/${id}/`);
          await page.locator('.toolframe.is-ready').waitFor();
          await frameOf(page).locator('.work').first().waitFor();
          if (state === 'use') await use(page);
          await page.waitForTimeout(400);
          if (state === 'use' && mode === 'normal') {
            // The tool's box, cut from the whole page, so the page's sticky header is not drawn over it.
            await page.evaluate(() => scrollTo(0, 0));
            const box = await page.locator('.toolframe').evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top + scrollY, width: r.width, height: r.height }; });
            await page.screenshot({ path: file, fullPage: true, clip: box, animations: 'disabled', caret: 'initial' });
          }
          else {
            await page.evaluate(() => scrollTo(0, 0));
            await page.screenshot({ path: file, animations: 'disabled', caret: 'initial' });
          }
          console.log(file.slice(root.length + 1));
        } catch (error) {
          console.log(`FAILED ${id}-${state}-${mode}-${size.name}: ${String(error).split('\n')[0]}`);
        }
        await context.close();
      }
    }
  }
  await browser.close();
}
await stop();
