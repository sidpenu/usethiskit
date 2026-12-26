// SPDX-License-Identifier: AGPL-3.0-or-later
// Behaviour that depends on the screen or the pointer: the action bar that
// follows a long list of pages, and the mouse shortcuts.
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, pageLabels, saved } from './helpers';

test('with a long document, the main button follows at the bottom of the screen', async ({ page, isMobile }) => {
  test.skip(isMobile, 'On a phone the tool is an editor with Save always on top: pdf-tools-phone.spec.ts.');
  const frame = await openTool(page, 'delete-pdf-pages');
  await chooseFiles(frame, ['big.pdf']);
  await expect(frame.locator('.pagecard')).toHaveCount(80);
  await frame.locator('.pagecard__main').nth(1).click();
  // The tool's own button is far below, so the page shows a copy of it.
  const bar = page.locator('.actionbar');
  await expect(bar).toBeVisible();
  await expect(bar.locator('button')).toHaveText('Remove 1 page');
  await bar.locator('button').click();
  // The result replaces the long list, and the page scrolls back so it can be seen.
  await expect(frame.getByText('Your PDF is ready')).toBeInViewport();
  const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
  const result = inspectPdf(file.path);
  expect(result.pageCount).toBe(79);
  expect(result.pages[1].text).toBe('BIG page 3');
});

test('only pages near the screen get a preview drawn', async ({ page }) => {
  const frame = await openTool(page, 'split-pdf');
  await chooseFiles(frame, ['big.pdf']);
  await expect(frame.locator('.pagecard')).toHaveCount(80);
  await frame.locator('.pagecard').first().scrollIntoViewIfNeeded();
  await expect(frame.locator('.pagecard__img:not([hidden])').first()).toBeVisible();
  await page.waitForTimeout(1500);
  const drawn = await frame.locator('.pagecard__img:not([hidden])').count();
  expect(drawn, 'the pages at the top have previews').toBeGreaterThan(0);
  expect(drawn, 'pages far below are left until they are scrolled to').toBeLessThan(80);
  await frame.locator('.pagecard').last().scrollIntoViewIfNeeded();
  await expect(frame.locator('.pagecard').last().locator('.pagecard__img:not([hidden])')).toBeVisible();
});

test.describe('with a mouse', () => {
  test.skip(({ isMobile }) => isMobile, 'These shortcuts need a mouse and a keyboard.');

  test('Shift and a click marks every page in between', async ({ page }) => {
    const frame = await openTool(page, 'delete-pdf-pages');
    await chooseFiles(frame, ['long.pdf']);
    await frame.locator('.pagecard__main').nth(2).click();
    await frame.locator('.pagecard__main').nth(6).click({ modifiers: ['Shift'] });
    await expect(frame.locator('.pagecard.is-marked')).toHaveCount(5);
    await expect(frame.getByLabel('Pages to remove')).toHaveValue('3-7');
  });

  test('a page can be dragged onto another to move it there', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Firefox starts the drag (dragstart fires), but the test tool cannot finish a native drag there.');
    const frame = await openTool(page, 'organize-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    await frame.locator('.pagecard').nth(2).locator('.pagecard__face').dragTo(frame.locator('.pagecard').nth(0).locator('.pagecard__face'));
    await expect(pageLabels(frame)).toHaveText(['3', '1', '2']);
  });

  test('files can be dragged into a new order in Merge PDF', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Firefox starts the drag (dragstart fires), but the test tool cannot finish a native drag there.');
    const frame = await openTool(page, 'merge-pdf');
    await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf', 'charlie.pdf']);
    await frame.locator('.filerow').nth(2).locator('.filerow__name').dragTo(frame.locator('.filerow').nth(0).locator('.filerow__name'));
    await expect(frame.locator('.filerow__name')).toHaveText(['charlie.pdf', 'alpha.pdf', 'bravo.pdf']);
  });

  test('Escape cancels a move', async ({ page }) => {
    const frame = await openTool(page, 'organize-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Move page 2', exact: true }).press('Enter');
    await expect(frame.getByText('Moving this page')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(frame.getByText('Moving this page')).toHaveCount(0);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
  });
});
