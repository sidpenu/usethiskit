// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, saved } from './helpers';

test.describe('Delete PDF Pages', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('removes tapped and typed pages, and keeps the rest in order', async ({ page }) => {
    const frame = await openTool(page, 'delete-pdf-pages');
    await chooseFiles(frame, ['long.pdf']);
    await expect(frame.locator('.pagecard')).toHaveCount(12);
    const remove = frame.locator('.pdffoot .btn-primary');
    await expect(remove).toBeDisabled();

    await frame.locator('.pagecard__main').nth(1).click();
    await expect(frame.locator('.pagecard__main').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(remove).toHaveText('Remove 1 page');
    // The box shows what is selected, so it can be added to.
    await expect(frame.getByLabel('Pages to remove')).toHaveValue('2');

    await frame.getByLabel('Pages to remove').fill('2, 5-7, 12');
    await frame.getByLabel('Pages to remove').press('Enter');
    await expect(frame.locator('.pagecard.is-marked')).toHaveCount(5);
    await expect(remove).toHaveText('Remove 5 pages');
    await expect(frame.locator('.pdffoot__hint')).toHaveText('7 pages will be kept.');

    await remove.click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('long-pages-removed.pdf');
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => p.text)).toEqual([1, 3, 4, 8, 9, 10, 11].map((n) => `LONG page ${n}`));
  });

  test('will not remove every page, and explains page numbers that do not exist', async ({ page }) => {
    const frame = await openTool(page, 'delete-pdf-pages');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Select all' }).click();
    await expect(frame.locator('.pdffoot .btn-primary')).toBeDisabled();
    await expect(frame.locator('.pdffoot__hint')).toHaveText('A PDF needs at least one page. Keep one.');
    await frame.getByRole('button', { name: 'Clear selection' }).click();
    await expect(frame.locator('.pagecard.is-marked')).toHaveCount(0);

    await frame.getByLabel('Pages to remove').fill('2, 9');
    await frame.getByRole('button', { name: 'Select', exact: true }).click();
    await expect(frame.locator('#range-help')).toHaveText('Use page numbers from 1 to 3, for example 1-3, 7.');
    await expect(frame.locator('.pagecard.is-marked')).toHaveCount(0);
  });

  test('keeps notes, links and bookmarks on the pages that stay', async ({ page }) => {
    const frame = await openTool(page, 'delete-pdf-pages');
    await chooseFiles(frame, ['rich.pdf']);
    await frame.locator('.pagecard__main').nth(2).click();
    await frame.locator('.pdffoot .btn-primary').click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const result = inspectPdf(file.path);
    expect(result.pageCount).toBe(2);
    expect(result.pages[0].notes).toEqual(['Highlight', 'Text']);
    expect(result.pages[0].links).toContain('https://example.com/');
    expect(result.pages[1].fields).toBe(1);
    expect(result.bookmarks).toContain('Chapter One');
  });
});
