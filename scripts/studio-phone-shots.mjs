// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of Image Studio's phone editor (tools/image-studio, docs/DESIGN.md), at iPhone and Android screen sizes, and of
// the computer layout, for the ten screens of the approved design: no tool, Crop, an Adjust slider, Looks, Hide with a box,
// the first tap on Faces, Resize, Compress, Convert and several pictures, and three in Russian for the longest words.
// The pictures are scenes drawn here (sky, hills, a house with a sign, a person) and the test faces. No real photo is used.
//
//   pnpm build && node tests/make-fixtures.mjs && node scripts/studio-phone-shots.mjs [folder]
//
// Pictures go to docs/design/<folder, studio-phone by default>/<size>-<state>.png.
import { chromium, devices, webkit } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'docs/design', process.argv[2] ?? 'studio-phone');
mkdirSync(outDir, { recursive: true });

/** Draws a simple scene in a browser and saves it as a JPG: sky, sun, hills, a house with a sign, a person, a tree. */
async function scene(width, height, name) {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const data = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, h * 0.65);
    sky.addColorStop(0, '#5b8fd6');
    sky.addColorStop(1, '#bcd7f0');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd25e';
    g.beginPath();
    g.arc(w * 0.78, h * 0.16, Math.min(w, h) * 0.08, 0, Math.PI * 2);
    g.fill();
    const hill = (y, amp, colour) => {
      g.fillStyle = colour;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / (w * 0.18)) * amp);
      g.lineTo(w, h);
      g.fill();
    };
    hill(h * 0.55, h * 0.04, '#7fae5a');
    hill(h * 0.66, h * 0.03, '#5d9442');
    // A house with a sign.
    const hx = w * 0.12, hw = w * 0.42, hy = h * 0.5, hh = h * 0.2;
    g.fillStyle = '#e9dcc4';
    g.fillRect(hx, hy, hw, hh);
    g.fillStyle = '#a2453a';
    g.beginPath();
    g.moveTo(hx - hw * 0.06, hy);
    g.lineTo(hx + hw / 2, hy - hh * 0.55);
    g.lineTo(hx + hw * 1.06, hy);
    g.fill();
    g.fillStyle = '#5a3d2b';
    g.fillRect(hx + hw * 0.42, hy + hh * 0.45, hw * 0.16, hh * 0.55);
    g.fillStyle = '#9cc7e8';
    g.fillRect(hx + hw * 0.1, hy + hh * 0.25, hw * 0.2, hh * 0.25);
    g.fillRect(hx + hw * 0.7, hy + hh * 0.25, hw * 0.2, hh * 0.25);
    g.fillStyle = '#1f3b5c';
    g.fillRect(hx + hw * 0.05, hy + hh * 1.08, hw * 0.9, hh * 0.28);
    g.fillStyle = '#fff';
    g.font = `bold ${Math.round(hh * 0.15)}px sans-serif`;
    g.textAlign = 'center';
    g.fillText('VILLAGE BAKERY', hx + hw / 2, hy + hh * 1.2);
    g.font = `${Math.round(hh * 0.1)}px sans-serif`;
    g.fillText('Open daily 7 – 4  ·  Tel 0123 456 789', hx + hw / 2, hy + hh * 1.31);
    // A person.
    const px = w * 0.72, py = h * 0.7, ps = Math.min(w, h) * 0.06;
    g.fillStyle = '#f0c8a0';
    g.beginPath();
    g.arc(px, py - ps * 2.2, ps * 0.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d9534f';
    g.fillRect(px - ps * 0.6, py - ps * 1.6, ps * 1.2, ps * 1.6);
    g.fillStyle = '#34495e';
    g.fillRect(px - ps * 0.55, py, ps * 0.45, ps * 1.3);
    g.fillRect(px + ps * 0.1, py, ps * 0.45, ps * 1.3);
    // A tree.
    g.fillStyle = '#6b4a2b';
    g.fillRect(w * 0.88, h * 0.5, w * 0.025, h * 0.14);
    g.fillStyle = '#3f7d35';
    g.beginPath();
    g.arc(w * 0.893, h * 0.47, Math.min(w, h) * 0.07, 0, Math.PI * 2);
    g.fill();
    return c.toDataURL('image/jpeg', 0.9);
  }, [width, height]);
  await browser.close();
  const path = join(tmpdir(), name);
  writeFileSync(path, Buffer.from(data.split(',')[1], 'base64'));
  return path;
}
const tall = await scene(1200, 1600, 'usethiskit-scene-3x4.jpg');
const taller = await scene(1080, 1920, 'usethiskit-scene-9x16.jpg');
const wide = await scene(1600, 1000, 'usethiskit-scene-16x10.jpg');
const faces = join(root, 'tests/fixtures/out/faces.png');
const sizes = [
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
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
    const tool = (name) => frame.locator(`.studio__tool[data-tool="${name}"]`);
    const option = (id) => frame.locator(`.studio__opt[data-opt="${id}"]`);
    await page.goto(`${origin}/image-studio/`);
    await frame.locator('.drop').first().waitFor();
    await frame.locator('input[type=file]').first().setInputFiles([tall]);
    await frame.locator('.studio__editor:not([hidden])').waitFor();
    await page.waitForTimeout(800);
    if (size.name === 'desktop') {
      // A computer keeps its layout: the picture, the rail of tools, the panel.
      await frame.locator('.studio__editor').evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.evaluate(() => scrollBy(0, -90));
      await shot('01-open');
      await tool('adjust').click();
      await shot('03-adjust');
      await browser.close();
      continue;
    }
    // 1. No tool picked: the picture, Original and the counter's corner, the row of tools.
    await shot('01-no-tool');
    // 2. Crop: the shapes, turn and mirror; the frame is on the picture.
    await tool('crop').click();
    await shot('02-crop');
    // 3. Adjust, with one slider in the slim line.
    await tool('adjust').click();
    await option('brightness').click();
    await frame.locator('#studio-m-brightness').fill('30');
    await frame.locator('#studio-m-brightness').dispatchEvent('change');
    await shot('03-adjust-slider');
    // 4. Adjust, the looks.
    await option('looks').click();
    await shot('04-adjust-looks');
    await option('looks-back').click();
    // 5. Hide, with a box over the telephone number.
    await tool('hide').click();
    const stage = await frame.locator('.studio__stage').boundingBox();
    await page.mouse.move(stage.x + stage.width * 0.13, stage.y + stage.height * 0.74);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width * 0.55, stage.y + stage.height * 0.78, { steps: 6 });
    await page.mouse.up();
    await shot('05-hide-box');
    // 7. Resize: the number in the slim line, the sizes in the bar.
    await tool('resize').click();
    await shot('07-resize');
    // 8. Compress: the quality, with the new size at the right.
    await tool('compress').scrollIntoViewIfNeeded();
    await tool('compress').click();
    await page.waitForTimeout(1200);
    await shot('08-compress');
    // 9. Convert: JPG, PNG, WebP.
    await tool('convert').scrollIntoViewIfNeeded();
    await tool('convert').click();
    await shot('09-convert');
    await tool('convert').click();
    // 10. Several pictures: the counter.
    await frame.locator('.studio__editor input[type=file]').first().setInputFiles([taller, wide]);
    await page.waitForTimeout(900);
    await shot('10-several');
    // 6. Hide, the first tap on Faces: the download as it goes (slowed down here), then the answer.
    // A page of its own whose background worker is held back, so that the finder's download is really slowed.
    const slowContext = await browser.newContext({ ...size.options, serviceWorkers: 'block' });
    const slowly = await slowContext.newPage();
    if (size.engine === chromium) {
      // A slow connection, so the finder's download shows its progress.
      const cdp = await slowContext.newCDPSession(slowly);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 50, downloadThroughput: 3_000_000, uploadThroughput: 1_000_000 });
    }
    await slowly.route('**/_ondemand/**', async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.continue();
    });
    const facesFrame = slowly.frameLocator('iframe.toolframe__frame');
    await slowly.goto(`${origin}/image-studio/`);
    await facesFrame.locator('.drop').first().waitFor();
    await facesFrame.locator('input[type=file]').first().setInputFiles([faces]);
    await facesFrame.locator('.studio__editor:not([hidden])').waitFor();
    await facesFrame.locator('.studio__tool[data-tool="hide"]').click();
    await facesFrame.locator('.studio__opt[data-opt="faces"]').click();
    await slowly.waitForTimeout(size.engine === chromium ? 5000 : 1200);
    await slowly.screenshot({ path: join(outDir, `${size.name}-06-hide-faces.png`) });
    await facesFrame.locator('.facefind__brief').waitFor({ timeout: 60_000 });
    await slowly.waitForTimeout(500);
    await slowly.screenshot({ path: join(outDir, `${size.name}-06-hide-faces-answer.png`) });
    await slowContext.close();
    // In Russian, for the longest words: Crop and Hide.
    if (size.name === 'android') {
      await page.goto(`${origin}/ru/image-studio/`);
      await frame.locator('.drop').first().waitFor();
      await frame.locator('input[type=file]').first().setInputFiles([tall]);
      await frame.locator('.studio__editor:not([hidden])').waitFor();
      await tool('hide').click();
      await shot('11-ru-hide');
      await tool('crop').click();
      await shot('12-ru-crop');
      await tool('adjust').click();
      await shot('13-ru-adjust');
    }
    await browser.close();
  }
} finally {
  await close();
}
