// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, pageLabels, saved, watchNetwork } from './helpers';

test.describe('JPG to PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('makes one page per picture, each the size of its picture', async ({ page }) => {
    const frame = await openTool(page, 'jpg-to-pdf');
    await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png', 'photo-sideways.jpg']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    await frame.locator('.pagecard').last().scrollIntoViewIfNeeded();
    await expect(frame.locator('.pagecard__img:not([hidden])')).toHaveCount(3);

    const network = watchNetwork(page);
    await frame.getByRole('button', { name: 'Make PDF from 3 pictures' }).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('pictures.pdf');
    const result = inspectPdf(file.path);
    // 640 x 400 and 300 x 500 pixels at 96 per inch. The third was taken with the phone held sideways.
    expect(result.pages.map((p) => [p.width, p.height])).toEqual([[480, 300], [225, 375], [300, 450]]);
    expect(result.pages.map((p) => p.pictures)).toEqual([1, 1, 1]);
    expect(network.requests).toEqual([]);
  });

  test('fits pictures on A4 paper, in the order chosen, with a turn', async ({ page }) => {
    const frame = await openTool(page, 'jpg-to-pdf');
    await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
    await frame.getByRole('button', { name: 'A4' }).click();
    await expect(frame.getByRole('group', { name: 'White edge' })).toBeVisible();

    await frame.getByRole('button', { name: 'Move picture 2, photo-tall.png', exact: true }).press('Enter');
    await frame.getByRole('button', { name: 'Move it here, before picture 1, photo-wide.jpg' }).click();
    // Turn the wide picture upright.
    await frame.getByRole('button', { name: 'Turn picture 2, photo-wide.jpg', exact: true }).click();
    await frame.getByLabel('File name').fill('holiday');
    await frame.getByRole('button', { name: 'Make PDF from 2 pictures' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('holiday.pdf');
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => [p.width, p.height])).toEqual([[595, 842], [595, 842]]);
  });

  test('takes a WebP picture, and says which files are not pictures', async ({ page }) => {
    const frame = await openTool(page, 'jpg-to-pdf');
    await chooseFiles(frame, ['tiny.webp', 'notes.txt']);
    await expect(frame.locator('.notice').filter({ hasText: 'notes.txt' })).toContainText('not a JPG, PNG or WebP picture');
    await expect(pageLabels(frame)).toHaveText(['1']);
    await frame.getByRole('button', { name: 'Make PDF', exact: true }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('tiny.pdf');
    const result = inspectPdf(file.path);
    expect(result.pageCount).toBe(1);
    expect(result.pages[0].pictures).toBe(1);
  });
});
