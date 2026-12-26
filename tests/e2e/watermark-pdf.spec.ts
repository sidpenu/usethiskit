// SPDX-License-Identifier: AGPL-3.0-or-later
// Watermark PDF: words typed once go across every page of the saved PDF, where the settings put them.
// The test PDFs are black on white, so a red watermark is found on a saved page by its colour: each
// saved page is drawn by a separate program and searched for coloured dots.
import { expect, test, type FrameLocator } from '@playwright/test';
import { chooseFiles, colourOnPage, engineArrived, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

const words = (frame: FrameLocator) => frame.getByLabel('Words for the watermark');
const pick = (frame: FrameLocator, group: 'Place' | 'Slant' | 'Size' | 'Strength' | 'Colour', name: string) => frame.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true });
const go = (frame: FrameLocator) => frame.getByRole('button', { name: 'Add the watermark' });
const READY = 'Your watermarked PDF is ready';
/** Waits until the page on screen is the one with these words on it. */
const shown = async (frame: FrameLocator, text: string, page = 1) => {
  await expect(frame.locator('.editpage')).toHaveAttribute('alt', new RegExp(`^Page ${page} of .* with the watermark "${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"$`));
  await expect(frame.locator('.markstage')).not.toHaveClass(/is-waiting/);
};
/** How many dots of the page on screen are red. */
const redOnScreen = (frame: FrameLocator) =>
  frame.locator('.editpage').evaluate(async (el) => {
    const image = el as HTMLImageElement;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const pen = canvas.getContext('2d')!;
    pen.drawImage(image, 0, 0);
    const data = pen.getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] - Math.max(data[i + 1], data[i + 2]) > 40) red++;
    return red;
  });

async function redMark(frame: FrameLocator, text = 'CONFIDENTIAL', file = 'alpha.pdf'): Promise<void> {
  await chooseFiles(frame, [file]);
  await words(frame).fill(text);
  await pick(frame, 'Colour', 'Red').click();
  await pick(frame, 'Strength', 'Strong').click();
}
async function save(page: import('@playwright/test').Page, frame: FrameLocator) {
  await go(frame).click();
  await expect(frame.getByText(READY)).toBeVisible();
  return saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
}

