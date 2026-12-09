// SPDX-License-Identifier: AGPL-3.0-or-later
// Real screenshots of the languages (docs/ARCHITECTURE.md#languages) at the three sizes the owner reviews:
// the language choice closed and open, the hint, the Spanish homepage and a Spanish tool page, and the
// homepage and one tool in French, Hindi, Russian and Japanese.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/language-screenshots.mjs
//
// Pictures go to docs/design/screens/<size>/lang-<name>.png.
import { chromium, devices, webkit } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/screens');
const fx = (name) => join(root, 'tests/fixtures/out', name);
if (!existsSync(fx('alpha.pdf'))) throw new Error('Run "node tests/make-fixtures.mjs" first.');

const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const frameOf = (page) => page.frameLocator('iframe.toolframe__frame');
const toolReady = async (page, path) => {
  await page.goto(path);
  await page.locator('.toolframe.is-ready').waitFor();
  await frameOf(page).locator('.work').waitFor();
  await page.waitForTimeout(300);
};

/** Each shot: a name, the browser language, steps, and whether to capture the whole page or the first screen. */
const shots = [
  { name: 'choice-closed', locale: 'es-ES', run: async (page) => toolReady(page, '/es/merge-pdf/') },
  {
    name: 'choice-open',
    run: async (page) => {
      await toolReady(page, '/merge-pdf/');
      await page.locator('.a-top summary.langpick__btn').click();
      await page.locator('.a-top .langpick__menu').waitFor();
    },
  },
  { name: 'hint', locale: 'es-ES', run: async (page) => toolReady(page, '/merge-pdf/') },
  { name: 'es-home', locale: 'es-ES', full: true, run: async (page) => page.goto('/es/') },
  { name: 'es-home-top', locale: 'es-ES', run: async (page) => page.goto('/es/') },
  { name: 'es-merge-pdf', locale: 'es-ES', full: true, run: async (page) => toolReady(page, '/es/merge-pdf/') },
  {
    name: 'es-merge-pdf-in-use',
    locale: 'es-ES',
    run: async (page) => {
      await toolReady(page, '/es/merge-pdf/');
      await frameOf(page).locator('input[type=file]').first().setInputFiles([fx('alpha.pdf'), fx('bravo.pdf')]);
      await frameOf(page).locator('.filerow').nth(1).waitFor();
      await page.locator('.toolframe').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
    },
  },
  // The four other languages: the homepage's first screen, a tool, and the icon page in the language with the longest words.
  ...[
    ['fr', 'fr-FR', '/fr/compress-image/'],
    ['hi', 'hi-IN', '/hi/merge-pdf/'],
    ['ru', 'ru-RU', '/ru/redact-pdf/'],
    ['ja', 'ja-JP', '/ja/json-formatter/'],
  ].flatMap(([code, locale, tool]) => [
    { name: `${code}-home-top`, locale, run: async (page) => page.goto(`/${code}/`) },
    { name: `${code}-tool`, locale, full: true, run: async (page) => toolReady(page, tool) },
  ]),
  { name: 'ru-apps', locale: 'ru-RU', full: true, run: async (page) => page.goto('/ru/apps/') },
];

const server = await startServer(0, '127.0.0.1');
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    mkdirSync(join(outDir, size.name), { recursive: true });
    for (const shot of shots) {
      const context = await browser.newContext({ ...size.options, baseURL: server.origin, locale: shot.locale ?? 'en-US' });
      const page = await context.newPage();
      await shot.run(page);
      await page.evaluate(() => document.fonts.ready);
      const file = join(outDir, size.name, `lang-${shot.name}.png`);
      await page.screenshot({ path: file, fullPage: !!shot.full });
      console.log(`  ${size.name.padEnd(8)} lang-${shot.name}`);
      await context.close();
    }
    await browser.close();
  }
} finally {
  await server.stop();
}
