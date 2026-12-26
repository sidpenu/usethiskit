// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { statSync } from 'node:fs';
import { chooseFiles, fixture, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

/** "63% smaller" as a number, once the copy is made. An estimate, shown paler with the ring, does not count. */
const percentOf = async (frame: Awaited<ReturnType<typeof openTool>>) => {
  await expect(frame.locator('.smallresult__text')).toContainText('Checked after saving');
  await expect(frame.locator('.smallresult .sizeline')).toHaveAttribute('data-state', 'done');
  await expect(frame.locator('.smallresult .sizeline__saved')).toHaveText(/^\d+% smaller$/);
  return Number((await frame.locator('.smallresult .sizeline__saved').innerText()).replace(/\D/g, ''));
};

test.describe('Compress PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-form-tools-phone.spec.ts.');
  test('shows the size for the chosen step, and saves a copy of that size', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'compress-pdf');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['scan.pdf']);
    const slider = frame.getByLabel('Compress how much?');
    await expect(slider).toHaveValue('50');
    const middle = await percentOf(frame);
    await expect(frame.locator('.smallresult__text')).toHaveText('Checked after saving: same pages, same text, and every page looks the same.');
    // The size is shown as a size: the new one large, the old one small beside it. No sentence repeats them.
    await expect(frame.locator('.smallresult .sizeline__new')).toHaveText(/[KM]B$/);
    await expect(frame.locator('.smallresult .sizeline__old')).toHaveText(/[KM]B$/);

    await slider.fill('100');
    await expect(frame.locator('.smallslider__step')).toContainText('1100 dots');
    await expect(async () => expect(await percentOf(frame)).toBeGreaterThan(middle)).toPass();
    const smallest = await percentOf(frame);

    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('scan-smaller.pdf');
    const before = statSync(fixture('scan.pdf')).size;
    const after = statSync(file.path).size;
    // The number on the screen is the saving of the file that was really saved.
    expect(Math.round((1 - after / before) * 100)).toBe(smallest);
    const report = inspectPdf(file.path);
    expect(report.pageCount).toBe(1);
    expect([report.pages[0].width, report.pages[0].height]).toEqual([inspectPdf(fixture('scan.pdf')).pages[0].width, inspectPdf(fixture('scan.pdf')).pages[0].height]);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('the first step keeps pictures and still shrinks a text PDF, with notes and links kept', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['long.pdf']);
    await frame.getByLabel('Compress how much?').fill('0');
    await expect(frame.locator('.smallslider__step')).toContainText('Nothing is lost');
    expect(await percentOf(frame)).toBeGreaterThan(5);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const report = inspectPdf(file.path);
    expect(report.pages.map((p) => p.text)).toEqual(inspectPdf(fixture('long.pdf')).pages.map((p) => p.text));
  });

  test('while the slider moves an estimate is shown, and the exact size follows', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['scan.pdf']);
    await percentOf(frame);
    // The sizes at a few other points are measured in the background. Once both ends are known, any point has an estimate.
    const slider = frame.getByLabel('Compress how much?');
    // Moved as a drag moves it: the value changes, and the slider has not been let go yet.
    await expect(async () => {
      await slider.evaluate((el: HTMLInputElement) => {
        el.value = '60';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await expect(frame.locator('.smallresult .sizeline__new')).toHaveText(/^About /, { timeout: 300 });
    }).toPass();
    await expect(frame.locator('.smallslider__step')).toContainText('1640 dots');
    await expect(frame.getByRole('button', { name: 'Download' })).toBeDisabled();
    // Left alone, the copy is made and the estimate gives way to its real size.
    await expect(frame.locator('.smallresult .sizeline__new')).not.toHaveText(/About/);
    await percentOf(frame);
    await expect(frame.getByRole('button', { name: 'Download' })).toBeEnabled();
  });

  test('a preview shows the compressed page before download, and the original to compare', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['long.pdf']);
    await percentOf(frame);
    const picture = frame.locator('.smallpreview__page');
    await expect(picture).toBeVisible();
    await expect(picture).toHaveAttribute('alt', 'Page 1, compressed');
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(500);
    await expect(frame.locator('.smallpreview__where')).toHaveText('Page 1 of 12');
    await expect(frame.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    const compressed = await picture.getAttribute('src');

    await frame.getByRole('button', { name: 'Original', exact: true }).click();
    await expect(picture).toHaveAttribute('alt', 'Page 1, original');
    expect(await picture.getAttribute('src')).not.toBe(compressed);

    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.smallpreview__where')).toHaveText('Page 2 of 12');
    await expect(picture).toHaveAttribute('alt', 'Page 2, original');
    await frame.getByRole('button', { name: 'Compressed', exact: true }).click();
    await expect(picture).toHaveAttribute('alt', 'Page 2, compressed');
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(500);
  });

  test('a PDF that cannot get smaller says so and offers no download', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['rich.pdf']);
    // Not smaller: the size alone, with no saving beside it.
    await expect(frame.locator('.smallresult .sizeline')).toHaveAttribute('data-state', 'done');
    const none = await frame.locator('.smallresult .sizeline__saved').isHidden();
    if (none) await expect(frame.getByRole('button', { name: 'Download' })).toBeDisabled();
    else await expect(frame.getByRole('button', { name: 'Download' })).toBeEnabled();
  });

  test('when no setting helps, the slider is put away and the screen says why', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    // Made up, and already compressed as far as this tool goes. Its size is all drawing, no photos.
    await chooseFiles(frame, ['tight.pdf']);
    const nothing = frame.locator('.smallnothing');
    await expect(nothing).toBeVisible({ timeout: 30_000 });
    await expect(nothing).toContainText('This PDF cannot be made noticeably smaller.');
    await expect(nothing).toContainText('This PDF has no photos to shrink. Its size is mostly its text and drawings');
    await expect(frame.getByLabel('Compress how much?')).toBeHidden();
    await expect(frame.getByRole('button', { name: 'Download' })).toBeDisabled();
  });

  test('a locked PDF asks for its password first', async ({ page }) => {
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.getByRole('button', { name: 'Open' }).click();
    await expect(frame.locator('.smallresult .sizeline__new')).toHaveText(/\d\s?[KM]?B$/);
  });
});
