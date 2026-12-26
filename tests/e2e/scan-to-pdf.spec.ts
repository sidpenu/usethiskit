// SPDX-License-Identifier: AGPL-3.0-or-later
// Scan to PDF: photos of paper pages become one PDF that looks scanned. The test "photos" are drawn pages
// (tests/make-fixtures.mjs): yellowish paper, darker towards the bottom, with 3, 6 or 9 dark blue lines of
// writing and a red stamp. More lines means more dark dots, which is how a saved page is told from another.
// Each saved page is drawn by a separate program and its dots are counted: coloured, dark, light, in between.
import { expect, test, type FrameLocator } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import { chooseFiles, colourOnPage, engineArrived, inspectPdf, openTool, pageLabels, saved, watchNetwork, watchProblems } from './helpers';

const look = (frame: FrameLocator, word: 'Grey' | 'Black and white' | 'Colour') => frame.getByRole('group', { name: 'Look of the pages' }).getByRole('button', { name: word, exact: true });
const READY = 'Your PDF is ready';

async function make(frame: FrameLocator, count: number): Promise<void> {
  await frame.getByRole('button', { name: count > 1 ? `Make PDF from ${count} pictures` : 'Make PDF', exact: true }).click();
  await expect(frame.getByText(READY)).toBeVisible();
}

