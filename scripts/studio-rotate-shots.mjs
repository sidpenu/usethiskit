// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of Image Studio's row of tools with Rotate as its own tool and Blur named so (docs/DESIGN.md), at phone
// sizes and on a computer: the row, the Rotate bar, Straighten's line, the Blur bar, and the row in Russian.
// Run after `pnpm build`: node scripts/studio-rotate-shots.mjs. Pictures go to docs/design/studio-rotate-blur/.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/studio-rotate-blur');
mkdirSync(outDir, { recursive: true });
const scene = join(root, 'tests/fixtures/out/scene.png');
const sizes = [
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
];

const { origin, close } = await startServer(0);
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    const context = await browser.newContext({ ...size.options, timezoneId: 'Europe/London', locale: 'en-GB' });
    const page = await context.newPage();
    const frame = page.frameLocator('iframe.toolframe__frame');
    const shot = async (state) => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(outDir, `${size.name}-${state}.png`) });
    };
    const tool = (name) => frame.locator(`.studio__tool[data-tool="${name}"]`);
    const option = (id) => frame.locator(`.studio__opt[data-opt="${id}"]`);
    const open = async (path) => {
      await page.goto(`${origin}/${path}/`);
      await frame.locator('.drop').first().waitFor();
      await frame.locator('input[type=file]').first().setInputFiles([scene]);
      await frame.locator('.studio__editor:not([hidden])').waitFor();
      await page.waitForTimeout(800);
    };
    await open('image-studio');
    if (size.name === 'desktop') {
      // A computer: Rotate in the rail after Crop, with its own panel; Blur named so.
      await frame.locator('.studio__editor').evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.evaluate(() => scrollBy(0, -90));
      await tool('rotate').click();
      await shot('01-rotate');
      await tool('hide').click();
      await shot('02-blur');
      await browser.close();
      continue;
    }
    // 1. The row of tools: Crop, Rotate, Adjust, Blur, …
    await shot('01-tools');
    // 2. Rotate's bar: Turn left, Turn right, Mirror, Upside down, Straighten.
    await tool('rotate').click();
    await shot('02-rotate');
    // 3. Straighten's slim line.
    await option('straighten').click();
    await shot('03-straighten');
    // 4. Blur's bar, with a box added.
    await tool('hide').click();
    await option('add').click();
    await shot('04-blur');
    // 5. Blur with a small oval: a tap with Oval chosen puts one the size of a face; the handle and the X on its curve.
    await option('clear').click();
    await option('oval').click();
    const stage = await frame.locator('.studio__stage').boundingBox();
    await page.mouse.click(stage.x + stage.width * 0.45, stage.y + stage.height * 0.55);
    await shot('05-blur-oval');
    // 6. In Russian: the row and Rotate's bar.
    if (size.name === 'android') {
      await open('ru/image-studio');
      await tool('rotate').click();
      await shot('06-ru-rotate');
    }
    await browser.close();
  }
} finally {
  await close();
}
