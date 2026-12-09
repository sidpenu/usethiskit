// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, drawBox, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

/** Each page of the test PDF says "ALPHA page <n>" near its top left corner. These boxes are fractions of the page. */
const WORD = [0.06, 0.055, 0.22, 0.115] as const;
const LINE = [0.05, 0.05, 0.6, 0.12] as const;

test.describe('Redact PDF', () => {
  test('covered words are gone from the saved file, on the pages that were marked', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'redact-pdf');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.redactpager__where')).toHaveText('Page 1 of 3');
    await expect(frame.getByRole('button', { name: 'Redact this part' })).toBeDisabled();
    await drawBox(frame, ...WORD);
    await expect(frame.locator('.redactstatus')).toHaveText('1 part covered on 1 page.');
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.redactpager__where')).toHaveText('Page 2 of 3');
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    await drawBox(frame, ...LINE);
    await expect(frame.locator('.redactstatus')).toHaveText('2 parts covered on 2 pages.');
    // Going back shows the first page's box again.
    await frame.getByRole('button', { name: 'Previous page' }).click();
    await expect(frame.locator('.boxlayer__box')).toHaveCount(1);

    await frame.getByRole('button', { name: 'Redact 2 parts' }).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    await expect(frame.locator('.redactdone')).toContainText('2 parts on 2 pages were removed from the file itself, with 15 letters and digits under them');
    await expect(frame.locator('.redactdone')).toContainText('opened again and checked');

    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('alpha-redacted.pdf');
    const report = inspectPdf(file.path);
    expect(report.pages.map((p) => p.text)).toEqual(['page 1', '', 'ALPHA page 3']);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('a locked PDF asks for its password, and the redacted copy has none', async ({ page }) => {
    const frame = await openTool(page, 'redact-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await expect(frame.locator('.pwrow')).toContainText('is locked with a password');
    await frame.locator('.pwrow__input').fill('wrong');
    await frame.getByRole('button', { name: 'Open' }).click();
    await expect(frame.locator('.pwrow')).toContainText('That password did not work');
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.locator('.pwrow__input').press('Enter');
    await expect(frame.locator('.redactpager__where')).toHaveText(/^Page 1 of \d+$/);
    await drawBox(frame, ...LINE);
    await frame.getByRole('button', { name: 'Redact this part' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const report = inspectPdf(file.path);
    expect(report.needsPassword).toBe(false);
    expect(report.pages[0].text).toBe('');
  });

  test('a form box under a cover is removed, and the rest of the form is kept', async ({ page }) => {
    const frame = await openTool(page, 'redact-pdf');
    await chooseFiles(frame, ['rich.pdf']);
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.redactpager__where')).toHaveText('Page 2 of 3');
    // The filled-in box sits about a quarter of the way down the page.
    await drawBox(frame, 0.05, 0.24, 0.55, 0.3);
    await frame.getByRole('button', { name: 'Redact this part' }).click();
    await expect(frame.locator('.redactdone')).toContainText('Also removed, because a box touched them: 1 form box');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const report = inspectPdf(file.path);
    expect(report.pages[1].fields).toBe(0);
    expect(report.pages[1].text).toBe('RICH page 2');
    // The notes and links of page 1, which no box touched, are still there.
    expect(report.pages[0].notes.length).toBe(2);
    expect(report.pages[0].links.length).toBe(2);
  });

  test('the boxes can be changed after a first result', async ({ page }) => {
    const frame = await openTool(page, 'redact-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.redactpager__where')).toHaveText('Page 1 of 3');
    await drawBox(frame, ...WORD);
    await frame.getByRole('button', { name: 'Redact this part' }).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    await frame.getByRole('button', { name: 'Change the boxes' }).click();
    await expect(frame.locator('.boxlayer__box')).toHaveCount(1);
    await frame.getByRole('button', { name: 'Remove all on this page' }).click();
    await expect(frame.locator('.redactstatus')).toContainText('Nothing is covered yet');
    await drawBox(frame, ...LINE);
    await frame.getByRole('button', { name: 'Redact this part' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['', 'ALPHA page 2', 'ALPHA page 3']);
  });

  test('an oval takes the words inside it', async ({ page }) => {
    const frame = await openTool(page, 'redact-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.redactpager__where')).toHaveText('Page 1 of 3');
    await frame.getByRole('button', { name: 'Oval' }).click();
    await drawBox(frame, 0.02, 0.02, 0.5, 0.15);
    await expect(frame.locator('.boxlayer__box.is-oval')).toHaveCount(1);
    await frame.getByRole('button', { name: 'Redact this part' }).click();
    await expect(frame.locator('.redactdone')).toContainText('1 part on 1 page was removed');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['', 'ALPHA page 2', 'ALPHA page 3']);
  });

  test('a file that is not a PDF is explained', async ({ page }) => {
    const frame = await openTool(page, 'redact-pdf');
    await chooseFiles(frame, ['photo-wide.jpg']);
    await expect(frame.locator('.notice')).toContainText('"photo-wide.jpg" is not a PDF');
    await expect(frame.locator('.drop')).toBeVisible();
  });
});
