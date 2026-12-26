// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, pageLabels, saved, watchProblems } from './helpers';

test.describe('Organize PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('moves, turns and removes pages, then saves them that way', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'organize-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    // Every page gets a small picture of itself, once it has been on screen.
    await frame.locator('.pagecard').last().scrollIntoViewIfNeeded();
    await expect(frame.locator('.pagecard__img:not([hidden])')).toHaveCount(3);

    await frame.getByRole('button', { name: 'Move page 3', exact: true }).press('Enter');
    await expect(frame.getByText('Moving this page')).toBeVisible();
    await frame.getByRole('button', { name: 'Move it here, before page 1' }).click();
    await expect(pageLabels(frame)).toHaveText(['3', '1', '2']);

    await frame.getByRole('button', { name: 'Turn page 1', exact: true }).click();
    await frame.getByRole('button', { name: 'Remove page 2', exact: true }).click();
    await expect(pageLabels(frame)).toHaveText(['3', '1']);

    await frame.getByRole('button', { name: 'Save PDF' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('alpha-organized.pdf');
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => [p.text, p.turn])).toEqual([['ALPHA page 3', 0], ['ALPHA page 1', 90]]);
    expect(problems.list).toEqual([]);
  });

  test('mixes pages from two files and adds a blank page', async ({ page }) => {
    const frame = await openTool(page, 'organize-pdf');
    await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
    await expect(pageLabels(frame)).toHaveText(['A1', 'A2', 'A3', 'B1', 'B2']);
    await expect(frame.locator('.pdflegend li')).toHaveText([/alpha\.pdf/, /bravo\.pdf/]);

    await frame.getByRole('button', { name: 'Move page 1 of file B', exact: true }).press('Enter');
    await frame.getByRole('button', { name: 'Move it here, before page 1 of file A' }).click();
    await frame.getByRole('button', { name: 'Add blank page' }).click();
    await expect(pageLabels(frame)).toHaveText(['B1', 'A1', 'A2', 'A3', 'B2', 'Blank']);

    await frame.getByRole('button', { name: 'Save PDF' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => p.text)).toEqual(['BRAVO page 1', 'ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3', 'BRAVO page 2', '']);
    expect(result.pages[5]).toMatchObject({ width: 595, height: 842 });
  });

  test('a move can be cancelled, and removing every page starts over', async ({ page }) => {
    const frame = await openTool(page, 'organize-pdf');
    await chooseFiles(frame, ['bravo.pdf']);
    await frame.getByRole('button', { name: 'Move page 1', exact: true }).press('Enter');
    await frame.locator('.pdfmoving').getByRole('button', { name: 'Cancel' }).click();
    await expect(frame.getByText('Moving this page')).toHaveCount(0);
    await expect(pageLabels(frame)).toHaveText(['1', '2']);
    await frame.getByRole('button', { name: 'Remove page 1', exact: true }).click();
    await frame.getByRole('button', { name: 'Remove page 2', exact: true }).click();
    await expect(frame.locator('.drop')).toBeVisible();
  });
});
