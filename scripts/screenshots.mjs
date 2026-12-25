// SPDX-License-Identifier: AGPL-3.0-or-later
// Takes real browser screenshots of the built site at the three sizes the
// owner reviews: desktop, iPhone and Android. Tools are shown empty, in use
// and with a result, using the synthetic test files.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/screenshots.mjs [filter]
//
// Pictures go to docs/design/screens/<size>/<name>.png. A filter keeps only
// the shots whose name contains it, for example "split".
import { chromium, devices, webkit } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/screens');
const fx = (name) => join(root, 'tests/fixtures/out', name);
const filter = process.argv[2] ?? '';
if (!existsSync(fx('alpha.pdf'))) throw new Error('Run "node tests/make-fixtures.mjs" first.');

const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const frameOf = (page) => page.frameLocator('iframe.toolframe__frame');
const ready = async (page, id) => {
  await page.goto(`/${id}/`);
  await page.locator('.toolframe.is-ready').waitFor();
  await frameOf(page).locator('.work').waitFor();
};
const add = (page, names, which = 0) => frameOf(page).locator('input[type=file]').nth(which).setInputFiles(names.map(fx));
/** Draws a box on a tool's box layer, as a finger would. The corners are fractions of the layer. */
const drawBox = (page, x0, y0, x1, y1) =>
  frameOf(page).locator('.boxlayer').evaluate((layer, [ax, ay, bx, by]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type, fx, fy) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy }));
    fire('pointerdown', ax, ay);
    fire('pointermove', bx, by);
    fire('pointerup', bx, by);
  }, [x0, y0, x1, y1]);
const thumbs = async (page, count) => {
  // Wait until the page previews that are on screen have been drawn.
  await frameOf(page).locator('.pagecard__img:not([hidden])').nth(Math.max(0, count - 1)).waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
};

/** Each shot: a name, and steps that leave the page in the state to capture. `full` captures the whole page,
 *  `top` the first screen as a visitor sees it on arrival. Other shots scroll to the tool itself. */
