// SPDX-License-Identifier: AGPL-3.0-or-later
// The tool's box does not eat the sides (docs/DESIGN.md): at a narrow app window
// the tool's content starts about 20 px from the window's edge, the title keeps the page's margin, nothing scrolls
// sideways, and a tool still works from start to end at that width.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, saved } from './helpers';

/** Where the tool's own content starts, from the window's left and right edges, through the coloured box and the white card. */
async function sideSpace(page: Page, frame: FrameLocator) {
  const outer = await page.evaluate(() => {
    const iframe = document.querySelector('iframe.toolframe__frame')!.getBoundingClientRect();
    const lead = document.querySelector('.a-tool__lead')!.getBoundingClientRect();
    const root = document.documentElement;
    return { left: iframe.left, right: root.clientWidth - iframe.right, lead: lead.left, sideways: root.scrollWidth > root.clientWidth };
  });
  const inner = await frame.locator('.work').first().evaluate((work) => {
    const s = getComputedStyle(work);
    const r = work.getBoundingClientRect();
    return {
      left: r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft),
      right: document.documentElement.clientWidth - r.right + parseFloat(s.borderRightWidth) + parseFloat(s.paddingRight),
    };
  });
  return { left: outer.left + inner.left, right: outer.right + inner.right, lead: outer.lead, sideways: outer.sideways };
}

test.describe('The tool runs nearly edge to edge in a narrow window', () => {
  test.use({ viewport: { width: 650, height: 900 } });

  test('Merge PDF at 650 px: little side space, and it joins two files', async ({ page }) => {
    const frame = await openTool(page, 'merge-pdf');
    const space = await sideSpace(page, frame);
    // Before this change: 47 px on each side, through three layers.
    expect(space.left).toBeLessThanOrEqual(24);
    expect(space.right).toBeLessThanOrEqual(24);
    expect(space.lead, 'the title and its text keep the page margin').toBeGreaterThanOrEqual(16);
    expect(space.sideways).toBe(false);

    await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(2);
    await frame.getByRole('button', { name: 'Merge 2 files' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).pageCount).toBe(5);
  });

  test('full screen is unchanged: the box has no colour and no margin of its own', async ({ page }) => {
    await openTool(page, 'merge-pdf');
    await page.getByRole('button', { name: 'Full screen' }).click();
    await expect(page.locator('html')).toHaveClass(/is-full/);
    const stage = await page.locator('.a-tool__stage').evaluate((el) => {
      const s = getComputedStyle(el);
      return { margin: s.marginLeft, padding: s.paddingLeft, image: s.backgroundImage };
    });
    expect(stage).toEqual({ margin: '0px', padding: '0px', image: 'none' });
  });
});
