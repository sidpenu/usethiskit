// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of the single-job picture tools' phone editor (packages/tool-sdk/src/phoneeditor.ts, docs/DESIGN.md) at
// iPhone and Android screen sizes: Crop, Resize, Compress, Convert, HEIC to JPG, Blur, Remove Photo Location and
// Passport Photo, a Save bar, and Resize and Blur in Russian. The pictures are the test pictures (tests/fixtures).
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/image-tools-phone-shots.mjs [group]
//
// group: "first" (Crop and Resize), or all of them when left out. Pictures go to docs/design/image-tools-phone/.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design/image-tools-phone');
mkdirSync(outDir, { recursive: true });
const fx = (name) => join(root, 'tests/fixtures/out', name);
const first = process.argv[2] === 'first';
const sizes = [
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
];

const { origin, close } = await startServer(0);
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    const context = await browser.newContext({ ...size.options, timezoneId: 'Europe/London', locale: 'en-GB' });
    const page = await context.newPage();
    const frame = page.frameLocator('iframe.toolframe__frame');
    const shot = async (state) => {
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(outDir, `${size.name}-${state}.png`) });
    };
    const option = (id) => frame.locator(`.studio__opt[data-opt="${id}"]`);
    const open = async (path, files) => {
      await page.goto(`${origin}/${path}/`);
      await frame.locator('.drop').first().waitFor();
      await frame.locator('input[type=file]').first().setInputFiles(files.map(fx));
      await frame.locator('.pe').waitFor();
      await page.waitForTimeout(900);
    };

    // Crop: a 4:5 frame on the picture.
    await open('crop-image', ['scene.png']);
    await frame.locator('.pe__opts').getByRole('button', { name: '4:5', exact: true }).click();
    await shot('01-crop');
    // Resize: two pictures, by size, with the number and the size it makes.
    await open('resize-image', ['scene.png', 'photo-wide.jpg']);
    await option('preset-1080').click();
    await shot('02-resize');
    if (!first) {
      // Compress: one slider with the new size and the saving.
      await open('compress-image', ['photo-wide.jpg', 'scene.png']);
      await frame.locator('#pe-step').fill('70');
      await page.waitForTimeout(1200);
      await shot('03-compress');
      // The Save bar, for any tool.
      await frame.locator('.pe__save').click();
      await shot('04-save-bar');
      // Convert: the kinds and Quality, with its slider open.
      await open('convert-image', ['photo-wide.jpg', 'scene.png', 'see-through.png']);
      await option('quality').click();
      await shot('05-convert');
      // HEIC to JPG.
      await open('heic-to-jpg', ['IMG_4021.heic']);
      await shot('06-heic-to-jpg');
      // Blur: two boxes, the warning in the line.
      await open('blur-image', ['secret-shot.png']);
      await option('add').click();
      await option('style-black').click();
      await option('style-blur').click();
      await shot('07-blur');
      // Remove Photo Location: what was removed, in a few words.
      await open('remove-photo-location', ['photo-phone.jpg', 'photo-phone-2.jpg']);
      await frame.locator('.pe__found').waitFor();
      await shot('08-location');
      // Passport Photo: the frame and the head guide, the country and the size in the line.
      await open('passport-photo', ['photo-upright.jpg']);
      await shot('09-passport');
      // In Russian, for the longest words: Resize and Blur.
      if (size.name === 'android') {
        await open('ru/resize-image', ['photo-wide.jpg']);
        await shot('10-ru-resize');
        await open('ru/blur-image', ['secret-shot.png']);
        await option('add').click();
        await shot('11-ru-blur');
      }
    }
    await browser.close();
  }
} finally {
  await close();
}
