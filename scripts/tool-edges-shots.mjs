// SPDX-License-Identifier: AGPL-3.0-or-later
// How much side space a tool page leaves between the window's edge and the tool's own content, in the normal
// (not full screen) view (docs/DESIGN.md). Three layers are measured:
// the page's margin, the coloured box around the tool, and the white card inside the sealed frame.
//
//   pnpm build && node scripts/tool-edges-shots.mjs <before|after> [--no-shots]
//
// Writes docs/design/tool-edges/<before|after>/measure.json, and screenshots of PDF Studio, Image Studio and
// Merge PDF at 412, 650 and 1280 px wide.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const when = process.argv[2];
if (when !== 'before' && when !== 'after') throw new Error('Say "before" or "after".');
const shots = !process.argv.includes('--no-shots');
const outDir = join(root, 'docs/design/tool-edges', when);
mkdirSync(outDir, { recursive: true });

const widths = [360, 412, 650, 768, 900, 1280, 1920];
const tools = ['pdf-studio', 'image-studio', 'merge-pdf', 'compress-image', 'blur-image', 'json-formatter'];
const shotTools = ['pdf-studio', 'image-studio', 'merge-pdf'];
const shotWidths = [412, 650, 1280];
const langs = ['', 'ru/'];

const { origin, close } = await startServer(0);
const browser = await chromium.launch();
const rows = [];
try {
  for (const lang of langs) {
    for (const width of widths) {
      const height = width < 700 ? 900 : 1000;
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: width < 700 });
      const page = await context.newPage();
      for (const tool of tools) {
        await page.goto(`${origin}/${lang}${tool}/`);
        const frame = page.frameLocator('iframe.toolframe__frame');
        await frame.locator('.work').first().waitFor({ timeout: 20000 });
        await page.waitForTimeout(300);
        const outer = await page.evaluate(() => {
          const r = (el) => el.getBoundingClientRect();
          const stage = document.querySelector('.a-tool__stage');
          const iframe = document.querySelector('iframe.toolframe__frame');
          const lead = document.querySelector('.a-tool__lead');
          return {
            vw: document.documentElement.clientWidth,
            stageLeft: r(stage).left,
            stageRight: document.documentElement.clientWidth - r(stage).right,
            frameLeft: r(iframe).left,
            frameRight: document.documentElement.clientWidth - r(iframe).right,
            leadLeft: r(lead).left,
            scrollsSideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          };
        });
        const inner = await frame.locator('.work').first().evaluate((work) => {
          const s = getComputedStyle(work);
          const r = work.getBoundingClientRect();
          const inL = parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
          const inR = parseFloat(s.borderRightWidth) + parseFloat(s.paddingRight);
          return { cardLeft: r.left, cardRight: document.documentElement.clientWidth - r.right, inL, inR, frameWidth: document.documentElement.clientWidth };
        });
        const row = {
          lang: lang || 'en',
          width,
          tool,
          pageMargin: Math.round(outer.stageLeft),
          boxPadding: Math.round(outer.frameLeft - outer.stageLeft),
          cardEdge: Math.round(inner.cardLeft + inner.inL),
          contentLeft: Math.round(outer.frameLeft + inner.cardLeft + inner.inL),
          contentRight: Math.round(outer.frameRight + inner.cardRight + inner.inR),
          contentWidth: Math.round(inner.frameWidth - inner.cardLeft - inner.cardRight - inner.inL - inner.inR),
          leadLeft: Math.round(outer.leadLeft),
          scrollsSideways: outer.scrollsSideways,
        };
        rows.push(row);
        console.log(JSON.stringify(row));
        if (shots && !lang && shotTools.includes(tool) && shotWidths.includes(width)) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(200);
          await page.screenshot({ path: join(outDir, `${tool}-${width}.png`) });
          // Image Studio with a picture open, the case the owner showed at about 650 px wide.
          if (tool === 'image-studio' && width !== 1280) {
            await frame.locator('input[type=file]').first().setInputFiles(join(root, 'tests/fixtures/out/photo-tall.png'));
            await frame.locator('.studio__editor').first().waitFor({ timeout: 20000 }).catch(() => {});
            await page.waitForTimeout(800);
            await page.locator('.a-tool__stage').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 8));
            await page.waitForTimeout(300);
            await page.screenshot({ path: join(outDir, `${tool}-${width}-in-use.png`) });
          }
        }
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  await close();
}
writeFileSync(join(outDir, 'measure.json'), JSON.stringify(rows, null, 1) + '\n');