const shots = [
  { name: 'home', full: true, run: async (page) => page.goto('/') },
  { name: 'home-top', run: async (page) => page.goto('/') },
  {
    name: 'home-file-chosen',
    top: true,
    run: async (page) => {
      await page.goto('/');
      await page.locator('[data-drop-input]').setInputFiles([fx('alpha.pdf')]);
      await page.locator('[data-drop-choices]').waitFor();
      await page.evaluate(() => document.querySelector('[data-dropcard]')?.scrollIntoView({ block: 'center', behavior: 'instant' }));
    },
  },
  {
    name: 'home-tool-opened',
    run: async (page) => {
      await page.goto('/');
      await page.locator('[data-drop-input]').setInputFiles([fx('long.pdf')]);
      await page.locator('[data-drop-list] .choice', { hasText: 'Delete PDF Pages' }).click();
      await frameOf(page).locator('.pagecard').nth(5).waitFor();
      await thumbs(page, 3);
    },
  },
  { name: 'tools', full: true, run: async (page) => page.goto('/tools/') },
  { name: 'apps', run: async (page) => page.goto('/apps/') },
  // The page the installed site opens on, for someone who pinned three tools.
  {
    name: 'apps-pinned',
    run: async (page) => {
      await page.goto('/apps/');
      await page.evaluate(() => localStorage.setItem('usethiskit-pins', JSON.stringify(['compress-pdf', 'edit-pdf', 'blur-image'])));
      await page.reload();
      await page.locator('[data-shelf-list="pinned"] li').first().waitFor();
    },
  },
  { name: 'pdf-tools', full: true, run: async (page) => page.goto('/pdf-tools/') },
  { name: 'privacy', full: true, run: async (page) => page.goto('/privacy/') },
  { name: 'merge-pdf-page', full: true, run: async (page) => ready(page, 'merge-pdf') },
  { name: 'merge-pdf-empty', top: true, run: async (page) => ready(page, 'merge-pdf') },
  { name: 'compress-pdf-empty', top: true, run: async (page) => ready(page, 'compress-pdf') },
  { name: 'blur-image-empty', top: true, run: async (page) => ready(page, 'blur-image') },
  { name: 'json-formatter-empty', top: true, run: async (page) => ready(page, 'json-formatter') },
  {
    name: 'merge-pdf-files',
    run: async (page) => {
      await ready(page, 'merge-pdf');
      await add(page, ['alpha.pdf', 'bravo.pdf', 'charlie.pdf']);
      await frameOf(page).locator('.filerow').nth(2).waitFor();
    },
  },
  {
    name: 'merge-pdf-password',
    run: async (page) => {
      await ready(page, 'merge-pdf');
      await add(page, ['alpha.pdf', 'locked.pdf']);
      await frameOf(page).locator('.pwrow').waitFor();
    },
  },
  {
    name: 'merge-pdf-done',
    run: async (page) => {
      await ready(page, 'merge-pdf');
      await add(page, ['alpha.pdf', 'bravo.pdf']);
      await frameOf(page).getByRole('button', { name: 'Merge 2 files' }).click();
      await frameOf(page).getByText('Your PDF is ready').waitFor();
    },
  },
  {
    name: 'organize-pdf-pages',
    run: async (page) => {
      await ready(page, 'organize-pdf');
      await add(page, ['alpha.pdf', 'bravo.pdf']);
      await thumbs(page, 5);
    },
  },
  {
    name: 'organize-pdf-moving',
    run: async (page) => {
      await ready(page, 'organize-pdf');
      await add(page, ['long.pdf']);
      await thumbs(page, 6);
      await frameOf(page).getByRole('button', { name: 'Move page 3', exact: true }).press('Enter');
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'add-pages-to-pdf-slots',
    run: async (page) => {
      await ready(page, 'add-pages-to-pdf');
      await add(page, ['alpha.pdf']);
      await thumbs(page, 3);
      await frameOf(page).locator('.pagecard__slot').nth(1).click();
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'delete-pdf-pages-marked',
    run: async (page) => {
      await ready(page, 'delete-pdf-pages');
      await add(page, ['long.pdf']);
      await thumbs(page, 6);
      await frameOf(page).locator('.pagecard__main').nth(1).click();
      await frameOf(page).locator('.pagecard__main').nth(4).click();
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'split-pdf-options',
    run: async (page) => {
      await ready(page, 'split-pdf');
      await add(page, ['long.pdf']);
      await thumbs(page, 6);
      await frameOf(page).getByRole('button', { name: 'Split every…' }).click();
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'split-pdf-done',
    run: async (page) => {
      await ready(page, 'split-pdf');
      await add(page, ['alpha.pdf']);
      await thumbs(page, 3);
      await frameOf(page).getByRole('button', { name: 'One PDF per page' }).click();
      await frameOf(page).getByRole('button', { name: 'Split into 3 files' }).click();
      await frameOf(page).getByText('Your 3 PDFs are ready').waitFor();
    },
  },
  {
    name: 'rotate-pdf-turned',
    run: async (page) => {
      await ready(page, 'rotate-pdf');
      await add(page, ['alpha.pdf']);
      await thumbs(page, 3);
      await frameOf(page).locator('.pagecard__main').nth(0).click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'jpg-to-pdf-pictures',
    run: async (page) => {
      await ready(page, 'jpg-to-pdf');
      await add(page, ['photo-wide.jpg', 'photo-tall.png', 'photo-sideways.jpg']);
      await thumbs(page, 3);
      await frameOf(page).getByRole('button', { name: 'A4' }).click();
      await page.waitForTimeout(300);
    },
  },
  { name: 'image-tools', full: true, run: async (page) => page.goto('/image-tools/') },
  { name: 'remove-photo-location-page', full: true, run: async (page) => ready(page, 'remove-photo-location') },
  {
    name: 'remove-photo-location-cleaned',
    run: async (page) => {
      await ready(page, 'remove-photo-location');
      await add(page, ['photo-phone.jpg', 'photo-phone-2.jpg']);
      await frameOf(page).locator('.photorow.is-done').nth(1).waitFor();
      await page.waitForTimeout(300);
    },
  },
  { name: 'redact-pdf-page', full: true, run: async (page) => ready(page, 'redact-pdf') },
  {
    name: 'redact-pdf-boxes',
    run: async (page) => {
      await ready(page, 'redact-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).locator('.redactpage').waitFor();
      await drawBox(page, 0.06, 0.055, 0.22, 0.115);
      await drawBox(page, 0.3, 0.3, 0.8, 0.36);
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'redact-pdf-done',
    run: async (page) => {
      await ready(page, 'redact-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).locator('.redactpage').waitFor();
      await frameOf(page).getByRole('button', { name: 'Add a box' }).click();
      await frameOf(page).getByRole('button', { name: 'Redact this part' }).click();
      await frameOf(page).getByText('Your PDF is ready').waitFor();
      await page.waitForTimeout(300);
    },
  },
  { name: 'remove-pdf-metadata-page', full: true, run: async (page) => ready(page, 'remove-pdf-metadata') },
  {
    name: 'remove-pdf-metadata-details',
    run: async (page) => {
      await ready(page, 'remove-pdf-metadata');
      await add(page, ['details.pdf']);
      await frameOf(page).locator('.metalist').waitFor();
      await page.waitForTimeout(300);
    },
  },
  // Scan to PDF: the page, the first screen, three pages in each look, and the result.
  { name: 'scan-to-pdf-page', full: true, run: async (page) => ready(page, 'scan-to-pdf') },
  { name: 'scan-to-pdf-start', top: true, run: async (page) => ready(page, 'scan-to-pdf') },
  {
    name: 'scan-to-pdf-grey',
    run: async (page) => {
      await ready(page, 'scan-to-pdf');
      await add(page, ['page-1.png', 'page-2.png', 'page-3.png']);
      await thumbs(page, 3);
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'scan-to-pdf-black-white',
    run: async (page) => {
      await ready(page, 'scan-to-pdf');
      await add(page, ['page-1.png', 'page-2.png', 'page-3.png']);
      await thumbs(page, 3);
      await frameOf(page).getByRole('group', { name: 'Look of the pages' }).getByRole('button', { name: 'Black and white', exact: true }).click();
      await page.waitForTimeout(400);
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'scan-to-pdf-photographed',
    run: async (page) => {
      await ready(page, 'scan-to-pdf');
      await add(page, ['page-1.png', 'page-2.png', 'page-3.png']);
      await thumbs(page, 3);
      await frameOf(page).getByRole('group', { name: 'Look of the pages' }).getByRole('button', { name: 'Colour', exact: true }).click();
      await page.waitForTimeout(400);
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'scan-to-pdf-result',
    run: async (page) => {
      await ready(page, 'scan-to-pdf');
      await add(page, ['page-1.png', 'page-2.png', 'page-3.png']);
      await thumbs(page, 3);
      await frameOf(page).getByRole('button', { name: 'Make PDF from 3 pictures' }).click();
      await frameOf(page).getByText('Your PDF is ready').waitFor();
      await page.waitForTimeout(500);
    },
  },
  // Sign PDF: the page, the first screen, a drawn and a typed signature, the signature on the page, and the result.
  { name: 'sign-pdf-page', full: true, run: async (page) => ready(page, 'sign-pdf') },
  { name: 'sign-pdf-start', top: true, run: async (page) => ready(page, 'sign-pdf') },
  {
    name: 'sign-pdf-draw',
    run: async (page) => {
      await ready(page, 'sign-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByRole('heading', { name: 'Make your signature' }).waitFor();
      await frameOf(page).locator('.signpad__canvas').evaluate((pad) => {
        // A flowing line, as a hand makes: down and up in loops from left to right.
        const rect = pad.getBoundingClientRect();
        const fire = (type, x, y) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
        const at = (i) => [0.15 + i * 0.007, 0.5 + Math.sin(i / 6) * 0.22 * Math.cos(i / 31)];
        fire('pointerdown', ...at(0));
        for (let i = 1; i <= 100; i++) fire('pointermove', ...at(i));
        fire('pointerup', ...at(100));
      });
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'sign-pdf-type',
    run: async (page) => {
      await ready(page, 'sign-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByRole('button', { name: 'Type', exact: true }).click();
      await frameOf(page).getByLabel('Your name').fill('Alex Morgan');
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'sign-pdf-placed',
    run: async (page) => {
      await ready(page, 'sign-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByRole('heading', { name: 'Make your signature' }).waitFor();
      await frameOf(page).locator('.signpad__canvas').evaluate((pad) => {
        // A flowing line, as a hand makes: down and up in loops from left to right.
        const rect = pad.getBoundingClientRect();
        const fire = (type, x, y) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
        const at = (i) => [0.15 + i * 0.007, 0.5 + Math.sin(i / 6) * 0.22 * Math.cos(i / 31)];
        fire('pointerdown', ...at(0));
        for (let i = 1; i <= 100; i++) fire('pointermove', ...at(i));
        fire('pointerup', ...at(100));
      });
      await frameOf(page).getByRole('button', { name: 'Use this signature' }).click();
      await frameOf(page).locator('.editstage').waitFor();
      await frameOf(page).locator('.boxlayer').evaluate((layer) => {
        const rect = layer.getBoundingClientRect();
        const fire = (type) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * 0.6, clientY: rect.top + rect.height * 0.3 }));
        fire('pointerdown');
        fire('pointerup');
      });
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'sign-pdf-result',
    run: async (page) => {
      await ready(page, 'sign-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByRole('heading', { name: 'Make your signature' }).waitFor();
      await frameOf(page).locator('.signpad__canvas').evaluate((pad) => {
        // A flowing line, as a hand makes: down and up in loops from left to right.
        const rect = pad.getBoundingClientRect();
        const fire = (type, x, y) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
        const at = (i) => [0.15 + i * 0.007, 0.5 + Math.sin(i / 6) * 0.22 * Math.cos(i / 31)];
        fire('pointerdown', ...at(0));
        for (let i = 1; i <= 100; i++) fire('pointermove', ...at(i));
        fire('pointerup', ...at(100));
      });
      await frameOf(page).getByRole('button', { name: 'Use this signature' }).click();
      await frameOf(page).locator('.editstage').waitFor();
      await frameOf(page).locator('.boxlayer').evaluate((layer) => {
        const rect = layer.getBoundingClientRect();
        const fire = (type) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * 0.6, clientY: rect.top + rect.height * 0.3 }));
        fire('pointerdown');
        fire('pointerup');
      });
      await frameOf(page).getByRole('button', { name: 'Save the signed PDF' }).click();
      await frameOf(page).getByText('Your signed PDF is ready').waitFor();
      await page.waitForTimeout(400);
    },
  },
  // PDF to Text: the page, the first screen, the words of a PDF, one page at a time, a PDF with a scanned page, and a scanned PDF.
  { name: 'pdf-to-text-page', full: true, run: async (page) => ready(page, 'pdf-to-text') },
  { name: 'pdf-to-text-start', top: true, run: async (page) => ready(page, 'pdf-to-text') },
  {
    name: 'pdf-to-text-words',
    run: async (page) => {
      await ready(page, 'pdf-to-text');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByLabel('The words of the PDF').waitFor();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'pdf-to-text-one-page',
    run: async (page) => {
      await ready(page, 'pdf-to-text');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByRole('button', { name: 'One page at a time' }).click();
      await frameOf(page).getByRole('button', { name: 'Next page' }).click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'pdf-to-text-mixed',
    run: async (page) => {
      await ready(page, 'pdf-to-text');
      await add(page, ['mixed.pdf']);
      await frameOf(page).getByText('is a picture and holds no words').waitFor();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'pdf-to-text-scanned',
    run: async (page) => {
      await ready(page, 'pdf-to-text');
      await add(page, ['scan-two.pdf']);
      await frameOf(page).getByText('This PDF is made of pictures of pages').waitFor();
      await page.waitForTimeout(400);
    },
  },
  // Watermark PDF: the page, the first screen, a slanted mark, a name and date all over the page, a red mark at the top, and the result.
  { name: 'watermark-pdf-page', full: true, run: async (page) => ready(page, 'watermark-pdf') },
  { name: 'watermark-pdf-start', top: true, run: async (page) => ready(page, 'watermark-pdf') },
  {
    name: 'watermark-pdf-slanted',
    run: async (page) => {
      await ready(page, 'watermark-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByLabel('Words for the watermark').fill("CONFIDENTIAL");
      await frameOf(page).locator('.editpage[alt*="with the watermark"]').waitFor();
      await frameOf(page).locator('.markstage:not(.is-waiting)').waitFor();
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'watermark-pdf-all-over',
    run: async (page) => {
      await ready(page, 'watermark-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByLabel('Words for the watermark').fill("Copy for Alex Morgan, 25 December 2026");
      await frameOf(page).getByRole('group', { name: 'Place' }).getByRole('button', { name: 'All over', exact: true }).click();
      await frameOf(page).getByRole('group', { name: 'Size' }).getByRole('button', { name: 'Small', exact: true }).click();
      await frameOf(page).locator('.editpage[alt*="with the watermark"]').waitFor();
      await frameOf(page).locator('.markstage:not(.is-waiting)').waitFor();
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'watermark-pdf-red-top',
    run: async (page) => {
      await ready(page, 'watermark-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByLabel('Words for the watermark').fill("DRAFT");
      await frameOf(page).getByRole('group', { name: 'Place' }).getByRole('button', { name: 'Top', exact: true }).click();
      await frameOf(page).getByRole('group', { name: 'Slant' }).getByRole('button', { name: 'Flat', exact: true }).click();
      await frameOf(page).getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'Red', exact: true }).click();
      await frameOf(page).getByRole('group', { name: 'Strength' }).getByRole('button', { name: 'Strong', exact: true }).click();
      await frameOf(page).locator('.editpage[alt*="with the watermark"]').waitFor();
      await frameOf(page).locator('.markstage:not(.is-waiting)').waitFor();
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'watermark-pdf-result',
    run: async (page) => {
      await ready(page, 'watermark-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByLabel('Words for the watermark').fill('CONFIDENTIAL');
      await frameOf(page).getByRole('button', { name: 'Add the watermark' }).click();
      await frameOf(page).getByText('Your watermarked PDF is ready').waitFor();
      await page.waitForTimeout(400);
    },
  },
  // Unlock PDF: the page, the first screen, the password question, the result, and a PDF with no password.
  { name: 'unlock-pdf-page', full: true, run: async (page) => ready(page, 'unlock-pdf') },
  { name: 'unlock-pdf-start', top: true, run: async (page) => ready(page, 'unlock-pdf') },
  {
    name: 'unlock-pdf-password',
    run: async (page) => {
      await ready(page, 'unlock-pdf');
      await add(page, ['locked.pdf']);
      await frameOf(page).locator('.pwrow__input').fill('open-sesame');
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'unlock-pdf-result',
    run: async (page) => {
      await ready(page, 'unlock-pdf');
      await add(page, ['locked.pdf']);
      await frameOf(page).locator('.pwrow__input').fill('open-sesame');
      await frameOf(page).getByRole('button', { name: 'Open' }).click();
      await frameOf(page).getByText('Your PDF now opens without a password').waitFor();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'unlock-pdf-no-password',
    run: async (page) => {
      await ready(page, 'unlock-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByText('nothing to remove').waitFor();
      await page.waitForTimeout(300);
    },
  },
  { name: 'protect-pdf-page', full: true, run: async (page) => ready(page, 'protect-pdf') },
  {
    name: 'protect-pdf-form',
    run: async (page) => {
      await ready(page, 'protect-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).getByLabel('Password', { exact: true }).fill('four words in a row');
      await frameOf(page).getByLabel('Type it again').fill('four words in a row');
      await page.waitForTimeout(300);
    },
  },
  { name: 'pdf-studio-page', full: true, run: async (page) => ready(page, 'pdf-studio') },
  {
    name: 'pdf-studio-pages',
    run: async (page) => {
      await ready(page, 'pdf-studio');
      await add(page, ['alpha.pdf', 'bravo.pdf']);
      await thumbs(page, 5);
    },
  },
  {
    name: 'pdf-studio-finish',
    top: true,
    run: async (page) => {
      await ready(page, 'pdf-studio');
      await add(page, ['alpha.pdf', 'scan.pdf']);
      await thumbs(page, 4);
      await frameOf(page).getByLabel('Compress the file').check();
      await frameOf(page).locator('#studio-size', { hasText: '% smaller' }).waitFor();
      await frameOf(page).getByLabel('Remove hidden details').check();
      await frameOf(page).getByLabel('Lock with a password').check();
      await frameOf(page).getByLabel('Password', { exact: true }).fill('four words in a row');
      await frameOf(page).getByLabel('Type the password again').fill('four words in a row');
      await frameOf(page).locator('#studio-size', { hasText: '% smaller' }).waitFor();
      await frameOf(page).locator('.studiofinish').scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'pdf-studio-preview',
    top: true,
    run: async (page) => {
      await ready(page, 'pdf-studio');
      await add(page, ['alpha.pdf', 'scan.pdf']);
      await thumbs(page, 4);
      await frameOf(page).getByLabel('Compress the file').check();
      await frameOf(page).locator('#studio-size', { hasText: '% smaller' }).waitFor();
      await frameOf(page).getByRole('button', { name: 'Preview', exact: true }).click();
      await frameOf(page).locator('.studiopreview__page[src]').waitFor();
      await frameOf(page).locator('.studiofinish').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
    },
  },
  { name: 'edit-pdf-page', full: true, run: async (page) => ready(page, 'edit-pdf') },
  {
    name: 'edit-pdf-items',
    run: async (page) => {
      await ready(page, 'edit-pdf');
      await add(page, ['alpha.pdf']);
      await frameOf(page).locator('.editpage[src]').waitFor();
      await frameOf(page).getByRole('button', { name: 'White box' }).click();
      await drawBox(page, 0.05, 0.05, 0.6, 0.12);
      await frameOf(page).getByRole('button', { name: 'Text', exact: true }).click();
      await frameOf(page).getByRole('button', { name: 'Add in the middle' }).click();
      await frameOf(page).getByLabel('Your text').fill('Asha Rao\n12 Hill Road, Pune');
      await frameOf(page).getByRole('button', { name: 'Blue' }).click();
      await page.waitForTimeout(400);
    },
  },
  { name: 'compress-pdf-page', full: true, run: async (page) => ready(page, 'compress-pdf') },
  {
    name: 'compress-pdf-slider',
    run: async (page) => {
      await ready(page, 'compress-pdf');
      await add(page, ['scan.pdf']);
      await frameOf(page).locator('.smallresult__saved', { hasText: '% smaller' }).waitFor();
      await page.waitForTimeout(400);
    },
  },
  { name: 'blur-image-page', full: true, run: async (page) => ready(page, 'blur-image') },
  {
    name: 'blur-image-boxes',
    run: async (page) => {
      await ready(page, 'blur-image');
      await add(page, ['photo-wide.jpg']);
      await frameOf(page).getByRole('button', { name: 'Add a box' }).click();
      await frameOf(page).getByRole('button', { name: 'Add a box' }).click();
      await frameOf(page).locator('.boxlayer__box').nth(1).press('ArrowDown');
      await frameOf(page).getByRole('button', { name: 'Pixelate' }).click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'blur-image-ovals',
    run: async (page) => {
      await ready(page, 'blur-image');
      await add(page, ['photo-wide.jpg']);
      await frameOf(page).getByRole('button', { name: 'Blur', exact: true }).click();
      await frameOf(page).getByRole('button', { name: 'Oval' }).click();
      // Two taps, made inside the page as a finger or a mouse would, each putting an oval.
      for (const [fx, fy] of [[0.3, 0.4], [0.65, 0.45]]) {
        await frameOf(page).locator('.boxlayer').evaluate((layer, [x, y]) => {
          const rect = layer.getBoundingClientRect();
          const fire = (type) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
          fire('pointerdown');
          fire('pointerup');
        }, [fx, fy]);
      }
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'blur-image-done',
    run: async (page) => {
      await ready(page, 'blur-image');
      await add(page, ['photo-wide.jpg']);
      await frameOf(page).getByRole('button', { name: 'Add a box' }).click();
      await frameOf(page).getByRole('button', { name: 'Hide this part' }).click();
      await frameOf(page).getByText('Your picture is ready').waitFor();
      await page.waitForTimeout(300);
    },
  },
  // "Find faces" (docs/ARCHITECTURE.md#finding-faces). The pictures are made-up drawn faces (tests/faces-fixture.mjs).
  {
    name: 'blur-faces-button',
    run: async (page) => {
      await ready(page, 'blur-image');
      await add(page, ['faces.png']);
      await frameOf(page).getByRole('button', { name: 'Find faces' }).waitFor();
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'blur-faces-progress',
    run: async (page) => {
      // The runtime is held back for a few seconds, as on a slow connection, so the download can be seen.
      await page.route('**/_ondemand/faces-runtime.*', async (route) => {
        const response = await route.fetch();
        await new Promise((done) => setTimeout(done, 8000));
        await route.fulfill({ response }).catch(() => {});
      });
      await ready(page, 'blur-image');
      await add(page, ['faces.png']);
      await frameOf(page).getByRole('button', { name: 'Find faces' }).click();
      await frameOf(page).locator('.facefind .progress__note', { hasText: 'Downloading' }).waitFor();
      await page.waitForTimeout(1200);
    },
  },
  {
    name: 'blur-faces-found',
    run: async (page) => {
      await ready(page, 'blur-image');
      await add(page, ['faces.png']);
      await frameOf(page).getByRole('button', { name: 'Find faces' }).click();
      await frameOf(page).locator('.facefind__answer .notice').waitFor({ timeout: 60000 });
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'blur-faces-none',
    run: async (page) => {
      await ready(page, 'blur-image');
      await add(page, ['secret-shot.png']);
      await frameOf(page).getByRole('button', { name: 'Find faces' }).click();
      await frameOf(page).locator('.facefind__answer .notice').waitFor({ timeout: 60000 });
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'pdf-to-jpg-pages',
    run: async (page) => {
      await ready(page, 'pdf-to-jpg');
      await add(page, ['alpha.pdf']);
      await thumbs(page, 3);
    },
  },
  {
    name: 'json-formatter-result',
    run: async (page) => {
      await ready(page, 'json-formatter');
      await frameOf(page).getByRole('button', { name: 'Example' }).click();
      await page.waitForTimeout(500);
    },
  },
  { name: 'resize-image-page', full: true, run: async (page) => ready(page, 'resize-image') },
  {
    name: 'resize-image-pictures',
    run: async (page) => {
      await ready(page, 'resize-image');
      await add(page, ['photo-wide.jpg', 'photo-tall.png', 'photo-phone.jpg']);
      await frameOf(page).getByRole('button', { name: 'By percent' }).click();
      await frameOf(page).locator('.picsummary', { hasText: '3 pictures ready' }).waitFor();
      await page.waitForTimeout(600);
    },
  },
  {
    name: 'resize-image-template',
    run: async (page) => {
      await ready(page, 'resize-image');
      await frameOf(page).getByLabel('Choose a size').selectOption('instagram-portrait');
      await add(page, ['quadrants.png']);
      await frameOf(page).locator('.pictemplate .picstatus', { hasText: 'Ready' }).waitFor();
      await page.waitForTimeout(400);
    },
  },
  { name: 'passport-photo-page', full: true, run: async (page) => ready(page, 'passport-photo') },
  {
    name: 'passport-photo-uk',
    run: async (page) => {
      await ready(page, 'passport-photo');
      await frameOf(page).getByLabel('Country').selectOption('uk');
      await add(page, ['photo-upright.jpg']);
      await frameOf(page).locator('.passeditor .picstatus', { hasText: 'Photo ready' }).waitFor();
      await frameOf(page).locator('.cropframe').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
    },
  },
  {
    // One screen, scrolled to the paper cards: a full-page picture of a long tool page leaves the tool blank on Android.
    name: 'passport-photo-sheet',
    top: true,
    run: async (page) => {
      await ready(page, 'passport-photo');
      await frameOf(page).getByLabel('Country').selectOption('uk');
      await add(page, ['photo-upright.jpg']);
      await frameOf(page).locator('.passeditor .picstatus', { hasText: 'Photo ready' }).waitFor();
      // The tool frame is as tall as its content, so it is the page that scrolls.
      const box = await frameOf(page).locator('.passsheet').boundingBox();
      await page.evaluate((y) => window.scrollBy(0, y - 90), box.y);
      await page.waitForTimeout(400);
    },
  },
  { name: 'compress-image-page', full: true, run: async (page) => ready(page, 'compress-image') },
  {
    name: 'compress-image-pictures',
    run: async (page) => {
      await ready(page, 'compress-image');
      await add(page, ['photo-wide.jpg', 'photo-phone.jpg']);
      await frameOf(page).locator('.picrow img').nth(1).waitFor();
      await page.waitForTimeout(600);
    },
  },
  // HEIC to JPG: the page, one photo converted, and several. The photos are the drawn landscapes in tests/heic/.
  { name: 'heic-to-jpg-page', full: true, run: async (page) => ready(page, 'heic-to-jpg') },
  { name: 'heic-to-jpg-start', top: true, run: async (page) => ready(page, 'heic-to-jpg') },
  {
    name: 'heic-to-jpg-one',
    run: async (page) => {
      await ready(page, 'heic-to-jpg');
      await add(page, ['IMG_4021.heic']);
      await frameOf(page).locator('.picpreview').waitFor();
      await page.waitForTimeout(600);
    },
  },
  {
    name: 'heic-to-jpg-several',
    run: async (page) => {
      await ready(page, 'heic-to-jpg');
      await add(page, ['IMG_4021.heic', 'IMG_4022.heic', 'IMG_4023.heic']);
      await frameOf(page).locator('.picrow img').nth(2).waitFor();
      await page.waitForTimeout(600);
    },
  },
  // Convert Image: the page, the first screen, one picture, and several of different kinds saved as PNG.
  { name: 'convert-image-page', full: true, run: async (page) => ready(page, 'convert-image') },
  { name: 'convert-image-start', top: true, run: async (page) => ready(page, 'convert-image') },
  {
    name: 'convert-image-one',
    run: async (page) => {
      await ready(page, 'convert-image');
      await add(page, ['scene.png']);
      await frameOf(page).locator('.picpreview').waitFor();
      await page.waitForTimeout(600);
    },
  },
  {
    name: 'convert-image-several',
    run: async (page) => {
      await ready(page, 'convert-image');
      await add(page, ['photo-wide.jpg', 'scene-dusk.png', 'IMG_4023.heic']);
      await frameOf(page).locator('.picrow img').nth(2).waitFor();
      await frameOf(page).getByRole('group', { name: 'Kind of picture to save' }).getByRole('button', { name: 'PNG', exact: true }).click();
      await frameOf(page).locator('.picrow').getByRole('button', { name: /\.png$/ }).nth(2).waitFor();
      await page.waitForTimeout(600);
    },
  },
  // Crop Image: the page, the first screen, a picture with a free frame, one held to a shape, and the saved part.
  { name: 'crop-image-page', full: true, run: async (page) => ready(page, 'crop-image') },
  { name: 'crop-image-start', top: true, run: async (page) => ready(page, 'crop-image') },
  {
    name: 'crop-image-free',
    run: async (page) => {
      await ready(page, 'crop-image');
      await add(page, ['scene.png']);
      const frame = frameOf(page);
      await frame.locator('.cropbox__frame').waitFor();
      await frame.locator('.cropbox__frame').focus();
      for (let n = 0; n < 6; n++) await page.keyboard.press('-');
      for (let n = 0; n < 2; n++) await page.keyboard.press('Shift+ArrowLeft');
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'crop-image-shape',
    run: async (page) => {
      await ready(page, 'crop-image');
      await add(page, ['photo-wide.jpg']);
      const frame = frameOf(page);
      await frame.locator('.cropbox__frame').waitFor();
      await frame.getByRole('button', { name: '1:1', exact: true }).click();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'crop-image-done',
    run: async (page) => {
      await ready(page, 'crop-image');
      await add(page, ['photo-wide.jpg']);
      const frame = frameOf(page);
      await frame.locator('.cropbox__frame').waitFor();
      await frame.getByRole('button', { name: '4:5', exact: true }).click();
      await frame.getByRole('button', { name: 'Crop picture' }).click();
      await frame.locator('.cropdone__picture').waitFor();
      await page.waitForTimeout(600);
    },
  },
  // Password Generator: the page, a password, a passphrase, and the checker with a weak and a strong password.
  // The passwords on screen are made afresh each time, so these pictures differ from run to run.
  { name: 'password-generator-page', full: true, run: async (page) => { await ready(page, 'password-generator'); await frameOf(page).locator('.pwmeter:visible').waitFor(); } },
  { name: 'password-generator-start', top: true, run: async (page) => { await ready(page, 'password-generator'); await frameOf(page).locator('.pwmeter:visible').waitFor(); } },
  {
    name: 'password-generator-words',
    run: async (page) => {
      await ready(page, 'password-generator');
      await frameOf(page).getByRole('button', { name: 'Random words' }).click();
      await frameOf(page).getByText('The words are English').waitFor();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'password-generator-check-weak',
    run: async (page) => {
      await ready(page, 'password-generator');
      await frameOf(page).getByRole('button', { name: 'Check a password' }).click();
      await frameOf(page).getByLabel('Password to check').fill('Summer2024!');
      await frameOf(page).getByRole('button', { name: 'Show' }).click();
      await frameOf(page).locator('.pwreasons').waitFor();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'password-generator-check-strong',
    run: async (page) => {
      await ready(page, 'password-generator');
      await frameOf(page).getByRole('button', { name: 'Check a password' }).click();
      await frameOf(page).getByLabel('Password to check').fill('umbrella-battery-correct-staple-abacus');
      await frameOf(page).getByRole('button', { name: 'Show' }).click();
      await frameOf(page).locator('.pwadvice').waitFor();
      await page.waitForTimeout(400);
    },
  },
  // Image Studio (docs/ARCHITECTURE.md#the-two-studios): empty, cropping, adjusting, hiding, saving, and several pictures open.
  { name: 'image-studio-empty', top: true, run: async (page) => ready(page, 'image-studio') },
  { name: 'image-studio-page', full: true, run: async (page) => ready(page, 'image-studio') },
  {
    name: 'image-studio-crop',
    run: async (page) => {
      await ready(page, 'image-studio');
      await add(page, ['scene.png']);
      await frameOf(page).getByRole('button', { name: '4:3' }).click();
      await page.waitForTimeout(500);
    },
  },
  {
    name: 'image-studio-adjust',
    run: async (page) => {
      await ready(page, 'image-studio');
      await add(page, ['scene.png']);
      await frameOf(page).locator('.studio__tool[data-tool="adjust"]').click();
      await frameOf(page).getByRole('button', { name: 'Warmer' }).click();
      await page.waitForTimeout(600);
    },
  },
  {
    name: 'image-studio-hide',
    run: async (page) => {
      await ready(page, 'image-studio');
      await add(page, ['scene.png']);
      await frameOf(page).locator('.studio__tool[data-tool="hide"]').click();
      await frameOf(page).getByRole('button', { name: 'Black out' }).click();
      await drawBox(page, 0.07, 0.1, 0.39, 0.36);
      await page.waitForTimeout(700);
    },
  },
  {
    name: 'image-studio-save',
    run: async (page) => {
      await ready(page, 'image-studio');
      await add(page, ['scene.png']);
      await frameOf(page).locator('.studio__tool[data-tool="save"]').click();
      await frameOf(page).getByRole('button', { name: 'Download' }).and(frameOf(page).locator(':enabled')).first().waitFor();
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'image-studio-compress',
    run: async (page) => {
      await ready(page, 'image-studio');
      await add(page, ['scene.png']);
      await frameOf(page).locator('.studio__tool[data-tool="compress"]').click();
      await frameOf(page).locator('.studio__saveinfo', { hasText: 'smaller' }).waitFor({ timeout: 60000 });
      await page.waitForTimeout(300);
    },
  },
  {
    name: 'image-studio-several',
    run: async (page) => {
      await ready(page, 'image-studio');
      await add(page, ['scene.png', 'scene-dusk.png', 'scene-sea.png', 'photo-tall.png']);
      await frameOf(page).locator('.studio__chip').nth(3).waitFor();
      await page.waitForTimeout(800);
    },
  },
  { name: 'data-tools', full: true, run: async (page) => page.goto('/data-tools/') },
  {
    name: 'csv-to-json-result',
    run: async (page) => {
      await ready(page, 'csv-to-json');
      await frameOf(page).getByRole('button', { name: 'Example' }).click();
      await page.waitForTimeout(500);
    },
  },
  {
    // The foot of the page once this browser holds a complete offline copy (docs/SECURITY-MODEL.md#the-offline-copy).
    name: 'footer-offline-ready',
    offline: true,
    run: async (page) => {
      await page.goto('/');
      await page.locator('[data-offline-ready]').waitFor({ timeout: 60000 });
      await page.evaluate(() => document.querySelector('.a-foot')?.scrollIntoView({ block: 'end', behavior: 'instant' }));
    },
  },
];

const wanted = shots.filter((s) => s.name.includes(filter));
// A free port, so that two checkouts on one computer can take pictures at the same time.
const server = await startServer(0);
let failures = 0;
for (const size of sizes) {
  const browser = await size.engine.launch();
  // The "ready offline" note appears a moment after a page has loaded. To keep the pictures the same from
  // one run to the next, the offline worker is off for every shot except the one that is there to show it.
  const contextFor = (offline) => browser.newContext({ ...size.options, baseURL: server.origin, reducedMotion: 'reduce', serviceWorkers: offline ? 'allow' : 'block' });
  const context = await contextFor(false);
  const offlineContext = wanted.some((shot) => shot.offline) ? await contextFor(true) : null;
  mkdirSync(join(outDir, size.name), { recursive: true });
  for (const shot of wanted) {
    const page = await (shot.offline ? offlineContext : context).newPage();
    try {
      await shot.run(page);
      await page.evaluate(() => document.fonts.ready);
      // On a tool page, show the tool itself, not the top of the page.
      if (!shot.full && !shot.top) await page.evaluate(() => document.querySelector('.a-tool__stage')?.scrollIntoView({ block: 'start', behavior: 'instant' }));
      // The pointer is still where the last click was. Park it, so nothing is drawn as "hovered".
      await page.mouse.move(0, 0).catch(() => {});
      await page.waitForTimeout(350);
      await page.screenshot({ path: join(outDir, size.name, `${shot.name}.png`), fullPage: !!shot.full });
      console.log(`  ${size.name.padEnd(8)} ${shot.name}`);
    } catch (error) {
      failures++;
      console.log(`  ${size.name.padEnd(8)} ${shot.name}  FAILED: ${String(error.message).split('\n')[0]}`);
    }
    await page.close();
  }
  await browser.close();
}
await server.close();
console.log(failures ? `${failures} screenshot(s) failed.` : `Done. Pictures are in ${outDir}`);
process.exit(failures ? 1 : 0);
