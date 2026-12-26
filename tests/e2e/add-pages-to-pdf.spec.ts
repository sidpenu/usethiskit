// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, pageLabels, saved } from './helpers';

test.describe('Add Pages to PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('puts pages from another PDF, and a blank page, where they were asked for', async ({ page }) => {
    const frame = await openTool(page, 'add-pages-to-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    // Nothing has been added yet, so there is nothing to save.
    await expect(frame.getByRole('button', { name: 'Save PDF' })).toBeDisabled();
    await expect(frame.locator('.pdffoot__hint')).toHaveText('Press + where the new pages should go.');

    await frame.getByRole('button', { name: 'Add pages here, before page 2' }).click();
    await expect(frame.locator('.pagecard-insert')).toContainText('Add here');
    await chooseFiles(frame, ['bravo.pdf'], '.pagecard-insert');
    await expect(pageLabels(frame)).toHaveText(['A1', 'B1', 'B2', 'A2', 'A3']);

    await frame.getByRole('button', { name: 'Add at the end' }).click();
    await frame.getByRole('button', { name: 'Blank page' }).click();
    await expect(pageLabels(frame)).toHaveText(['A1', 'B1', 'B2', 'A2', 'A3', 'Blank']);

    await frame.getByRole('button', { name: 'Save PDF' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('alpha-with-added-pages.pdf');
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'BRAVO page 1', 'BRAVO page 2', 'ALPHA page 2', 'ALPHA page 3', '']);
  });

  test('a blank page takes the size of the page before it', async ({ page }) => {
    const frame = await openTool(page, 'add-pages-to-pdf');
    await chooseFiles(frame, ['charlie.pdf']);
    await expect(pageLabels(frame)).toHaveText(['1']);
    await frame.getByRole('button', { name: 'Add at the end' }).click();
    await frame.getByRole('button', { name: 'Blank page' }).click();
    await frame.getByRole('button', { name: 'Save PDF' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => [p.width, p.height])).toEqual([[842, 595], [842, 595]]);
  });

  test('an added page can be taken out again', async ({ page }) => {
    const frame = await openTool(page, 'add-pages-to-pdf');
    await chooseFiles(frame, ['bravo.pdf']);
    await frame.getByRole('button', { name: 'Add pages here, before page 1' }).click();
    await frame.getByRole('button', { name: 'Blank page' }).click();
    await expect(pageLabels(frame)).toHaveText(['Blank', '1', '2']);
    await expect(frame.getByRole('button', { name: 'Save PDF' })).toBeEnabled();
    await frame.getByRole('button', { name: 'Remove the blank page' }).click();
    await expect(pageLabels(frame)).toHaveText(['1', '2']);
    await expect(frame.getByRole('button', { name: 'Save PDF' })).toBeDisabled();
  });
});
