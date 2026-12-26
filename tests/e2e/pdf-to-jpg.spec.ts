// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectImage, openTool, readZip, saved, unpack } from './helpers';

test.describe('PDF to JPG', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('saves every page as a JPG, packed in one ZIP', async ({ page }, testInfo) => {
    const frame = await openTool(page, 'pdf-to-jpg');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.pagecard.is-marked')).toHaveCount(3);
    await frame.getByRole('button', { name: 'Convert 3 pages to JPG' }).click();
    await expect(frame.getByText('Your 3 pictures are ready')).toBeVisible();
    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all 3 as ZIP' }).click());
    expect(zip.name).toBe('alpha-pictures.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['alpha-page-1.jpg', 'alpha-page-2.jpg', 'alpha-page-3.jpg']);
    const picture = inspectImage(unpack(testInfo, entries[0]));
    expect(picture.jpeg).toBe(true);
    // An A4 page at the "Good" size, 150 dots per inch.
    expect(Math.abs(picture.width - 1240)).toBeLessThanOrEqual(1);
    expect(Math.abs(picture.height - 1754)).toBeLessThanOrEqual(1);
  });

  test('saves one chosen page as a small PNG', async ({ page }) => {
    const frame = await openTool(page, 'pdf-to-jpg');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Clear selection' }).click();
    await expect(frame.locator('.pdffoot .btn-primary')).toBeDisabled();
    await frame.locator('.pagecard__main').nth(1).click();
    await frame.getByRole('button', { name: 'PNG' }).click();
    await frame.getByRole('button', { name: 'Small' }).click();
    await frame.getByRole('button', { name: 'Convert 1 page to PNG' }).click();
    await expect(frame.getByText('Your picture is ready')).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('alpha-page-2.png');
    const picture = inspectImage(file.path);
    expect(picture.png).toBe(true);
    expect(Math.abs(picture.width - 794)).toBeLessThanOrEqual(1);
  });
});