test.describe('Scan to PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('three photos become one grey PDF, a page for each in the order shown, and nothing is sent anywhere', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'scan-to-pdf');
    await chooseFiles(frame, ['page-1.png', 'page-2.png', 'page-3.png']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    // Grey is chosen from the start.
    await expect(look(frame, 'Grey')).toHaveAttribute('aria-pressed', 'true');
    const network = watchNetwork(page);
    await make(frame, 3);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('pictures.pdf');
    const report = inspectPdf(file.path);
    expect(report.pageCount).toBe(3);
    // 600 by 800 dots at 96 to the inch.
    expect(report.pages.map((p) => [p.width, p.height])).toEqual([[450, 600], [450, 600], [450, 600]]);
    expect(report.pages.map((p) => p.pictures)).toEqual([1, 1, 1]);
    const pages = [0, 1, 2].map((i) => colourOnPage(file.path, i));
    for (const [i, p] of pages.entries()) {
      // No colour at all: the yellowish paper, the blue writing and the red stamp are all grey now.
      expect(p.count, `page ${i + 1} has no coloured dots`).toBe(0);
      // The paper is white: most of the page is light, though the photo's paper was a darker, uneven grey.
      expect(p.tones.light / (p.tones.light + p.tones.middle + p.tones.dark), `page ${i + 1} is mostly white`).toBeGreaterThan(0.6);
    }
    // The pages are in the order shown: 3, 6 and 9 lines of writing.
    expect(pages[0].tones.dark).toBeGreaterThan(1000);
    expect(pages[1].tones.dark).toBeGreaterThan(pages[0].tones.dark * 1.5);
    expect(pages[2].tones.dark).toBeGreaterThan(pages[1].tones.dark * 1.3);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('"Colour" keeps the colours, and "Black and white" leaves almost nothing between black and white', async ({ page }) => {
    const frame = await openTool(page, 'scan-to-pdf');
    await chooseFiles(frame, ['page-2.png']);
    await look(frame, 'Colour').click();
    await make(frame, 1);
    const colour = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(colour.name).toBe('page-2.pdf');
    const asIs = colourOnPage(colour.path, 0);
    // The red stamp and the blue writing are still coloured, and the paper is still its darker grey.
    expect(asIs.count).toBeGreaterThan(5000);
    expect(asIs.tones.middle).toBeGreaterThan(asIs.tones.light);

    await frame.getByRole('button', { name: 'Back to pictures' }).click();
    await look(frame, 'Black and white').click();
    await make(frame, 1);
    const bw = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const ink = colourOnPage(bw.path, 0);
    expect(ink.count).toBe(0);
    const all = ink.tones.dark + ink.tones.middle + ink.tones.light;
    expect(ink.tones.middle / all, 'almost no grey in between').toBeLessThan(0.02);
    expect(ink.tones.dark).toBeGreaterThan(1000);
    expect(ink.tones.light / all).toBeGreaterThan(0.6);
    // Grey is lighter than the photo, and black and white is the lightest by far.
    await frame.getByRole('button', { name: 'Back to pictures' }).click();
    await look(frame, 'Grey').click();
    await make(frame, 1);
    const grey = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const [photoSize, greySize, bwSize] = [colour, grey, bw].map((f) => statSync(f.path).size);
    expect(greySize, `grey ${greySize} against the photo's ${photoSize}`).toBeLessThan(photoSize);
    expect(bwSize, `black and white ${bwSize} against grey's ${greySize}`).toBeLessThan(greySize / 3);
  });

  test('the small pages on screen show the look that was chosen', async ({ page }) => {
    const frame = await openTool(page, 'scan-to-pdf');
    await chooseFiles(frame, ['page-1.png']);
    const img = frame.locator('.pagecard__img:not([hidden])').first();
    await expect(img).toBeVisible();
    /** How many dots of the small page are coloured, and how light its top left corner (paper) is. */
    const read = () =>
      img.evaluate(async (el) => {
        const image = el as HTMLImageElement;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const pen = canvas.getContext('2d')!;
        pen.drawImage(image, 0, 0);
        const data = pen.getImageData(0, 0, canvas.width, canvas.height).data;
        let coloured = 0;
        for (let i = 0; i < data.length; i += 4) if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 70) coloured++;
        return { coloured, paper: data[4 * (canvas.width * 8 + 8)], src: image.src };
      });
    const grey = await read();
    expect(grey.coloured).toBe(0);
    expect(grey.paper).toBeGreaterThan(240);
    await look(frame, 'Colour').click();
    await expect.poll(async () => (await read()).src).not.toBe(grey.src);
    const photo = await read();
    expect(photo.coloured).toBeGreaterThan(50);
    expect(photo.paper).toBeLessThan(225);
    await look(frame, 'Black and white').click();
    await expect.poll(async () => (await read()).src).not.toBe(photo.src);
    expect((await read()).coloured).toBe(0);
  });

  test('pages can be put in another order and turned, on A4 paper', async ({ page }) => {
    const frame = await openTool(page, 'scan-to-pdf');
    await chooseFiles(frame, ['page-3.png', 'page-1.png']);
    await frame.getByRole('button', { name: 'A4' }).click();
    await frame.getByRole('button', { name: 'Move picture 2, page-1.png', exact: true }).press('Enter');
    await frame.getByRole('button', { name: 'Move it here, before picture 1, page-3.png' }).click();
    await frame.getByRole('button', { name: 'Turn picture 2, page-3.png', exact: true }).click();
    await frame.getByLabel('File name').fill('contract');
    await make(frame, 2);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('contract.pdf');
    const report = inspectPdf(file.path);
    // The first page stands upright on A4. The second was turned, and its paper lies on its side to suit it.
    expect(report.pages.map((p) => [p.width, p.height])).toEqual([[595, 842], [842, 595]]);
    const [first, second] = [colourOnPage(file.path, 0), colourOnPage(file.path, 1)];
    // Page 1 (3 lines) now comes before page 3 (9 lines).
    expect(second.tones.dark).toBeGreaterThan(first.tones.dark * 2);
    expect(first.count + second.count).toBe(0);
  });

  test('a photo stored on its side comes out the same way up in every look, and where it was taken is not in a grey PDF', async ({ page }) => {
    const frame = await openTool(page, 'scan-to-pdf');
    // photo-phone.jpg is stored as 480 by 640 with the note to turn it, and names a camera and a place.
    await chooseFiles(frame, ['photo-phone.jpg']);
    await look(frame, 'Colour').click();
    await make(frame, 1);
    const untouched = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    // Untouched, the photo goes in as it is and the PDF engine turns it: 640 by 480 dots, which is 480 by 360 points.
    const asIs = inspectPdf(untouched.path).pages[0];
    expect([asIs.width, asIs.height]).toEqual([480, 360]);
    expect(readFileSync(untouched.path).toString('latin1')).toContain('Acme');
    await frame.getByRole('button', { name: 'Back to pictures' }).click();
    await look(frame, 'Grey').click();
    await make(frame, 1);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const report = inspectPdf(file.path);
    // In grey the photo is drawn again, already turned. The page must come out the same.
    expect([report.pages[0].width, report.pages[0].height]).toEqual([480, 360]);
    const text = readFileSync(file.path).toString('latin1');
    for (const secret of ['Acme', 'Exif', 'GPS']) expect(text, secret).not.toContain(secret);
  });

  test('a file that is no picture is left out by name, and a picture can be removed again', async ({ page }) => {
    const frame = await openTool(page, 'scan-to-pdf');
    await chooseFiles(frame, ['notes.txt', 'page-1.png', 'page-2.png']);
    await expect(frame.locator('.notice')).toContainText('"notes.txt" is not a JPG, PNG or WebP picture, so it was left out.');
    await expect(pageLabels(frame)).toHaveText(['1', '2']);
    await frame.getByRole('button', { name: 'Remove picture 1, page-1.png', exact: true }).click();
    await expect(pageLabels(frame)).toHaveText(['1']);
    await make(frame, 1);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).pageCount).toBe(1);
  });

  test('it keeps working with the connection off', async ({ page, context }) => {
    const frame = await openTool(page, 'scan-to-pdf');
    await engineArrived(page);
    await context.setOffline(true);
    await chooseFiles(frame, ['page-1.png', 'page-2.png']);
    await make(frame, 2);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).pageCount).toBe(2);
    expect(colourOnPage(file.path, 0).count).toBe(0);
    await context.setOffline(false);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall, and nothing scrolls sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const frame = await openTool(page, 'scan-to-pdf');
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
    await chooseFiles(frame, ['page-1.png', 'page-2.png', 'page-3.png']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    await small('three pages, with the looks to choose from');
    await frame.getByRole('button', { name: 'A4' }).click();
    await small('with the white edge to choose');
    await make(frame, 3);
    await small('the result');
  });
});
