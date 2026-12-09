// SPDX-License-Identifier: AGPL-3.0-or-later
// A quick check that the built site opens in the three browser engines.
import { chromium, firefox, webkit } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { startServer } from '../scripts/serve.mjs';
const { origin, close } = await startServer(4181);
for (const [name, type] of [['chromium', chromium], ['firefox', firefox], ['webkit', webkit]]) {
  let browser; try { browser = await type.launch(); } catch { browser = await type.launch({ channel: 'moz-firefox' }); }
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const log = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(m.type() + ': ' + m.text().slice(0, 220)); });
  page.on('pageerror', (e) => log.push('pageerror: ' + String(e).slice(0, 220)));
  const requests = [];
  page.on('request', (r) => requests.push(r.url().replace(origin, '')));
  await page.goto(origin + '/json-formatter/', { waitUntil: 'load' });
  let ready = true;
  try { await page.waitForSelector('.toolframe.is-ready', { timeout: 8000 }); } catch { ready = false; }
  let out = '(frame not ready)', status = '';
  if (ready) {
    const f = page.frameLocator('iframe.toolframe__frame');
    try {
      await f.locator('#json-in').fill('{"n":12345678901234567890,"a":[1,2]}', { timeout: 5000 });
      await page.waitForTimeout(700);
      out = await f.locator('#json-out').inputValue();
      status = (await f.locator('#json-status').textContent()).slice(0, 160);
    } catch (e) { out = 'ERR ' + String(e.message).split('\n')[0]; }
  }
  const h = await page.evaluate(() => document.querySelector('iframe.toolframe__frame')?.style.height);
  console.log(`== ${name} ${browser.version()} ready=${ready} frameHeight=${h}`);
  console.log('   output:', JSON.stringify(out).slice(0, 120));
  console.log('   status:', status);
  console.log('   requests:', requests.filter((u) => !u.startsWith('blob:')).join(' ').slice(0, 300));
  console.log('   console:', log.length ? log.slice(0, 6).join('\n            ') : 'clean');
  await page.screenshot({ path: fileURLToPath(new URL(`out/smoke-json-${name}.png`, import.meta.url)), fullPage: false });
  await browser.close();
}
await close();
