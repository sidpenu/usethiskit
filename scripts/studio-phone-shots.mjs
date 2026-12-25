// SPDX-License-Identifier: AGPL-3.0-or-later
// Screenshots of Image Studio's phone editor (tools/image-studio, docs/DESIGN.md), at iPhone and Android screen sizes, and of
// the computer layout: before a picture is chosen, a photo open with the row of tools, the Adjust panel, the Crop
// panel, Hide with a box drawn, zoomed in with two fingers, and several pictures. The pictures are scenes drawn here (sky, hills, a house with a
// sign, a person), at 3:4, 9:16 and 16:10, so that the changes can be seen. No real photo is used.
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
const sizes = [
  { name: 'iphone', engine: webkit, options: { ...devices['iPhone 15'] } },
  { name: 'android', engine: chromium, options: { ...devices['Pixel 7'] } },
  { name: 'desktop', engine: chromium, options: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
];

const { origin, close } = await startServer(0);
try {
  for (const size of sizes) {
    const browser = await size.engine.launch();
    const page = await (await browser.newContext(size.options)).newPage();
    const frame = page.frameLocator('iframe.toolframe__frame');
    const shot = async (state) => {
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(outDir, `${size.name}-${state}.png`) });
    };
    const tool = (name) => frame.locator(`.studio__tool[data-tool="${name}"]`);
    await page.goto(`${origin}/image-studio/`);
    await frame.locator('.drop').first().waitFor();
    await shot('start');
    await frame.locator('input[type=file]').first().setInputFiles([tall]);
    await frame.locator('.studio__editor:not([hidden])').waitFor();
    await page.waitForTimeout(800);
    if (size.name === 'desktop') {
      await frame.locator('.studio__editor').evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.evaluate(() => scrollBy(0, -90));
    }
    await shot('open');
    await tool('adjust').click();
    await frame.locator('#studio-brightness').fill('35');
    await frame.locator('#studio-brightness').dispatchEvent('change');
    await shot('adjust');
    await tool('crop').click();
    await shot('crop');
    await tool('hide').click();
    const stage = await frame.locator('.studio__stage').boundingBox();
    // Over the telephone number on the sign.
    await page.mouse.move(stage.x + stage.width * 0.13, stage.y + stage.height * 0.74);
    await page.mouse.down();
    await page.mouse.move(stage.x + stage.width * 0.55, stage.y + stage.height * 0.78, { steps: 6 });
    await page.mouse.up();
    await shot('hide');
    if (size.name !== 'desktop') {
      // Two fingers spread over the sign: zoomed in, to check the cover.
      await frame.locator('.studio__stage').evaluate((stage) => {
        const r = stage.getBoundingClientRect();
        const at = (fx, fy) => ({ x: r.left + r.width * fx, y: r.top + r.height * fy });
        const fire = (type, id, p) => (document.elementFromPoint(p.x, p.y) ?? stage).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 50 + id, pointerType: 'touch', isPrimary: id === 0, clientX: p.x, clientY: p.y }));
        const a0 = [at(0.32, 0.74), at(0.31, 0.74), at(0.24, 0.72), at(0.18, 0.7)];
        const b0 = [at(0.4, 0.78), at(0.48, 0.8), at(0.56, 0.82)];
        fire('pointerdown', 0, a0[0]);
        fire('pointermove', 0, a0[1]);
        fire('pointerdown', 1, b0[0]);
        for (let i = 1; i < 4; i++) {
          fire('pointermove', 0, a0[i]);
          fire('pointermove', 1, b0[Math.min(i, 2)]);
        }
        fire('pointerup', 0, a0[3]);
        fire('pointerup', 1, b0[2]);
      });
      await shot('zoom');
      await frame.locator('.studio__zoomfit').click();
    }
    await frame.locator('.studio__editor input[type=file]').first().setInputFiles([taller, wide]);
    await page.waitForTimeout(800);
    await shot('several');
    if (size.name !== 'desktop') {
      await frame.locator('.studio__count').click();
      await shot('pictures');
      await frame.locator('.studio__tool[data-tool="compress"]').scrollIntoViewIfNeeded();
      await frame.locator('.studio__savetop').click();
      await shot('save');
    }
    await browser.close();
  }
} finally {
  await close();
}
