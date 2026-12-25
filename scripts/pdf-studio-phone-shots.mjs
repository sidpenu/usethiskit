// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of PDF Studio's phone editor (tools/pdf-studio, docs/DESIGN.md) at iPhone and Android screen sizes, for the
// approved screens: the pages with none picked and with two picked, Edit with a text, Sign (drawn, then placed), Shrink, Lock, Clean, Export, the menu,
// the result,
// and two in Russian for the longest words. The PDF is a made-up report of eight pages, printed here by the browser, with
// headings, paragraphs and a table, so the pages read as real documents.
//
//   pnpm build && node scripts/pdf-studio-phone-shots.mjs [folder]
//
// Pictures go to docs/design/<folder, pdf-studio-phone by default>/<size>-<state>.png.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design', process.argv[2] ?? 'pdf-studio-phone');
mkdirSync(outDir, { recursive: true });

/** A made-up report of eight A4 pages: a heading, paragraphs and a table on each. No real person or place. */
async function samplePdf() {
  const topics = ['Summary', 'The garden this year', 'Money in and out', 'Volunteers', 'Water and tools', 'What grew well', 'Plans for next year', 'Thanks'];
  const para = 'The community garden on the corner lot had a good year. Twelve families shared the beds, and the new rain barrels kept the tomatoes and beans watered through the dry weeks of July. Members met on the first Saturday of each month to plan the work and share what they had picked.';
  const row = (cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
  const pages = topics.map((title, i) => `
    <section>
      <h1>${i + 1}. ${title}</h1>
      <p>${para}</p>
      <p>${para.split('. ').slice(1).join('. ')}</p>
      <table><thead><tr><th>Item</th><th>Spring</th><th>Summer</th><th>Autumn</th></tr></thead><tbody>
        ${row(['Beds in use', 10 + i, 12, 11])}${row(['Volunteer hours', 40 + i * 3, 64, 38])}${row(['Harvest (kg)', 12, 80 + i * 5, 45])}${row(['Water (litres)', 900, 2400, 1100])}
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
  const path = join(tmpdir(), 'usethiskit-garden-report.pdf');
  await page.pdf({ path, format: 'A4', margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' } });
  await browser.close();
  return path;
}
const pdf = await samplePdf();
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
    const tool = (name) => frame.locator(`.st-ptool[data-tool="${name}"]`);
    const option = (id) => frame.locator(`.studio__opt[data-opt="${id}"]`);
    const open = async (path) => {
      await page.goto(`${origin}${path}`);
      await frame.locator('.drop').first().waitFor();
      await frame.locator('input[type=file]').first().setInputFiles([pdf]);
      await frame.locator('.st-card img:not([hidden])').first().waitFor();
      await page.waitForTimeout(1200);
    };

    await open('/pdf-studio/');
    await shot('01-pages');
    await frame.locator('.st-card .pagecard__main').nth(1).click();
    await frame.locator('.st-card .pagecard__main').nth(4).click();
    await shot('02-pages-two-picked');
    await tool('edit').click();
    await frame.locator('.st-edit__page[src]').waitFor();
    await option('middle').click();
    await page.keyboard.type('Checked by Asha');
    await shot('03-edit-text');
    // Sign: a signature drawn on the pad, then placed in the middle of the page.
    await tool('sign').click();
    await option('sign-draw').click();
    await option('ink-blue').click();
    await frame.locator('.signpad__canvas').evaluate((pad) => {
      const r = pad.getBoundingClientRect();
      const fire = (type, x, y) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: r.left + r.width * x, clientY: r.top + r.height * y }));
      const path = [[0.12, 0.62], [0.18, 0.3], [0.24, 0.66], [0.32, 0.34], [0.4, 0.62], [0.5, 0.42], [0.62, 0.6], [0.74, 0.38], [0.86, 0.56]];
      fire('pointerdown', ...path[0]);
      for (const p of path.slice(1)) fire('pointermove', ...p);
      fire('pointerup', ...path[path.length - 1]);
    });
    await shot('12-sign-draw');
    await option('sign-use').click();
    await shot('13-sign-placed');
    await tool('shrink').click();
    await frame.locator('#studio-m-level').fill('60');
    await frame.locator('.st-pvalue').filter({ hasText: /B$/ }).waitFor({ timeout: 30_000 });
    await shot('04-shrink');
    await tool('lock').click();
    await frame.locator('#studio-m-pw').fill('four words in a row');
    await shot('05-lock');
    await tool('clean').click();
    await shot('06-clean');
    await frame.locator('.studio__menubtn').click();
    await frame.getByRole('menuitem', { name: 'File name' }).click();
    await shot('07-export');
    await frame.locator('.studio__menubtn').click();
    await shot('08-menu');
    // The result: shrunk, cleaned and locked, and what was done in a few lines.
    await page.keyboard.press('Escape');
    await frame.locator('.st-pexport').click();
    await frame.getByText('Your PDF is ready').waitFor();
    await shot('09-result');

    // In Russian, for the longest words: the pages with two picked, and Edit.
    if (size.name === 'android') {
      await open('/ru/pdf-studio/');
      await frame.locator('.st-card .pagecard__main').nth(1).click();
      await frame.locator('.st-card .pagecard__main').nth(4).click();
      await shot('10-ru-pages-two-picked');
      await tool('edit').click();
      await frame.locator('.st-edit__page[src]').waitFor();
      await shot('11-ru-edit');
    }
    await browser.close();
  }
} finally {
  await close();
}
