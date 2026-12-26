// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

test.describe('Merge PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('joins files in the order chosen, and names the result', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'merge-pdf');
    await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(2);
    await expect(frame.locator('.filerow').first()).toContainText('alpha.pdf');
    await expect(frame.locator('.filerow').first()).toContainText('3 pages');

    // Put bravo first.
    await frame.getByRole('button', { name: 'Move bravo.pdf up' }).click();
    await expect(frame.locator('.filerow').first()).toContainText('bravo.pdf');

    await frame.getByLabel('File name').fill('both parts');
    const network = watchNetwork(page);
    await frame.getByRole('button', { name: 'Merge 2 files' }).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());

    expect(file.name).toBe('both parts.pdf');
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => p.text)).toEqual(['BRAVO page 1', 'BRAVO page 2', 'ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
    expect(network.requests, 'merging and saving must not use the network').toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('keeps working with the connection switched off', async ({ page, context }) => {
    const frame = await openTool(page, 'merge-pdf');
    // The engine file is fetched when the page opens. Wait for it, then go offline.
    await chooseFiles(frame, ['charlie.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(1);
    await context.setOffline(true);
    await chooseFiles(frame, ['alpha.pdf'], 0);
    await expect(frame.locator('.filerow')).toHaveCount(2);
    await frame.getByRole('button', { name: 'Merge 2 files' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const result = inspectPdf(file.path);
    expect(result.pageCount).toBe(4);
    expect(result.pages[0]).toMatchObject({ text: 'CHARLIE page 1', width: 842, height: 595 });
    await context.setOffline(false);
  });

  test('asks for the password of a locked file, and gives a result without one', async ({ page }) => {
    const frame = await openTool(page, 'merge-pdf');
    await chooseFiles(frame, ['alpha.pdf', 'locked.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(1);
    await expect(frame.locator('.pwrow')).toContainText('locked.pdf');
    await expect(frame.locator('.pwrow')).toContainText('locked with a password');

    await frame.getByLabel('Password for locked.pdf').fill('wrong');
    await frame.getByRole('button', { name: 'Unlock' }).click();
    await expect(frame.locator('.pwrow')).toContainText('That password did not work');

    await frame.getByLabel('Password for locked.pdf').fill('open-sesame');
    await frame.getByRole('button', { name: 'Unlock' }).click();
    await expect(frame.locator('.filerow')).toHaveCount(2);
    await expect(frame.locator('.pwrow')).toHaveCount(0);

    await frame.getByRole('button', { name: 'Merge 2 files' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const result = inspectPdf(file.path);
    expect(result.needsPassword).toBe(false);
    expect(result.pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3', 'LOCKED page 1', 'LOCKED page 2']);
  });

  test('explains files it cannot use, and flags a damaged one', async ({ page }) => {
    const frame = await openTool(page, 'merge-pdf');
    await chooseFiles(frame, ['alpha.pdf', 'picture-named.pdf', 'empty.pdf', 'cut-short.pdf']);
    await expect(frame.locator('.notice').filter({ hasText: 'picture-named.pdf' })).toContainText('not a PDF');
    await expect(frame.locator('.notice').filter({ hasText: 'empty.pdf' })).toContainText('empty');
    // A damaged file is either refused with a reason or repaired and flagged. It is never accepted silently.
    const row = frame.locator('.filerow').filter({ hasText: 'cut-short.pdf' });
    const warning = frame.locator('.notice').filter({ hasText: 'cut-short.pdf' });
    await expect(warning).toHaveCount(1);
    if (await row.count()) await expect(warning).toContainText('damaged');
    await expect(frame.locator('.filerow').filter({ hasText: 'alpha.pdf' })).toHaveCount(1);
  });

  test('sorts by name, removes a file, and can start again', async ({ page }) => {
    const frame = await openTool(page, 'merge-pdf');
    await chooseFiles(frame, ['charlie.pdf', 'bravo.pdf', 'alpha.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(3);
    await frame.getByRole('button', { name: 'Sort by name' }).click();
    await expect(frame.locator('.filerow__name')).toHaveText(['alpha.pdf', 'bravo.pdf', 'charlie.pdf']);
    await frame.getByRole('button', { name: 'Remove bravo.pdf' }).click();
    await expect(frame.locator('.filerow__name')).toHaveText(['alpha.pdf', 'charlie.pdf']);
    await frame.getByRole('button', { name: 'Merge 2 files' }).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    await expect(frame.locator('.result__meta')).toContainText('4 pages');
    await frame.getByRole('button', { name: 'Back to files' }).click();
    await expect(frame.locator('.filerow')).toHaveCount(2);
    await frame.getByRole('button', { name: 'Merge 2 files' }).click();
    await frame.getByRole('button', { name: 'Start again' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
  });
});

test('the file window opens from inside the sealed frame', async ({ page }) => {
  const frame = await openTool(page, 'merge-pdf');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), frame.getByRole('button', { name: 'Choose PDF files' }).click()]);
  expect(chooser.isMultiple()).toBe(true);
});
