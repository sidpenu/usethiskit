// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, readZip, saved, unpack } from './helpers';

test.describe('Split PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('pulls the chosen pages out into one new PDF', async ({ page }) => {
    const frame = await openTool(page, 'split-pdf');
    await chooseFiles(frame, ['long.pdf']);
    await expect(frame.locator('.pagecard')).toHaveCount(12);
    const go = frame.locator('.pdffoot .btn-primary');
    await expect(go).toBeDisabled();
    await frame.getByLabel('Pages', { exact: true }).fill('2-3');
    await frame.getByLabel('Pages', { exact: true }).press('Enter');
    await frame.locator('.pagecard__main').nth(8).click();
    await expect(go).toHaveText('Extract 3 pages');
    await go.click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('long-pages.pdf');
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['LONG page 2', 'LONG page 3', 'LONG page 9']);
  });

  test('saves every page as its own file, in a ZIP or one at a time', async ({ page }, testInfo) => {
    const frame = await openTool(page, 'split-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'One PDF per page' }).click();
    await expect(frame.locator('.pdffoot__hint')).toHaveText('Using every page. Tap pages to use only some.');
    await frame.getByRole('button', { name: 'Split into 3 files' }).click();
    await expect(frame.getByText('Your 3 PDFs are ready')).toBeVisible();

    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all 3 as ZIP' }).click());
    expect(zip.name).toBe('alpha-split.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['alpha-page-1.pdf', 'alpha-page-2.pdf', 'alpha-page-3.pdf']);
    for (const [i, entry] of entries.entries()) {
      expect(inspectPdf(unpack(testInfo, entry)).pages.map((p) => p.text)).toEqual([`ALPHA page ${i + 1}`]);
    }

    const one = await saved(page, () => frame.getByRole('button', { name: 'Download alpha-page-2.pdf' }).click());
    expect(one.name).toBe('alpha-page-2.pdf');
    expect(inspectPdf(one.path).pages.map((p) => p.text)).toEqual(['ALPHA page 2']);
  });

  test('splits into parts of a chosen number of pages', async ({ page }, testInfo) => {
    const frame = await openTool(page, 'split-pdf');
    await chooseFiles(frame, ['long.pdf']);
    await frame.getByRole('button', { name: 'Split every…' }).click();
    await expect(frame.locator('.pdffoot .btn-primary')).toHaveText('Split into 6 files');
    // Typed on the keyboard, the way a person would: click the box, type the number.
    await frame.getByLabel('Pages in each file').click();
    await frame.getByLabel('Pages in each file').press('ControlOrMeta+a');
    await frame.getByLabel('Pages in each file').pressSequentially('5');
    await expect(frame.locator('.pdffoot .btn-primary')).toHaveText('Split into 3 files');
    await frame.locator('.pdffoot .btn-primary').click();
    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all 3 as ZIP' }).click());
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['long-part-1-pages-1-5.pdf', 'long-part-2-pages-6-10.pdf', 'long-part-3-pages-11-12.pdf']);
    expect(entries.map((e) => inspectPdf(unpack(testInfo, e)).pageCount)).toEqual([5, 5, 2]);
    expect(inspectPdf(unpack(testInfo, entries[2])).pages.map((p) => p.text)).toEqual(['LONG page 11', 'LONG page 12']);
  });
});
