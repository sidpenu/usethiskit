// SPDX-License-Identifier: AGPL-3.0-or-later
// Compress PDF with several PDFs at once (tools/compress-pdf/batch.ts): one slider, a row per file, Download all.
import { expect, test } from '@playwright/test';
import { statSync } from 'node:fs';
import { chooseFiles, fixture, inspectPdf, openTool, readZip, saved, unpack, watchNetwork, watchProblems } from './helpers';

const row = (frame: Awaited<ReturnType<typeof openTool>>, name: string) => frame.locator('.manyrow').filter({ hasText: name });
/** Waits until every row has its copy: no ring is turning anywhere in the list or the total. */
const settled = async (frame: Awaited<ReturnType<typeof openTool>>) => {
  await expect(frame.locator('.manyform .sizeline[data-state="waiting"], .manyform .sizeline[data-state="updating"]')).toHaveCount(0, { timeout: 60_000 });
};

test.describe('Compress PDF with several PDFs', () => {
  test('two PDFs chosen together get a row each, a total, and one ZIP with both', async ({ page }, testInfo) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'compress-pdf');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['scan.pdf', 'long.pdf']);
    await expect(frame.locator('.manyrow')).toHaveCount(2);
    // The one-file screen is not shown: no preview, one slider for all.
    await expect(frame.locator('.smallpreview')).toBeHidden();
    await expect(frame.getByLabel('Compress how much?')).toHaveCount(1);
    await expect(frame.locator('.smallslider__step')).toContainText('Pictures up to 1800 dots across.');
    await settled(frame);
    for (const name of ['scan.pdf', 'long.pdf']) {
      await expect(row(frame, name).locator('.sizeline__saved')).toHaveText(/^\d+% smaller$/);
      await expect(row(frame, name).getByRole('button', { name: `Download ${name.replace('.pdf', '-smaller.pdf')}` })).toBeVisible();
    }
    await expect(row(frame, 'scan.pdf')).toContainText('1 page');
    // The total: both files, before and after.
    await expect(frame.locator('.manytotal .sizeline__extra')).toHaveText('2 files');
    await expect(frame.locator('.manytotal .sizeline__saved')).toHaveText(/^\d+% smaller$/);

    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all' }).click());
    expect(zip.name).toBe('smaller-pdfs.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name).sort()).toEqual(['long-smaller.pdf', 'scan-smaller.pdf']);
    for (const entry of entries) {
      const original = fixture(entry.name.replace('-smaller', ''));
      expect(entry.bytes.length, entry.name).toBeLessThan(statSync(original).size);
      expect(inspectPdf(unpack(testInfo, entry)).pageCount, entry.name).toBe(inspectPdf(original).pageCount);
    }
    // Each file can still be saved on its own.
    const one = await saved(page, () => row(frame, 'long.pdf').getByRole('button', { name: 'Download long-smaller.pdf' }).click());
    expect(one.name).toBe('long-smaller.pdf');
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('a second PDF added to an open one turns the screen into the list, and more can be added and removed', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['long.pdf']);
    // One PDF: the one-file screen, as before.
    await expect(frame.locator('.smallform:not(.manyform) .smallresult__text')).toContainText('Checked after saving', { timeout: 30_000 });
    await expect(frame.locator('.manyrow')).toHaveCount(0);
    await chooseFiles(frame, ['scan.pdf'], '.smallform:not(.manyform) .smallactions');
    await expect(frame.locator('.manyrow')).toHaveCount(2);
    await expect(frame.locator('.manyrow__file')).toHaveText(['long.pdf', 'scan.pdf']);
    await chooseFiles(frame, ['alpha.pdf'], '.manyform .smallactions');
    await expect(frame.locator('.manyrow')).toHaveCount(3);
    await settled(frame);
    await frame.getByRole('button', { name: 'Remove alpha.pdf from the list' }).click();
    await expect(frame.locator('.manyrow__file')).toHaveText(['long.pdf', 'scan.pdf']);
    // Moving the slider makes every copy again. A scan is all pictures, so at the far left it stays larger.
    const before = await row(frame, 'scan.pdf').locator('.sizeline__new').innerText();
    await frame.getByLabel('Compress how much?').fill('0');
    await settled(frame);
    await expect(row(frame, 'scan.pdf').locator('.sizeline__new')).not.toHaveText(before);
    // Start again empties the list and shows the file box.
    await frame.getByRole('button', { name: 'Start again' }).click();
    await expect(frame.locator('.manyrow')).toHaveCount(0);
    await expect(frame.getByRole('button', { name: 'Choose a PDF' })).toBeVisible();
  });

  test('a PDF that cannot get smaller says so in its row and is left out of the ZIP', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    // tight.pdf is made up and already as small as this tool can make it.
    await chooseFiles(frame, ['tight.pdf', 'scan.pdf']);
    await settled(frame);
    await expect(row(frame, 'tight.pdf')).toContainText('Already about as small as it can be. Keep your original.');
    await expect(row(frame, 'tight.pdf').getByRole('button', { name: /^Download/ })).toHaveCount(0);
    await expect(frame.locator('.manytotal__note')).toHaveText('A PDF that does not get smaller is left out of the ZIP. Keep your original of it.');
    await expect(frame.locator('.manytotal .sizeline__extra')).toHaveText('1 file');
    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all' }).click());
    expect(readZip(zip.path).map((e) => e.name)).toEqual(['scan-smaller.pdf']);
  });

  test('a locked PDF asks for its password in its row, and a broken one does not stop the others', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['locked.pdf', 'cut-short.pdf', 'empty.pdf', 'long.pdf']);
    await expect(frame.locator('.manyrow')).toHaveCount(4);
    await expect(row(frame, 'long.pdf').locator('.sizeline__saved')).toHaveText(/^\d+% smaller$/, { timeout: 60_000 });
    // An empty file and a damaged one each show their problem in their own row, and the others go on.
    await expect(row(frame, 'empty.pdf').locator('.manyrow__problem')).toHaveText('This file is empty.');
    await expect(row(frame, 'cut-short.pdf').locator('.manyrow__problem')).toContainText('too damaged to open');
    const locked = row(frame, 'locked.pdf');
    await expect(locked).toContainText('is locked with a password');
    await locked.getByLabel('Password for locked.pdf').fill('wrong');
    await locked.getByRole('button', { name: 'Open' }).click();
    await expect(locked).toContainText('That password did not work.');
    await locked.getByLabel('Password for locked.pdf').fill('open-sesame');
    await locked.getByRole('button', { name: 'Open' }).click();
    await expect(locked.locator('.sizeline__new')).toHaveText(/\d\s?[KM]?B$/, { timeout: 30_000 });
    await expect(locked).toContainText('2 pages');
  });

  test('on a phone 390 px wide each row fits, and every button in it takes a finger', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Buttons grow to finger size on touch screens only (docs/DESIGN.md).');
    await page.setViewportSize({ width: 390, height: 844 });
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['scan.pdf', 'long.pdf']);
    await settled(frame);
    for (const r of await frame.locator('.manyrow').all()) {
      const box = (await r.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      for (const b of await r.locator('button').all()) {
        const size = (await b.boundingBox())!;
        expect(Math.min(size.width, size.height), await b.innerText()).toBeGreaterThanOrEqual(44);
      }
    }
  });
});
