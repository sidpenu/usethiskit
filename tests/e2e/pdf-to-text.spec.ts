// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF to Text: the words of a PDF in a box, to copy or to save as a text file, all pages or one at a time.
// A PDF made of scanned pages has no words in it, and the tool must say so calmly and offer nothing to copy.
import { expect, test, type FrameLocator } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseFiles, engineArrived, openTool, saved, watchNetwork, watchProblems } from './helpers';

const box = (frame: FrameLocator) => frame.getByLabel('The words of the PDF');
const copy = (frame: FrameLocator) => frame.getByRole('button', { name: /^Copy( this page)?$/ });
const download = (frame: FrameLocator) => frame.getByRole('button', { name: 'Download as a text file' });
const ALL = '--- Page 1 ---\nALPHA page 1\n\n--- Page 2 ---\nALPHA page 2\n\n--- Page 3 ---\nALPHA page 3';
/** What a saved text file says, with the line ends of the file turned back into plain ones. */
const fileText = (path: string) => {
  const raw = readFileSync(path, 'utf8');
  return { raw, text: raw.replace(/\r\n/g, '\n') };
};

test.describe('PDF to Text', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-form-tools-phone.spec.ts.');
  test('the words of every page are in the box at once, and the copied and downloaded text is what the box shows; nothing is sent', async ({ page, browserName, context }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'pdf-to-text');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(box(frame)).toHaveValue(ALL);
    await expect(frame.locator('.wordssummary')).toHaveText('9 words on 3 pages.');
    await expect(frame.getByRole('button', { name: 'All pages' })).toHaveAttribute('aria-pressed', 'true');
    await expect(box(frame)).toHaveAttribute('readonly', '');

    const file = await saved(page, () => download(frame).click());
    expect(file.name).toBe('alpha.txt');
    const { raw, text } = fileText(file.path);
    expect(text).toBe(ALL);
    // Line ends every program understands, and no stray mark at the start of the file.
    expect(raw).toContain('--- Page 1 ---\r\nALPHA page 1\r\n\r\n--- Page 2 ---');
    expect(raw.charCodeAt(0)).toBe('-'.charCodeAt(0));

    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await copy(frame).click();
    await expect(frame.getByRole('button', { name: /^(Copied|Select and copy)$/ })).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Copy', exact: true })).toBeVisible({ timeout: 5000 });
    // Only Chromium lets a test read the clipboard back.
    if (browserName === 'chromium') expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe(ALL);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('without page marks the text is one unbroken text', async ({ page }) => {
    const frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByLabel('Show where each page starts').uncheck();
    await expect(box(frame)).toHaveValue('ALPHA page 1\n\nALPHA page 2\n\nALPHA page 3');
    const file = await saved(page, () => download(frame).click());
    expect(fileText(file.path).text).toBe('ALPHA page 1\n\nALPHA page 2\n\nALPHA page 3');
    await frame.getByLabel('Show where each page starts').check();
    await expect(box(frame)).toHaveValue(ALL);
  });

  test('one page at a time: the box, Copy and the file hold that page only, and the file is named for it', async ({ page }) => {
    const frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['long.pdf']);
    await expect(frame.locator('.wordssummary')).toHaveText('36 words on 12 pages.');
    await frame.getByRole('button', { name: 'One page at a time' }).click();
    await expect(box(frame)).toHaveValue('LONG page 1');
    await expect(frame.locator('.wordspager__where')).toHaveText('Page 1 of 12');
    await expect(frame.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    // The choice of page marks belongs to "All pages" and steps aside.
    await expect(frame.getByLabel('Show where each page starts')).toBeHidden();
    await expect(frame.getByRole('button', { name: 'Copy this page' })).toBeVisible();
    for (let i = 0; i < 4; i++) await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.wordspager__where')).toHaveText('Page 5 of 12');
    await expect(box(frame)).toHaveValue('LONG page 5');
    const file = await saved(page, () => download(frame).click());
    expect(file.name).toBe('long-page-5.txt');
    expect(fileText(file.path).text).toBe('LONG page 5');
    await frame.getByRole('button', { name: 'All pages' }).click();
    await expect(box(frame)).toHaveValue(/^--- Page 1 ---\nLONG page 1\n\n--- Page 2 ---[\s\S]*--- Page 12 ---\nLONG page 12$/);
  });

  test('a PDF of one page shows its words with nothing to choose', async ({ page }) => {
    const frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['charlie.pdf']);
    await expect(box(frame)).toHaveValue('CHARLIE page 1');
    await expect(frame.locator('.wordssummary')).toHaveText('3 words on 1 page.');
    await expect(frame.getByRole('button', { name: 'One page at a time' })).toBeHidden();
    await expect(frame.getByLabel('Show where each page starts')).toBeHidden();
    await expect(frame.getByRole('button', { name: 'Next page' })).toBeHidden();
    const file = await saved(page, () => download(frame).click());
    expect(file.name).toBe('charlie.txt');
  });

  test('a scanned PDF is told for what it is, calmly: pictures with no words, and nothing to copy', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['scan-two.pdf']);
    await expect(frame.locator('.notice-info')).toHaveText('This PDF is made of pictures of pages, as a scanner or a phone camera makes them. A picture holds no words, so there are none to take out.');
    await expect(frame.getByText('It does not read writing off a picture.')).toBeVisible();
    // It is information, not an error: nothing went wrong.
    await expect(frame.locator('.notice-error')).toHaveCount(0);
    await expect(frame.locator('.wordssummary')).toHaveText('2 pages');
    await expect(box(frame)).toBeHidden();
    await expect(copy(frame)).toBeHidden();
    await expect(download(frame)).toBeHidden();
    await expect(frame.getByRole('button', { name: 'Choose another PDF' })).toBeVisible();
    expect(problems.list).toEqual([]);
    // A single scanned page is told the same way.
    await frame.getByRole('button', { name: 'Choose another PDF' }).click();
    await chooseFiles(frame, ['scan.pdf']);
    await expect(frame.locator('.notice-info')).toContainText('This page is a picture');
  });

  test('typed pages and a scanned page together: the words of the typed ones, and a note of which page is a picture', async ({ page }) => {
    const frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['mixed.pdf']);
    await expect(frame.locator('.notice-info')).toHaveText('Page 2 is a picture and holds no words. The words of the other pages are below.');
    await expect(frame.locator('.wordssummary')).toHaveText('6 words on 3 pages.');
    await expect(box(frame)).toHaveValue('--- Page 1 ---\nTYPED page 1\n\n--- Page 2 ---\n\n--- Page 3 ---\nTYPED page 2');
    await frame.getByLabel('Show where each page starts').uncheck();
    await expect(box(frame)).toHaveValue('TYPED page 1\n\nTYPED page 2');
    // Looked at alone, the picture page says what it is, and there is nothing of it to copy or save.
    await frame.getByRole('button', { name: 'One page at a time' }).click();
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(box(frame)).toHaveValue('');
    await expect(box(frame)).toHaveAttribute('placeholder', 'This page is a picture. It holds no words.');
    await expect(frame.getByRole('button', { name: 'Copy this page' })).toBeDisabled();
    await expect(download(frame)).toBeDisabled();
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(box(frame)).toHaveValue('TYPED page 2');
    await expect(frame.getByRole('button', { name: 'Copy this page' })).toBeEnabled();
  });

  test('a locked PDF gives its words once its password is typed, and a file that is no PDF is turned away by name', async ({ page }) => {
    const frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['picture-named.pdf']);
    await expect(frame.locator('.notice-error')).toContainText('picture-named.pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await expect(box(frame)).toBeHidden();
    await frame.locator('.pwrow__input').fill('wrong');
    await frame.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(frame.locator('.pwrow')).toContainText('That password did not work');
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(box(frame)).toHaveValue('--- Page 1 ---\nLOCKED page 1\n\n--- Page 2 ---\nLOCKED page 2');
  });

  test('everything works with the keyboard alone', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no Tab key.');
    const frame = await openTool(page, 'pdf-to-text');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(box(frame)).toHaveValue(ALL);
    await frame.getByRole('button', { name: 'One page at a time' }).focus();
    await page.keyboard.press('Enter');
    await expect(box(frame)).toHaveValue('ALPHA page 1');
    await frame.getByRole('button', { name: 'Next page' }).focus();
    await page.keyboard.press('Enter');
    await expect(box(frame)).toHaveValue('ALPHA page 2');
    await copy(frame).focus();
    await page.keyboard.press('Enter');
    await expect(frame.getByRole('button', { name: /^(Copied|Select and copy)$/ })).toBeVisible();
  });

  test('it keeps working with the connection off', async ({ page, context }) => {
    const frame = await openTool(page, 'pdf-to-text');
    await engineArrived(page);
    await context.setOffline(true);
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(box(frame)).toHaveValue(ALL);
    const file = await saved(page, () => download(frame).click());
    expect(fileText(file.path).text).toBe(ALL);
    await context.setOffline(false);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall, and nothing scrolls sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const frame = await openTool(page, 'pdf-to-text');
    const small = async (what: string) => {
      const found = await frame.locator('button, a[href], input:not([type=file]):not([type=checkbox]), select').evaluateAll((elements) =>
        elements
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => ({ label: (el.getAttribute('aria-label') || el.id || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))
          .filter((b) => b.h < 44 || b.w < 36),
      );
      expect(found, what).toEqual([]);
      // The tick box is small; the line it sits in is what is tapped.
      const ticks = await frame.locator('label.check').evaluateAll((labels) => labels.filter((el) => (el as HTMLElement).offsetParent !== null).map((el) => Math.round(el.getBoundingClientRect().height)));
      for (const height of ticks) expect(height, `${what}: the tick box line`).toBeGreaterThanOrEqual(44);
      expect(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what}: nothing scrolls sideways`).toBe(true);
    };
    await small('the first screen');
    await chooseFiles(frame, ['mixed.pdf']);
    await expect(box(frame)).toHaveValue(/TYPED page 1/);
    await small('all pages, with a note');
    await frame.getByRole('button', { name: 'One page at a time' }).click();
    await small('one page at a time');
    await frame.getByRole('button', { name: 'Choose another PDF' }).click();
    await chooseFiles(frame, ['scan-two.pdf']);
    await expect(frame.locator('.notice-info')).toBeVisible();
    await small('a scanned PDF');
  });
});
