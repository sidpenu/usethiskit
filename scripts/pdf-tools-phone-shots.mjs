// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of the single-job PDF tools' phone editor (packages/pdf-engine/src/workspace.ts, docs/DESIGN.md) at
// iPhone and Android screen sizes: each page-grid tool, each one-page tool (Edit, Redact, Sign, Watermark) and each tool
// with one setting (Compress, Protect, Unlock, Clean, To text) with a file open, the states of its bar and slim line, the
// result after Save, and two tools in Russian for the longest words. The PDFs are printed here by the browser: a
// report of six pages with headings, paragraphs and a table, and two short letters for Merge PDF. The pictures for
// Scan to PDF and JPG to PDF are the test fixtures (node tests/make-fixtures.mjs).
//
//   pnpm build && node scripts/pdf-tools-phone-shots.mjs [folder]
//
// Pictures go to docs/design/<folder, pdf-tools-phone by default>/<size>-<state>.png.
import { chromium, devices, webkit } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design', process.argv[2] ?? 'pdf-tools-phone');
mkdirSync(outDir, { recursive: true });
const fx = (name) => join(root, 'tests/fixtures/out', name);
if (!existsSync(fx('page-1.png'))) throw new Error('Run "node tests/make-fixtures.mjs" first.');

/** Prints a PDF of A4 pages, one for each title: a heading, two paragraphs and a table. No real person or place. */
async function printPdf(name, titles) {
  const para = 'The community garden on the corner lot had a good year. Twelve families shared the beds, and the new rain barrels kept the tomatoes and beans watered through the dry weeks of July. Members met on the first Saturday of each month to plan the work.';
  const row = (cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  const pages = titles.map((title, i) => `
    <section>
      <h1>${i + 1}. ${title}</h1>
      <p>${para}</p>
      <table><thead><tr><th>Item</th><th>Spring</th><th>Summer</th><th>Autumn</th></tr></thead><tbody>
        ${row(['Beds in use', 10 + i, 12, 11])}${row(['Volunteer hours', 40 + i * 3, 64, 38])}${row(['Harvest (kg)', 12, 80 + i * 5, 45])}
      </tbody></table>
      <p>${para}</p>
    </section>`);
  const html = `<!doctype html><meta charset="utf-8"><style>
    body { font: 13px/1.5 Georgia, serif; color: #1a1a1a; margin: 0; }
    section { page-break-after: always; padding: 0 4mm; }
    h1 { font: 700 24px/1.2 Arial, sans-serif; color: #1f3a68; border-bottom: 3px solid #1f3a68; padding-bottom: 6px; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; font: 12px Arial, sans-serif; }
    th { background: #1f3a68; color: #fff; text-align: left; padding: 6px; }
    td { border-bottom: 1px solid #ccd; padding: 6px; }
  </style>${pages.join('')}`;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(html);
  const path = join(tmpdir(), name);
  await page.pdf({ path, format: 'A4', margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' } });
  await browser.close();
  return path;
}
const report = await printPdf('garden-report.pdf', ['Summary', 'The garden this year', 'Money in and out', 'Volunteers', 'Water and tools', 'Plans for next year']);
const letters = [await printPdf('contract.pdf', ['Terms', 'Prices', 'Dates', 'Signatures']), await printPdf('annex.pdf', ['Annex A', 'Annex B']), await printPdf('id-copy.pdf', ['Copy'])];
const scans = ['page-1.png', 'page-2.png', 'page-3.png'].map(fx);
const photos = ['photo-wide.jpg', 'photo-tall.png', 'photo-upright.jpg'].map(fx);

const sizes = [
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const { origin, close } = await startServer(0);
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    const context = await browser.newContext(size.options);
    const page = await context.newPage();
    const frame = page.frameLocator('iframe.toolframe__frame');
    const shot = async (state) => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(outDir, `${size.name}-${state}.png`) });
    };
    const option = (id) => frame.locator(`.pp__bars .studio__opt[data-opt="${id}"]`);
    const card = (n) => frame.locator('.pp-card .pagecard__main').nth(n - 1);
    const open = async (path, files) => {
      await page.goto(`${origin}${path}`);
      await frame.locator('.drop').first().waitFor();
      await frame.locator('input[type=file]').first().setInputFiles(files);
      await frame.locator('.pp').waitFor();
      if (!path.includes('merge')) await frame.locator('.pp-card img:not([hidden])').first().waitFor();
      await page.waitForTimeout(1200);
    };
    const ready = () => frame.locator('.pp__save[data-ready="true"]').waitFor();

    await open('/merge-pdf/', letters);
    await shot('01-merge');
    await frame.locator('.pp-file').nth(1).click();
    await shot('02-merge-file-picked');

    await open('/split-pdf/', [report]);
    await card(2).click();
    await card(3).click();
    await card(5).click();
    await shot('03-split-picked');
    await option('make-every').click();
    await shot('04-split-every');
    await option('make-one').click();
    await option('ranges').click();
    await shot('05-split-ranges');

    await open('/organize-pdf/', [report]);
    await shot('06-organize');
    await card(5).click();
    await shot('07-organize-picked');
    await option('move').click();
    await shot('08-organize-moving');

    await open('/delete-pdf-pages/', [report]);
    await card(2).click();
    await card(4).click();
    await shot('09-delete-marked');

    await open('/add-pages-to-pdf/', [report]);
    await card(3).click();
    await option('blank').click();
    await shot('10-add-pages');

    await open('/rotate-pdf/', [report]);
    await card(1).click();
    await card(2).click();
    await shot('11-rotate');
    await frame.locator('.studio__menubtn').click();
    await shot('12-rotate-menu');
    await page.keyboard.press('Escape');
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await shot('13-rotate-back-asks');

    await open('/pdf-to-jpg/', [report]);
    await shot('14-to-jpg');

    await open('/scan-to-pdf/', scans);
    await shot('15-scan-grey');
    await option('look-ink').click();
    await page.waitForTimeout(1500);
    await shot('16-scan-black-and-white');

    await open('/jpg-to-pdf/', photos);
    await option('paper').click();
    await option('paper-a4').click();
    await shot('17-to-pdf-paper');
    await option('back').click();
    await ready();
    await frame.locator('.pp__save').click();
    await frame.locator('.result').waitFor();
    await shot('18-saved');

    // The one-page tools: the page in the middle, the pager on its corner.
    const openPage = async (path) => {
      await page.goto(`${origin}${path}`);
      await frame.locator('.drop').first().waitFor();
      await frame.locator('input[type=file]').first().setInputFiles([report]);
      await frame.locator('.pp__view img[src]').waitFor();
      await page.waitForTimeout(1200);
    };
    const onPage = (fx, fy, tx, ty) =>
      frame.locator('.boxlayer').evaluate((layer, [ax, ay, bx, by]) => {
        const rect = layer.getBoundingClientRect();
        const fire = (type, x, y) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
        fire('pointerdown', ax, ay);
        if (bx !== undefined) {
          fire('pointermove', (ax + bx) / 2, (ay + by) / 2);
          fire('pointermove', bx, by);
        }
        fire('pointerup', bx ?? ax, by ?? ay);
      }, [fx, fy, tx, ty]);

    await openPage('/edit-pdf/');
    await onPage(0.12, 0.42);
    await page.keyboard.type('Checked by Asha, 12 March');
    await shot('21-edit-text');

    await openPage('/redact-pdf/');
    await onPage(0.08, 0.2, 0.7, 0.26);
    await shot('22-redact');
    await ready();
    await frame.locator('.pp__save').click();
    await frame.locator('.result').waitFor();
    await shot('23-redact-saved');

    await openPage('/sign-pdf/');
    await shot('24-sign');
    await option('draw').click();
    await option('ink-blue').click();
    await frame.locator('.signpad__canvas').evaluate((pad) => {
      const rect = pad.getBoundingClientRect();
      const fire = (type, x, y) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
      fire('pointerdown', 0.12, 0.7);
      for (let i = 1; i <= 40; i++) fire('pointermove', 0.12 + i * 0.019, 0.5 + Math.sin(i / 2.2) * 0.3 * (1 - i / 60));
      fire('pointerup', 0.88, 0.55);
    });
    await shot('25-sign-draw');
    await option('use').click();
    await shot('26-sign-placed');

    await openPage('/watermark-pdf/');
    await frame.locator('#mark-words').fill('COPY');
    await option('colour').click();
    await option('colour-red').click();
    await page.waitForTimeout(1200);
    await shot('27-watermark-colours');
    await option('back').click();
    await shot('28-watermark');

    await openPage('/ru/watermark-pdf/');
    await shot('29-ru-watermark');

    // The tools with one setting: a page in the middle, the slim line, a short bar or none.
    const openForm = async (path, file = report) => {
      await page.goto(`${origin}${path}`);
      await frame.locator('.drop').first().waitFor();
      await frame.locator('input[type=file]').first().setInputFiles([file]);
      await frame.locator('.ppage').waitFor();
      await page.waitForTimeout(1500);
    };
    await openForm('/compress-pdf/', fx('scan.pdf'));
    await ready();
    await shot('30-compress');
    await openForm('/protect-pdf/');
    await frame.locator('#pp-password').fill('sunny-river-42');
    await shot('31-protect');
    await openForm('/remove-pdf-metadata/', fx('details.pdf'));
    await shot('32-clean');
    await option('details').click();
    await shot('33-clean-details');
    await openForm('/pdf-to-text/');
    await shot('34-to-text');
    await page.goto(`${origin}/unlock-pdf/`);
    await frame.locator('.drop').first().waitFor();
    await frame.locator('input[type=file]').first().setInputFiles([fx('locked.pdf')]);
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.locator('.pwrow__input').press('Enter');
    await frame.locator('.pp__view img[src]').waitFor();
    await shot('35-unlock');

    await open('/ru/split-pdf/', [report]);
    await card(2).click();
    await shot('19-ru-split');
    await open('/ru/scan-to-pdf/', scans);
    await shot('20-ru-scan');
    await browser.close();
  }
} finally {
  await close();
}
console.log(`Done. Pictures are in ${outDir}`);
