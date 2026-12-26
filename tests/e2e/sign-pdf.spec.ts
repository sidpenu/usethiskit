// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign PDF: a signature is drawn, typed or taken from a photo, put on the page with a tap, and
// must be in the saved PDF where it was put, in its own shape. The test PDFs are black on white,
// so a blue signature (or a coloured picture) is found in the saved page by its colour.
import { expect, test, type FrameLocator } from '@playwright/test';
import { chooseFiles, colourOnPage, engineArrived, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

/** Taps the page at a point given in fractions of it, as a finger does: down and up in one place. */
async function tap(frame: FrameLocator, fx: number, fy: number): Promise<void> {
  await frame.locator('.boxlayer').evaluate((layer, [x, y]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type: string) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
    fire('pointerdown');
    fire('pointerup');
  }, [fx, fy]);
}

/**
 * Draws a zigzag on the signing pad as a finger does. The points are fractions of the pad. The events are
 * made inside the page, because the test tool cannot finish a real drag inside the sealed frame in Firefox.
 */
async function draw(frame: FrameLocator, points: [number, number][] = [[0.1, 0.7], [0.1, 0.5], [0.1, 0.3], [0.5, 0.3], [0.9, 0.3], [0.9, 0.5], [0.9, 0.7]]): Promise<void> {
  await frame.locator('.signpad__canvas').evaluate((pad, list) => {
    const rect = pad.getBoundingClientRect();
    const fire = (type: string, [x, y]: number[]) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
    fire('pointerdown', list[0]);
    for (const point of list.slice(1)) fire('pointermove', point);
    fire('pointerup', list[list.length - 1]);
  }, points);
}

const placing = async (frame: FrameLocator) => expect(frame.locator('.editstage')).toBeVisible();
const save = (frame: FrameLocator) => frame.getByRole('button', { name: 'Save the signed PDF' });
const use = (frame: FrameLocator) => frame.getByRole('button', { name: 'Use this signature' });
const READY = 'Your signed PDF is ready';
/**
 * The pad is 900 by 300 and the drawn line (up, across, down) spans 0.8 by 0.4 of it: 720 by 120 dots.
 * The signature's picture has room of 9 dots on each side; the ink itself is 5 dots thick.
 */
const DRAWN_SHAPE = (120 + 18) / (720 + 18);
const INK_SHAPE = (120 + 5) / (720 + 5);

async function drawnInBlue(frame: FrameLocator, file = 'alpha.pdf'): Promise<void> {
  await chooseFiles(frame, [file]);
  await expect(frame.getByRole('heading', { name: 'Make your signature' })).toBeVisible();
  await frame.getByRole('button', { name: 'Blue' }).click();
  await draw(frame);
  await use(frame).click();
  await placing(frame);
}

