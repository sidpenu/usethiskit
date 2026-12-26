// SPDX-License-Identifier: AGPL-3.0-or-later
// Image Studio's row of tools takes every press, on WebKit (Safari's engine): a phone, and a narrow desktop window with
// a mouse, where the page's scroll bar goes when the editor fills the screen and the frame grows wider. A press on a
// tool made as soon as the row shows, after a picture was opened, must open that tool. It once did not: the row moved
// under the pointer while the editor found its height (tools/image-studio/ui.ts, measureRoom). Each tool is pressed on
// twenty fresh loads.
import { expect, test } from '@playwright/test';
import { chooseFiles, openTool } from './helpers';

const TOOLS = ['crop', 'rotate', 'adjust', 'hide', 'resize', 'compress', 'convert'];
const LOADS = 20;

test.describe('Image Studio: the row of tools takes every press, as soon as it shows', () => {
  test.describe.configure({ timeout: 240_000 });
  test.beforeEach(async ({ browserName, isMobile, page }) => {
    test.skip(browserName !== 'webkit', 'Safari’s engine: a phone, and a narrow desktop window.');
    if (!isMobile) await page.setViewportSize({ width: 900, height: 700 });
  });

  for (const id of TOOLS) {
    test(`${id}: pressed at once on ${LOADS} fresh loads, it opens every time`, async ({ page }) => {
      for (let n = 1; n <= LOADS; n++) {
        const frame = await openTool(page, 'image-studio');
        await chooseFiles(frame, ['scene.png']);
        const button = frame.locator(`.studio__tool[data-tool="${id}"]`);
        // No waiting for the picture: the press is made the moment the button can be pressed.
        await button.click();
        await expect(button, `load ${n}: the press on ${id} opened it`).toHaveAttribute('aria-pressed', 'true', { timeout: 3_000 });
      }
    });
  }
});
