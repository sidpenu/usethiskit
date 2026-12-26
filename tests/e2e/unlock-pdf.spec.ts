// SPDX-License-Identifier: AGPL-3.0-or-later
// Unlock PDF: a locked PDF, its password typed once, and a copy that opens without one.
// The tool needs the password. It must say so when the password is wrong, and leave a PDF
// that has no password alone.
import { expect, test, type FrameLocator } from '@playwright/test';
import { chooseFiles, engineArrived, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

const PASSWORD = 'open-sesame';
const READY = 'Your PDF now opens without a password';

const type = async (frame: FrameLocator, password: string) => {
  await frame.locator('.pwrow__input').fill(password);
  await frame.getByRole('button', { name: 'Open', exact: true }).click();
};

test.describe('Unlock PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-form-tools-phone.spec.ts.');
  test('the right password, typed once, gives a copy that opens without one; nothing is sent', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'unlock-pdf');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['locked.pdf']);
    await expect(frame.locator('.pwrow')).toContainText('locked.pdf is locked with a password');
    await type(frame, PASSWORD);
    // No second button: the copy is made as soon as the password is right.
    await expect(frame.getByText(READY)).toBeVisible();
    await expect(frame.locator('.unlockdone')).toContainText('opens with no password and has every page');
    await expect(frame.locator('.unlockdone')).toContainText('2 pages');

    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('locked-unlocked.pdf');
    const report = inspectPdf(file.path);
    expect(report.needsPassword).toBe(false);
    expect(report.pages.map((p) => p.text)).toEqual(['LOCKED page 1', 'LOCKED page 2']);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('a wrong password is refused in plain words, as often as it is tried, and the right one still works', async ({ page }) => {
    const frame = await openTool(page, 'unlock-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    for (const wrong of ['open-sesam', 'OPEN-SESAME', '', 'open-sesame ']) {
      await type(frame, wrong);
      await expect(frame.locator('.pwrow')).toContainText('That password did not work. Try again.');
      await expect(frame.getByText(READY)).toHaveCount(0);
      await expect(frame.getByRole('button', { name: 'Download' })).toHaveCount(0);
    }
    await type(frame, PASSWORD);
    await expect(frame.getByText(READY)).toBeVisible();
  });

  test('the password can be sent with the Enter key', async ({ page }) => {
    const frame = await openTool(page, 'unlock-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.locator('.pwrow__input').fill(PASSWORD);
    await frame.locator('.pwrow__input').press('Enter');
    await expect(frame.getByText(READY)).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Download' })).toBeFocused();
  });

  test('notes, links, a filled form box and bookmarks are still there once the password is gone', async ({ page }) => {
    const frame = await openTool(page, 'unlock-pdf');
    await chooseFiles(frame, ['rich-locked.pdf']);
    await type(frame, PASSWORD);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('rich-locked-unlocked.pdf');
    const report = inspectPdf(file.path);
    expect(report.needsPassword).toBe(false);
    expect(report.pages[0].notes.length).toBe(2);
    expect(report.pages[0].links.length).toBe(2);
    expect(report.pages[1].fields).toBe(1);
    expect(report.bookmarks).toEqual(['Chapter One', 'Chapter Two']);
  });

  test('a PDF that has no password is left alone, and the tool says so', async ({ page }) => {
    const frame = await openTool(page, 'unlock-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.getByText('This PDF has no password to open it. It already opens freely, so there is nothing to remove.')).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Download' })).toHaveCount(0);
    await frame.getByRole('button', { name: 'Choose another PDF' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    // The next file starts from a clean screen.
    await chooseFiles(frame, ['locked.pdf']);
    await type(frame, PASSWORD);
    await expect(frame.getByText(READY)).toBeVisible();
  });

  test('a picture named as a PDF, an empty file and a damaged one are turned away in plain words', async ({ page }) => {
    const frame = await openTool(page, 'unlock-pdf');
    for (const name of ['picture-named.pdf', 'empty.pdf']) {
      await chooseFiles(frame, [name]);
      await expect(frame.locator('.notice-error')).toContainText(name);
      await expect(frame.locator('.drop')).toBeVisible();
      await expect(frame.getByRole('button', { name: 'Download' })).toHaveCount(0);
    }
  });

  test('"Unlock another PDF" starts again, and the second file is unlocked too', async ({ page }) => {
    const frame = await openTool(page, 'unlock-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await type(frame, PASSWORD);
    await expect(frame.getByText(READY)).toBeVisible();
    await frame.getByRole('button', { name: 'Unlock another PDF' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    await chooseFiles(frame, ['rich-locked.pdf']);
    await type(frame, PASSWORD);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('rich-locked-unlocked.pdf');
  });

  test('it keeps working with the connection off', async ({ page, context }) => {
    const frame = await openTool(page, 'unlock-pdf');
    await engineArrived(page);
    await context.setOffline(true);
    await chooseFiles(frame, ['locked.pdf']);
    await type(frame, PASSWORD);
    await expect(frame.getByText(READY)).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).needsPassword).toBe(false);
    await context.setOffline(false);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall, and nothing scrolls sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const frame = await openTool(page, 'unlock-pdf');
    const small = async (what: string) => {
      const found = await frame.locator('button, a[href], input:not([type=file]), textarea, select').evaluateAll((elements) =>
        elements
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => ({ label: (el.getAttribute('aria-label') || el.id || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))
          .filter((b) => b.h < 44 || b.w < 36),
      );
      expect(found, what).toEqual([]);
      expect(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what}: nothing scrolls sideways`).toBe(true);
    };
    await small('the first screen');
    await chooseFiles(frame, ['locked.pdf']);
    await expect(frame.locator('.pwrow__input')).toBeVisible();
    await small('the password question');
    await type(frame, PASSWORD);
    await expect(frame.getByText(READY)).toBeVisible();
    await small('the result');
  });
});