test.describe('Sign PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-page-tools-phone.spec.ts.');
  test('a drawn signature, tapped onto the page, is in the saved PDF at that spot and in its own shape; nothing is sent or stored', async ({ page, context }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'sign-pdf');
    const network = watchNetwork(page);
    const stored = () => page.evaluate(() => JSON.stringify([Object.keys(localStorage).sort(), Object.keys(sessionStorage).sort(), document.cookie]));
    const before = await stored();
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(use(frame)).toBeDisabled();
    await expect(frame.locator('.signpad__hint')).toBeVisible();
    await frame.getByRole('button', { name: 'Blue' }).click();
    await draw(frame);
    await expect(frame.locator('.signpad__hint')).toBeHidden();
    await frame.getByRole('button', { name: 'Photo', exact: true }).click();
    await expect(use(frame)).toBeHidden();
    await frame.getByRole('button', { name: 'Draw', exact: true }).click();
    await use(frame).click();
    await placing(frame);
    await expect(frame.locator('.editstatus')).toHaveText('Your signature is not on a page yet.');
    await expect(save(frame)).toBeDisabled();

    await tap(frame, 0.5, 0.6);
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    await expect(frame.locator('.editstatus')).toHaveText('Your signature is on 1 page.');
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    await expect(frame.locator('.editdone')).toContainText('Your signature was placed on 1 page.');
    await expect(frame.locator('.editdone')).toContainText('The signature is a picture on the page');

    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('alpha-signed.pdf');
    const report = inspectPdf(file.path);
    expect(report.pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
    expect(report.pages.map((p) => p.pictures)).toEqual([1, 0, 0]);
    // Where the blue ink is. The signature was put with its middle at 0.5, 0.6, a little over a quarter of the page wide.
    const ink = colourOnPage(file.path, 0);
    expect(ink.count).toBeGreaterThan(200);
    expect(Math.abs(ink.x + ink.w / 2 - 0.5)).toBeLessThan(0.02);
    expect(Math.abs(ink.y + ink.h / 2 - 0.6)).toBeLessThan(0.02);
    expect(ink.w).toBeGreaterThan(0.22);
    expect(ink.w).toBeLessThan(0.285);
    const shape = (ink.h * ink.pageHeight) / (ink.w * ink.pageWidth);
    expect(Math.abs(shape - INK_SHAPE) / INK_SHAPE).toBeLessThan(0.08);
    expect(colourOnPage(file.path, 1).count).toBe(0);

    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
    expect(await stored()).toBe(before);
    expect(JSON.stringify(await context.storageState())).not.toContain('signature');
  });

  test('a typed signature shows as it will be placed, and is in the saved PDF where it was put', async ({ page }) => {
    const frame = await openTool(page, 'sign-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Type', exact: true }).click();
    await expect(use(frame)).toBeDisabled();
    await frame.getByRole('button', { name: 'Blue' }).click();
    await frame.getByLabel('Your name').fill('Alex Morgan');
    await expect(use(frame)).toBeEnabled();
    // The preview is a real drawing of the name: it has blue dots in it.
    const blue = () =>
      frame.locator('.signpreview').evaluate((canvas) => {
        const c = canvas as HTMLCanvasElement;
        const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128 && data[i + 2] > data[i] + 60) n++;
        return { n, shape: c.height / c.width };
      });
    const first = await blue();
    expect(first.n).toBeGreaterThan(100);
    await frame.getByRole('button', { name: 'Slanted' }).click();
    await expect(frame.getByRole('button', { name: 'Slanted' })).toHaveAttribute('aria-pressed', 'true');
    const second = await blue();
    expect(second.n).toBeGreaterThan(100);

    await frame.getByLabel('Your name').press('Enter');
    await placing(frame);
    await tap(frame, 0.3, 0.8);
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const ink = colourOnPage(file.path, 0);
    expect(ink.count).toBeGreaterThan(100);
    expect(Math.abs(ink.x + ink.w / 2 - 0.3)).toBeLessThan(0.04);
    expect(Math.abs(ink.y + ink.h / 2 - 0.8)).toBeLessThan(0.03);
    expect(inspectPdf(file.path).pages[0].pictures).toBe(1);
  });

  test('a photo of a signature is used the moment it is chosen, and placed as it is; a file that is no picture is refused', async ({ page }) => {
    const frame = await openTool(page, 'sign-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Photo', exact: true }).click();
    await expect(use(frame)).toBeHidden();
    await expect(frame.getByRole('button', { name: 'Choose a photo of your signature' })).toBeVisible();
    // The second file box of the screen is the photo chooser.
    await chooseFiles(frame, ['notes.txt'], 1);
    await expect(frame.locator('.notice-error')).toContainText('"notes.txt" is not a picture this tool takes');
    await chooseFiles(frame, ['quadrants.png'], 1);
    await placing(frame);
    await expect(frame.locator('.notice-error')).toHaveCount(0);
    await tap(frame, 0.5, 0.5);
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    // The picture is square, and so is what was placed: 0.28 of the page's width each way.
    const at = colourOnPage(file.path, 0);
    expect(Math.abs(at.w - 0.28)).toBeLessThan(0.01);
    expect(Math.abs((at.h * at.pageHeight) / (at.w * at.pageWidth) - 1)).toBeLessThan(0.03);
    expect(Math.abs(at.x + at.w / 2 - 0.5)).toBeLessThan(0.01);
    expect(Math.abs(at.y + at.h / 2 - 0.5)).toBeLessThan(0.01);
  });

  test('"Put on every page" puts the signature in the same spot on all pages, and it can be taken off one again', async ({ page }) => {
    const frame = await openTool(page, 'sign-pdf');
    await drawnInBlue(frame);
    await expect(frame.getByRole('button', { name: 'Put on every page' })).toBeDisabled();
    await tap(frame, 0.7, 0.9);
    await frame.getByRole('button', { name: 'Put on every page' }).click();
    await expect(frame.locator('.editstatus')).toHaveText('Your signature is on 3 pages.');
    // The second page shows it too, and there it is removed.
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.editpager__where')).toHaveText('Page 2 of 3');
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    await frame.locator('.boxlayer__box.is-signature').focus();
    await frame.getByRole('button', { name: 'Remove the chosen signature' }).click();
    await expect(frame.locator('.editstatus')).toHaveText('Your signature is on 2 pages.');
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    await expect(frame.locator('.editdone')).toContainText('Your signature was placed on 2 pages.');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).pages.map((p) => p.pictures)).toEqual([1, 0, 1]);
    const [first, third] = [colourOnPage(file.path, 0), colourOnPage(file.path, 2)];
    // Page three was never looked at. The signature is in the same place there as on page one.
    for (const key of ['x', 'y', 'w', 'h'] as const) expect(Math.abs(first[key] - third[key]), key).toBeLessThan(0.005);
    expect(Math.abs(first.x + first.w / 2 - 0.7)).toBeLessThan(0.02);
  });

  test('on a page of another shape the signature keeps its own shape', async ({ page }) => {
    const frame = await openTool(page, 'sign-pdf');
    // charlie.pdf lies on its side: 842 by 595.
    await drawnInBlue(frame, 'charlie.pdf');
    await tap(frame, 0.5, 0.5);
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const ink = colourOnPage(file.path, 0);
    expect(ink.pageWidth).toBe(842);
    const shape = (ink.h * ink.pageHeight) / (ink.w * ink.pageWidth);
    expect(Math.abs(shape - INK_SHAPE) / INK_SHAPE).toBeLessThan(0.08);
  });

  test('the signature keeps its shape when resized, moves with the arrow keys, and Delete removes it', async ({ page }) => {
    const frame = await openTool(page, 'sign-pdf');
    await drawnInBlue(frame);
    await frame.getByRole('button', { name: 'Add in the middle' }).click();
    const box = frame.locator('.boxlayer__box.is-signature');
    await expect(box).toHaveCount(1);
    const shapeOf = async () => {
      const b = (await box.boundingBox())!;
      return { shape: b.height / b.width, ...b };
    };
    const start = await shapeOf();
    expect(Math.abs(start.shape - DRAWN_SHAPE) / DRAWN_SHAPE).toBeLessThan(0.05);
    await box.focus();
    // Taller only: the box may not become a tall, stretched signature.
    for (let i = 0; i < 6; i++) await box.press('Shift+ArrowDown');
    const taller = await shapeOf();
    expect(Math.abs(taller.shape - DRAWN_SHAPE) / DRAWN_SHAPE).toBeLessThan(0.05);
    // Narrower: it gets smaller, in the same shape.
    for (let i = 0; i < 6; i++) await box.press('Shift+ArrowLeft');
    const smaller = await shapeOf();
    expect(smaller.width).toBeLessThan(start.width - 5);
    expect(Math.abs(smaller.shape - DRAWN_SHAPE) / DRAWN_SHAPE).toBeLessThan(0.05);
    await box.press('ArrowRight');
    await box.press('ArrowDown');
    const moved = await shapeOf();
    expect(moved.x).toBeGreaterThan(smaller.x);
    expect(moved.y).toBeGreaterThan(smaller.y);
    await box.press('Delete');
    await expect(box).toHaveCount(0);
    await expect(save(frame)).toBeDisabled();
  });

  test('notes, links, a filled form box and bookmarks are still there in the signed PDF', async ({ page }) => {
    const frame = await openTool(page, 'sign-pdf');
    await drawnInBlue(frame, 'rich.pdf');
    await tap(frame, 0.5, 0.7);
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const report = inspectPdf(file.path);
    expect(report.pages[0].notes.length).toBe(2);
    expect(report.pages[0].links.length).toBe(2);
    expect(report.pages[1].fields).toBe(1);
    expect(report.bookmarks).toEqual(['Chapter One', 'Chapter Two']);
    expect(report.pages[0].pictures).toBe(1);
  });

  test('the signature stays for the next PDF, can be changed, and "Move the signature" goes back to the page', async ({ page }) => {
    const frame = await openTool(page, 'sign-pdf');
    await drawnInBlue(frame);
    await tap(frame, 0.5, 0.5);
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    await frame.getByRole('button', { name: 'Move the signature' }).click();
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    await save(frame).click();
    await frame.getByRole('button', { name: 'Sign another PDF' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    // The next PDF opens straight on its page, with the same signature ready.
    await chooseFiles(frame, ['bravo.pdf']);
    await placing(frame);
    await expect(frame.getByRole('img', { name: 'Your signature' })).toBeVisible();
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    await frame.getByRole('button', { name: 'Change the signature' }).click();
    await expect(frame.getByRole('heading', { name: 'Make your signature' })).toBeVisible();
    await frame.getByRole('button', { name: 'Back to the page' }).click();
    await placing(frame);
    await tap(frame, 0.4, 0.4);
    await save(frame).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('bravo-signed.pdf');
    expect(inspectPdf(file.path).pages.map((p) => p.pictures)).toEqual([1, 0]);
  });

  test('Clear empties the pad, and a locked PDF is opened with its password before it is signed', async ({ page }) => {
    const frame = await openTool(page, 'sign-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(frame.getByRole('heading', { name: 'Make your signature' })).toBeVisible();
    await draw(frame);
    await expect(use(frame)).toBeEnabled();
    await frame.getByRole('button', { name: 'Clear the drawing' }).click();
    await expect(use(frame)).toBeDisabled();
    await draw(frame);
    await use(frame).click();
    await placing(frame);
    await tap(frame, 0.5, 0.5);
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
  });

  test('everything works with the keyboard alone, by typing the signature', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no Tab key.');
    const frame = await openTool(page, 'sign-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Type', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(frame.getByLabel('Your name')).toBeFocused();
    await page.keyboard.type('Alex Morgan');
    await page.keyboard.press('Enter');
    await placing(frame);
    await frame.getByRole('button', { name: 'Add in the middle' }).focus();
    await page.keyboard.press('Enter');
    await expect(frame.locator('.boxlayer__box.is-signature')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await save(frame).focus();
    await page.keyboard.press('Enter');
    await expect(frame.getByText(READY)).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Download' })).toBeFocused();
  });

  test('it keeps working with the connection off', async ({ page, context }) => {
    const frame = await openTool(page, 'sign-pdf');
    await engineArrived(page);
    await context.setOffline(true);
    await drawnInBlue(frame);
    await tap(frame, 0.5, 0.5);
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(colourOnPage(file.path, 0).count).toBeGreaterThan(200);
    await context.setOffline(false);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall, and nothing scrolls sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const frame = await openTool(page, 'sign-pdf');
    const small = async (what: string) => {
      const found = await frame.locator('button, a[href], input:not([type=file]), textarea, select').evaluateAll((elements) =>
        elements
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => {
            // The area that takes the tap can be larger than what is drawn (a box's red X).
            const after = getComputedStyle(el, '::after');
            const grow = after.content !== 'none' && after.position === 'absolute' ? -parseFloat(after.top || '0') * 2 : 0;
            return { label: (el.getAttribute('aria-label') || el.id || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(el.getBoundingClientRect().width + grow), h: Math.round(el.getBoundingClientRect().height + grow) };
          })
          .filter((b) => b.h < 44 || b.w < 36),
      );
      expect(found, what).toEqual([]);
      expect(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what}: nothing scrolls sideways`).toBe(true);
    };
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.getByRole('heading', { name: 'Make your signature' })).toBeVisible();
    await small('drawing');
    await frame.getByRole('button', { name: 'Type', exact: true }).click();
    await frame.getByLabel('Your name').fill('Alexandria Montgomery-Fitzgerald the Third');
    await small('typing a long name');
    await frame.getByRole('button', { name: 'Photo', exact: true }).click();
    await small('choosing a photo');
    await frame.getByRole('button', { name: 'Draw', exact: true }).click();
    await draw(frame);
    await use(frame).click();
    await placing(frame);
    await tap(frame, 0.5, 0.5);
    await small('placing');
    await save(frame).click();
    await expect(frame.getByText(READY)).toBeVisible();
    await small('the result');
  });
});
