// SPDX-License-Identifier: AGPL-3.0-or-later
// On a phone, someone who opens a tool page sees the tool's name, its Pin, the tool's own start button and
// the promise under it on the first screen, without scrolling: above the tab bar fixed to the bottom of the screen.
// The top of a tool page is kept short for this (ToolPage.astro, and the tool page styles in site.css).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openTool, TOOLS } from './helpers';

/** The part of the screen a visitor can see on arrival: under the bar at the top, over the tab bar at the bottom. */
async function firstScreen(page: Page): Promise<{ top: number; bottom: number }> {
  const height = page.viewportSize()!.height;
  const head = await page.locator('.a-top').boundingBox();
  const tabs = await page.locator('.tabbar').boundingBox();
  return { top: head ? head.y + head.height : 0, bottom: tabs && tabs.height > 0 ? tabs.y : height };
}

async function box(what: Locator): Promise<{ y: number; height: number }> {
  const found = await what.boundingBox();
  expect(found, 'it is drawn').not.toBeNull();
  return found!;
}

test.describe('the first screen of a tool page on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'The first screen is short on a phone. On a computer there is room.');

  for (const id of TOOLS) {
    test(`${id}: the name, the Pin, the start button and the promise under it are on the first screen`, async ({ page }) => {
      const frame = await openTool(page, id);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => window.scrollY), 'the page has not been scrolled').toBe(0);
      const screen = await firstScreen(page);

      // A tool that opens files starts with the button of its file box. A tool for pasted text starts with its first button.
      // Passport Photo asks for the country first: its file box comes after that, so it starts with the country list.
      const drop = frame.locator('.drop:visible .btn-primary');
      const hasDrop = (await drop.count()) > 0;
      const start = hasDrop ? drop.first() : frame.locator('.work select:visible, .work button:visible').first();
      await expect(start).toBeVisible();

      const parts: [string, Locator][] = [
        ['the name', page.locator('h1')],
        ['the Pin', page.locator('.a-tool__head [data-pin]')],
        ['the start button', start],
      ];
      // A file box carries the promise right under its button.
      if (hasDrop) parts.push(['the promise under the button', frame.locator('.drop:visible .promisechips').first()]);
      for (const [name, what] of parts) {
        const b = await box(what);
        expect(b.y, `${name} starts below the bar at the top (${Math.round(b.y)} px, the bar ends at ${Math.round(screen.top)})`).toBeGreaterThanOrEqual(screen.top - 1);
        expect(b.y + b.height, `${name} ends above the tab bar (${Math.round(b.y + b.height)} px, the tab bar starts at ${Math.round(screen.bottom)})`).toBeLessThanOrEqual(screen.bottom + 1);
      }

      // The Pin sits beside the name, on the same line, and takes taps over 44 px.
      const name = await box(page.locator('h1'));
      const pin = await box(page.locator('.a-tool__head [data-pin]'));
      expect(pin.y, 'the Pin is level with the name').toBeLessThan(name.y + name.height);
      const tap = await page.locator('.a-tool__head [data-pin]').evaluate((el) => {
        const drawn = el.getBoundingClientRect();
        const after = getComputedStyle(el, '::after');
        return drawn.height + (after.position === 'absolute' ? -2 * parseFloat(after.top || '0') : 0);
      });
      expect(tap, 'the Pin takes taps over at least 44 px').toBeGreaterThanOrEqual(44);
    });
  }
});
