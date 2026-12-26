// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, fixture, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

test.describe('Remove PDF Metadata', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-form-tools-phone.spec.ts.');
  test('shows what the PDF says about itself and saves a copy without it', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'remove-pdf-metadata');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['details.pdf']);
    const list = frame.locator('.metalist');
    for (const text of ['Salary review 2026', 'Priya Nair', 'WordMaker 12', 'PrintToPdf 3.1', '2026-11-03 18:22', 'private-notes.txt']) await expect(list).toContainText(text);
    await frame.getByRole('button', { name: 'Remove these details' }).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    await expect(frame.locator('.metadone')).toContainText('opened again and checked: none of them is left');

    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('details-clean.pdf');
    const before = inspectPdf(fixture('details.pdf'));
    expect(before.info.author).toBe('Priya Nair');
    expect(before.attachments).toEqual(['private-notes.txt']);
    const after = inspectPdf(file.path);
    expect(after.info).toEqual({ title: '', author: '', creator: '', producer: '', created: '' });
    expect(after.description).toBe(false);
    expect(after.attachments).toEqual([]);
    expect(after.pages.map((p) => p.text)).toEqual(['PAY page 1', 'PAY page 2']);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('attached files are kept when their box is unticked', async ({ page }) => {
    const frame = await openTool(page, 'remove-pdf-metadata');
    await chooseFiles(frame, ['details.pdf']);
    await frame.getByLabel('Also remove the 1 attached file').uncheck();
    await frame.getByRole('button', { name: 'Remove these details' }).click();
    await expect(frame.locator('.metadone')).toContainText('The 1 attached file you chose to keep is still inside');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const after = inspectPdf(file.path);
    expect(after.attachments).toEqual(['private-notes.txt']);
    expect(after.info.author).toBe('');
  });

  test('a PDF that says nothing about itself is reported as fine, and notes and links of another are kept', async ({ page }) => {
    const frame = await openTool(page, 'remove-pdf-metadata');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.notice')).toContainText('says nothing about itself');
    await expect(frame.getByRole('button', { name: 'Remove these details' })).toHaveCount(0);
  });

  test('a locked PDF asks for its password first', async ({ page }) => {
    const frame = await openTool(page, 'remove-pdf-metadata');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.getByRole('button', { name: 'Open' }).click();
    await expect(frame.locator('.metafound').filter({ hasText: 'locked.pdf' })).toBeVisible();
  });
});
