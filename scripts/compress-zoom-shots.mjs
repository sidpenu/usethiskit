// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of Compress PDF's preview at "Fit" and zoomed in to 400% (tools/compress-pdf/zoom.ts), at desktop,
// iPhone and Android screen sizes. The PDF is a sample page written here: a heading, paragraphs and a photo-like
// picture, so that letters and picture detail can be seen up close.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/compress-zoom-shots.mjs
//
// Pictures go to docs/design/compress-zoom/<size>-<fit|zoomed|zoomed-original>.png.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { loadEngine } from '@usethiskit/pdf-engine';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/compress-zoom');
mkdirSync(outDir, { recursive: true });
/** A sample page: a heading, a few paragraphs and a large picture with soft colours and fine detail. */
async function samplePdf() {
  const m = await loadEngine();
  const [w, h] = [2400, 1600];
  const pix = new m.Pixmap(m.ColorSpace.DeviceRGB, [0, 0, w, h], false);
  const px = pix.getPixels();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const hill = y > h * (0.62 + 0.08 * Math.sin(x / 260));
      const ring = Math.hypot(x - w * 0.72, y - h * 0.3) < h * 0.12;
      const grain = ((x * 7919 + y * 104729) % 23) - 11;
      px[i] = Math.max(0, Math.min(255, (ring ? 250 : hill ? 70 : 110 + (y / h) * 90) + grain));
      px[i + 1] = Math.max(0, Math.min(255, (ring ? 200 : hill ? 140 + 30 * Math.sin(x / 31) : 160 + (y / h) * 60) + grain));
      px[i + 2] = Math.max(0, Math.min(255, (ring ? 90 : hill ? 70 : 230) + grain));
    }
  }
  const jpeg = pix.asJPEG(92, false).slice();
  pix.destroy();
  const doc = new m.PDFDocument();
  const font = doc.addSimpleFont(new m.Font('Helvetica'));
  const bold = doc.addSimpleFont(new m.Font('Helvetica-Bold'));
  const image = doc.addImage(new m.Image(jpeg));
  const resources = doc.addObject({ Font: { F1: font, F2: bold }, XObject: { Im1: image } });
  const body = [
    'The village hall will be closed from the first to the tenth of March, while the roof is repaired.',
    'Bookings for April can be made at the front desk, or by leaving a note in the box by the door.',
    'The summer fair is planned for the last Saturday of June. Stalls, music and food are all welcome.',
    'Please bring your own cups to the Tuesday coffee morning. Tea, coffee and biscuits are provided.',
  ];
  let y = 770;
  let text = 'BT /F2 26 Tf 56 ' + y + ' Td (Village hall news) Tj ET ';
  y -= 40;
  for (const line of body) {
    text += 'BT /F1 11 Tf 56 ' + y + ' Td (' + line + ') Tj ET ';
    y -= 18;
  }
  text += 'q 483 0 0 322 56 ' + (y - 340) + ' cm /Im1 Do Q ';
  text += 'BT /F1 9 Tf 56 ' + (y - 360) + ' Td (The hall and the hill behind it, photographed in the morning.) Tj ET';
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, resources, text));
  const bytes = doc.saveToBuffer('').asUint8Array().slice();
  doc.destroy();
  const path = join(tmpdir(), 'usethiskit-sample-page.pdf');
  writeFileSync(path, bytes);
  return path;
}
const sample = await samplePdf();

const sizes = [
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const { origin, close } = await startServer(0);
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    const page = await (await browser.newContext(size.options)).newPage();
    await page.goto(`${origin}/compress-pdf/`);
    const frame = page.frameLocator('iframe.toolframe__frame');
    await frame.locator('.drop').first().waitFor();
    await frame.locator('input[type=file]').first().setInputFiles(sample);
    const picture = frame.locator('.smallpreview__page');
    for (let i = 0; i < 160 && !(await picture.evaluate((img) => img.complete && img.naturalWidth > 0).catch(() => false)); i++) await page.waitForTimeout(250);
    await page.waitForTimeout(500);
    const sharp = async () => {
      for (let i = 0; i < 80; i++) {
        if (await frame.locator('.zoomview__sharp').evaluate((img) => !img.hidden && img.complete && img.naturalWidth > 0)) break;
        await page.waitForTimeout(150);
      }
      await page.waitForTimeout(300);
    };
    // The page scrolls, not the frame: the zoom bar near the top of the screen.
    const show = async () => {
      const bar = await frame.locator('.zoombar').boundingBox();
      await page.evaluate((y) => scrollBy({ top: y - (innerWidth < 900 ? 80 : 100), behavior: 'instant' }), bar.y);
      await page.waitForTimeout(300);
    };
    await show();
    await page.screenshot({ path: join(outDir, `${size.name}-fit.png`) });
    await frame.getByLabel('Zoom', { exact: true }).fill('400');
    // To the heading and the first lines, at the top left of the page, as a person would move there.
    await frame.locator('.zoomview').focus();
    for (let n = 0; n < 12; n++) {
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('ArrowLeft');
    }
    await frame.locator('.zoomview').blur();
    await sharp();
    await show();
    await page.screenshot({ path: join(outDir, `${size.name}-zoomed.png`) });
    await frame.getByRole('button', { name: 'Original' }).click();
    await sharp();
    await page.screenshot({ path: join(outDir, `${size.name}-zoomed-original.png`) });
    await browser.close();
  }
} finally {
  await close();
}