test.describe('Watermark PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-page-tools-phone.spec.ts.');
  test('words typed once are on every page of the saved PDF, slanted across the middle, as real text; nothing is sent', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'watermark-pdf');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['alpha.pdf']);
    // Without words there is nothing to add.
    await expect(go(frame)).toBeDisabled();
    await expect(frame.locator('.editstatus')).toHaveText('Type the words, and they appear on the page below.');
    await expect(frame.locator('.editpage')).toHaveAttribute('alt', 'Page 1 of alpha.pdf');
    expect(await redOnScreen(frame)).toBe(0);

    await words(frame).fill('CONFIDENTIAL');
    await pick(frame, 'Colour', 'Red').click();
    await pick(frame, 'Strength', 'Strong').click();
    await shown(frame, 'CONFIDENTIAL');
    // The page on screen shows the words before anything is saved.
    expect(await redOnScreen(frame)).toBeGreaterThan(500);
    await expect(frame.locator('.editstatus')).toHaveText('All 3 pages get the same watermark.');
    await expect(pick(frame, 'Place', 'Middle')).toHaveAttribute('aria-pressed', 'true');
    await expect(pick(frame, 'Slant', 'Slanted up')).toHaveAttribute('aria-pressed', 'true');

    const file = await save(page, frame);
    await expect(frame.locator('.editdone')).toContainText('The words are on all 3 pages.');
    await expect(frame.locator('.editdone')).toContainText('The words are part of each page, as text.');
    expect(file.name).toBe('alpha-watermarked.pdf');
    const report = inspectPdf(file.path);
    expect(report.pageCount).toBe(3);
    for (const [i, p] of report.pages.entries()) {
      // What the page said, and the watermark's words, both as text. No note was left on the page. The page
      // uses one drawing, the words themselves (the checker counts every drawing a page uses, not only photos).
      expect(p.text.replace(/\s+/g, ''), `page ${i + 1}`).toContain(`ALPHApage${i + 1}`);
      expect(p.text, `page ${i + 1}`).toContain('CONFIDENTIAL');
      expect(p.notes).toEqual([]);
      expect(p.pictures).toBe(1);
      const mark = colourOnPage(file.path, i);
      expect(mark.count, `page ${i + 1} has the red words`).toBeGreaterThan(1000);
      expect(Math.abs(mark.x + mark.w / 2 - 0.5), `page ${i + 1} across`).toBeLessThan(0.03);
      expect(Math.abs(mark.y + mark.h / 2 - 0.5), `page ${i + 1} down`).toBeLessThan(0.03);
      // Slanted at 45 degrees: about as much room down as across, in points.
      const shape = (mark.h * mark.pageHeight) / (mark.w * mark.pageWidth);
      expect(shape, `page ${i + 1} slanted`).toBeGreaterThan(0.8);
      expect(shape).toBeLessThan(1.25);
    }
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('the place and the slant are the ones chosen: flat at the top, flat at the bottom, and all over the page', async ({ page }) => {
    const frame = await openTool(page, 'watermark-pdf');
    await redMark(frame, 'DRAFT');
    await pick(frame, 'Slant', 'Flat').click();
    await pick(frame, 'Place', 'Top').click();
    await pick(frame, 'Size', 'Medium').click();
    await shown(frame, 'DRAFT');
    const top = colourOnPage((await save(page, frame)).path, 0);
    expect(top.y + top.h / 2).toBeLessThan(0.15);
    expect(top.w * top.pageWidth).toBeGreaterThan(top.h * top.pageHeight * 2.5);

    await frame.getByRole('button', { name: 'Change the watermark' }).click();
    await pick(frame, 'Place', 'Bottom').click();
    const bottom = colourOnPage((await save(page, frame)).path, 2);
    expect(bottom.y + bottom.h / 2).toBeGreaterThan(0.85);
    expect(bottom.y + bottom.h).toBeLessThan(1);

    await frame.getByRole('button', { name: 'Change the watermark' }).click();
    await pick(frame, 'Place', 'All over').click();
    await pick(frame, 'Size', 'Small').click();
    const all = colourOnPage((await save(page, frame)).path, 1);
    expect(all.w).toBeGreaterThan(0.7);
    expect(all.h).toBeGreaterThan(0.7);
    expect(all.count).toBeGreaterThan(top.count);
  });

  test('a suggested word fills the box, the page on screen follows the pager, and clearing the words clears the page', async ({ page }) => {
    const frame = await openTool(page, 'watermark-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Use the word "Draft"' }).click();
    await expect(words(frame)).toHaveValue('Draft');
    await pick(frame, 'Colour', 'Red').click();
    await pick(frame, 'Strength', 'Strong').click();
    await shown(frame, 'Draft');
    await expect(frame.locator('.editpager__where')).toHaveText('Page 1 of 3');
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.editpager__where')).toHaveText('Page 2 of 3');
    await shown(frame, 'Draft', 2);
    expect(await redOnScreen(frame)).toBeGreaterThan(200);
    await words(frame).fill('');
    await expect(frame.locator('.editpage')).toHaveAttribute('alt', 'Page 2 of alpha.pdf');
    await expect(go(frame)).toBeDisabled();
    expect(await redOnScreen(frame)).toBe(0);
  });

  test('a long line of words is made to fit, on a page that lies on its side too', async ({ page }) => {
    const frame = await openTool(page, 'watermark-pdf');
    const line = 'Copy for Northside Lettings, 25 December 2026, not to be passed on';
    // charlie.pdf lies on its side: 842 by 595.
    await redMark(frame, line, 'charlie.pdf');
    await pick(frame, 'Size', 'Large').click();
    await expect(frame.locator('.editstatus')).toHaveText('This is how the page will look.');
    const file = await save(page, frame);
    await expect(frame.locator('.editdone')).toContainText('The words are on the page.');
    const mark = colourOnPage(file.path, 0);
    expect(mark.pageWidth).toBe(842);
    expect(mark.x).toBeGreaterThan(0.01);
    expect(mark.x + mark.w).toBeLessThan(0.99);
    expect(mark.y).toBeGreaterThan(0.01);
    expect(mark.y + mark.h).toBeLessThan(0.99);
    expect(inspectPdf(file.path).pages[0].text.replace(/\s+/g, '')).toContain(line.replace(/\s+/g, ''));
  });

  test('notes, links, a filled form box and bookmarks are still there under the watermark', async ({ page }) => {
    const frame = await openTool(page, 'watermark-pdf');
    await chooseFiles(frame, ['rich.pdf']);
    await words(frame).fill('Copy');
    await pick(frame, 'Place', 'All over').click();
    const file = await save(page, frame);
    const report = inspectPdf(file.path);
    expect(report.pages[0].notes.length).toBe(2);
    expect(report.pages[0].links.length).toBe(2);
    expect(report.pages[1].fields).toBe(1);
    expect(report.bookmarks).toEqual(['Chapter One', 'Chapter Two']);
    for (const p of report.pages) expect(p.text).toContain('Copy');
  });

  test('words in another writing system go on as a picture of them, and the result says so', async ({ page }) => {
    const frame = await openTool(page, 'watermark-pdf');
    await redMark(frame, '機密 コピー');
    await pick(frame, 'Slant', 'Flat').click();
    await shown(frame, '機密 コピー');
    expect(await redOnScreen(frame)).toBeGreaterThan(300);
    const file = await save(page, frame);
    await expect(frame.locator('.editdone')).toContainText('The words were added as a picture of them');
    // The words are not text on the page this time: the page still says only what it said.
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
    const mark = colourOnPage(file.path, 0);
    expect(mark.count).toBeGreaterThan(500);
    expect(Math.abs(mark.x + mark.w / 2 - 0.5)).toBeLessThan(0.05);
    expect(Math.abs(mark.y + mark.h / 2 - 0.5)).toBeLessThan(0.05);
    // Flat: clearly wider than high.
    expect(mark.w * mark.pageWidth).toBeGreaterThan(mark.h * mark.pageHeight * 2);
  });

  test('everything works with the keyboard alone', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no Tab key.');
    const frame = await openTool(page, 'watermark-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    // The box for the words has the focus as soon as the PDF is open.
    await expect(words(frame)).toBeFocused();
    await page.keyboard.type('Draft');
    await pick(frame, 'Place', 'Top').focus();
    await page.keyboard.press('Enter');
    await expect(pick(frame, 'Place', 'Top')).toHaveAttribute('aria-pressed', 'true');
    await words(frame).focus();
    await page.keyboard.press('Enter');
    await expect(frame.getByText(READY)).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Download' })).toBeFocused();
  });

  test('it keeps working with the connection off', async ({ page, context }) => {
    const frame = await openTool(page, 'watermark-pdf');
    await engineArrived(page);
    await context.setOffline(true);
    await redMark(frame);
    await shown(frame, 'CONFIDENTIAL');
    const file = await save(page, frame);
    expect(colourOnPage(file.path, 2).count).toBeGreaterThan(1000);
    await context.setOffline(false);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall, and nothing scrolls sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const frame = await openTool(page, 'watermark-pdf');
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
    await chooseFiles(frame, ['alpha.pdf']);
    await words(frame).fill('Copy for Northside Lettings, 25 December 2026');
    await shown(frame, 'Copy for Northside Lettings, 25 December 2026');
    await small('the words and the settings');
    await go(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    await small('the result');
  });
});
