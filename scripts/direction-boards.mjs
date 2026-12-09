// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds one overview image per visual direction from the real screenshots in
// docs/design/directions, so a direction can be judged at a glance on desktop,
// iPhone and Android sizes. Run after scripts/screenshots.mjs.
//
//   node scripts/direction-boards.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const dir = resolve(dirname(fileURLToPath(import.meta.url)), '../docs/design/directions');
const img = async (name) => `data:image/png;base64,${(await readFile(resolve(dir, name))).toString('base64')}`;

const boards = [
  { id: 'a', title: 'Direction A: Daylight', note: 'Airy white pages, soft sky and lavender tints, navy ink, pill buttons. Closest to the reference image.' },
  { id: 'b', title: 'Direction B: Studio', note: 'Warm paper, near-black ink, hairline borders, one violet signal colour, app-style side rail.' },
];

const browser = await chromium.launch();
for (const b of boards) {
  const shot = async (label, file, cls) => `<figure class="${cls}"><div class="frame"><img src="${await img(`${b.id}-${file}.png`)}" alt=""></div><figcaption>${label}</figcaption></figure>`;
  const html = `<!doctype html><meta charset="utf-8"><style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 56px 64px 64px; width: 2400px; background: #eef0f4; font: 500 22px/1.4 system-ui, 'Segoe UI', sans-serif; color: #10131c; }
    h1 { margin: 0; font-size: 44px; letter-spacing: -0.02em; }
    p.note { margin: 10px 0 36px; color: #4d5567; font-size: 24px; }
    .row { display: flex; gap: 40px; align-items: flex-start; }
    .row + .row { margin-top: 44px; }
    figure { margin: 0; }
    figcaption { margin-top: 14px; font-size: 20px; color: #4d5567; }
    .frame { overflow: hidden; background: #fff; border-radius: 18px; box-shadow: 0 2px 6px rgba(16,19,28,.08), 0 24px 60px -20px rgba(16,19,28,.28); }
    .frame img { display: block; width: 100%; }
    .desk { flex: 1; } .desk .frame { height: 860px; }
    .phone { width: 400px; flex: none; } .phone .frame { border-radius: 34px; border: 8px solid #10131c; }
  </style>
  <h1>${b.title}</h1><p class="note">${b.note} Real browser screenshots of real pages. The tools are not wired up yet.</p>
  <div class="row">
    ${await shot('Homepage, desktop 1440 px (top of page)', 'home-desktop', 'desk')}
    ${await shot('Tool page with files added, desktop 1440 px (top of page)', 'tool-files-desktop', 'desk')}
  </div>
  <div class="row">
    ${await shot('Homepage, iPhone 15 (WebKit)', 'home-iphone', 'phone')}
    ${await shot('Tool page, iPhone 15', 'tool-empty-iphone', 'phone')}
    ${await shot('Files added, iPhone 15', 'tool-files-iphone', 'phone')}
    ${await shot('Homepage, Pixel 7 (Chromium)', 'home-android', 'phone')}
    ${await shot('Result, Pixel 7', 'tool-done-android', 'phone')}
  </div>`;
  const page = await browser.newPage({ viewport: { width: 2400, height: 1200 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: 'load' });
  const out = resolve(dir, `direction-${b.id}-overview.png`);
  await writeFile(out, await page.screenshot({ fullPage: true }));
  await page.close();
  console.log('wrote', out);
}
await browser.close();
