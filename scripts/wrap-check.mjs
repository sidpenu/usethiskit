// SPDX-License-Identifier: AGPL-3.0-or-later
// Finds headings and short lines that wrap early on a wide window: text that breaks onto a second line
// while it would fit on one in the space beside it. Long reading text (how-to, questions, .prose) is
// not counted: it is meant to keep a comfortable line length.
//
//   node scripts/wrap-check.mjs [width ...]     serves apps/web/dist and checks the main pages
import { chromium } from '@playwright/test';
import { startServer } from './serve.mjs';

const widths = process.argv.slice(2).map(Number).filter(Boolean);
const sizes = widths.length ? widths : [1440, 1920];
const pages = ['/', '/tools/', '/pdf-tools/', '/image-tools/', '/data-tools/', '/apps/', '/privacy/', '/open-source/', '/merge-pdf/', '/pdf-studio/', '/passport-photo/', '/json-formatter/', '/404.html', '/es/tools/', '/fr/pdf-tools/', '/hi/', '/ja/privacy/', '/ru/merge-pdf/'];

const { origin, stop } = await startServer(0);
const browser = await chromium.launch();
let found = 0;
for (const width of sizes) {
  const context = await browser.newContext({ viewport: { width, height: 1000 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  for (const path of pages) {
    await page.goto(origin + path);
    const early = await page.evaluate(() => {
      const out = [];
      const skip = '.prose, .faq, .a-foot, nav, .toolsearch, .drop, .dropcard, .codecard, .famcard, .toolcard, .trustcard, .steplist, .safenote, .safecard, .quick, .pinchooser, .appgrid, .shelf, .chip, label, button';
      for (const el of document.querySelectorAll('h1, h2, h3, p')) {
        if (el.closest(skip) || el.querySelector('.btn')) continue;
        const box = el.getBoundingClientRect();
        if (!box.width || !el.textContent.trim()) continue;
        const style = getComputedStyle(el);
        const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
        const lines = Math.round((box.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth)) / line);
        if (lines < 2) continue;
        // How wide the text would be on one line, in the same font.
        const probe = document.createElement('span');
        probe.textContent = el.textContent.trim().replace(/\s+/g, ' ');
        probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${style.font};letter-spacing:${style.letterSpacing}`;
        document.body.append(probe);
        const natural = probe.getBoundingClientRect().width;
        probe.remove();
        // The room it could have used: the width of the nearest block that holds it, the page's column.
        let room = 0;
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.display.includes('grid') && ps.gridTemplateColumns.split(' ').length > 1) {
            room = Math.max(room, el.parentElement.getBoundingClientRect().width);
            break;
          }
          if (p.classList.contains('wrap') || p.tagName === 'MAIN' || p.tagName === 'SECTION') {
            room = p.getBoundingClientRect().width - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight);
            break;
          }
        }
        // Wraps early: it would fit on one line in the room beside it, or the room is far wider than its box.
        if (room && natural < room - 8 && box.width < room - 120) out.push({ tag: el.tagName.toLowerCase(), cls: el.className, lines, width: Math.round(box.width), room: Math.round(room), natural: Math.round(natural), text: probe.textContent.slice(0, 70) });
      }
      return out;
    });
    for (const e of early) {
      found++;
      console.log(`${width}  ${path.padEnd(18)} <${e.tag}${e.cls ? '.' + String(e.cls).split(' ')[0] : ''}> ${e.lines} lines in ${e.width}px, one line needs ${e.natural}px of ${e.room}px: "${e.text}"`);
    }
  }
  await context.close();
}
await browser.close();
await stop();
console.log(found ? `${found} early wraps.` : 'No early wraps.');
