// SPDX-License-Identifier: AGPL-3.0-or-later
// Compress PDF's preview can be zoomed and moved by hand (tools/compress-pdf/zoom.ts), to judge letters and photos.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, openTool, watchNetwork, watchProblems } from './helpers';

const zoomSlider = (frame: FrameLocator) => frame.getByLabel('Zoom', { exact: true });
const view = (frame: FrameLocator) => frame.locator('.zoomview');
const sheetWidth = (frame: FrameLocator) => frame.locator('.zoomview__sheet').evaluate((el) => (el as HTMLElement).offsetWidth);
/** Where the page sits in the preview: the sheet's move, in CSS pixels. */
const offset = (frame: FrameLocator) =>
  frame.locator('.zoomview__sheet').evaluate((el) => {
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec((el as HTMLElement).style.transform);
    return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 };
  });
/** The sharp part over the page: shown, and drawn with at least as many dots as it covers on screen. */
const sharpIsReady = (frame: FrameLocator) =>
  expect
    .poll(() =>
      frame.locator('.zoomview__sharp').evaluate((img: HTMLImageElement) => {
        if (img.hidden || !img.complete || !img.naturalWidth) return 0;
        return img.naturalWidth / img.getBoundingClientRect().width;
      }),
    )
    .toBeGreaterThanOrEqual(0.99);

async function openPreview(page: Page) {
  const frame = await openTool(page, 'compress-pdf');
  await chooseFiles(frame, ['long.pdf']);
  const picture = frame.locator('.smallpreview__page');
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 30_000 }).toBeGreaterThan(500);
  await expect(zoomSlider(frame)).toHaveValue('100');
  return frame;
}

/** Fires pointer events as a finger would, on the preview. Each finger is a list of points. */
async function fingers(frame: FrameLocator, paths: { x: number; y: number }[][]) {
  await view(frame).evaluate((el, all) => {
    const r = el.getBoundingClientRect();
    const fire = (type: string, id: number, p: { x: number; y: number }) =>
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 20 + id, pointerType: 'touch', isPrimary: id === 0, button: 0, clientX: r.left + p.x, clientY: r.top + p.y }));
    all.forEach((path, id) => fire('pointerdown', id, path[0]));
    for (let step = 1; step < all[0].length; step++) all.forEach((path, id) => fire('pointermove', id, path[step]));
    all.forEach((path, id) => fire('pointerup', id, path[path.length - 1]));
  }, paths);
}

test.describe('Compress PDF preview: zoom and move', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-form-tools-phone.spec.ts.');
  test('the buttons and the slider zoom in and out, and the part on screen is drawn sharp', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openPreview(page);
    const network = watchNetwork(page);
    await expect(frame.getByRole('button', { name: 'Fit' })).toBeDisabled();
    await expect(frame.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    const atFit = await sheetWidth(frame);
    await frame.getByRole('button', { name: 'Zoom in' }).click();
    await expect(zoomSlider(frame)).toHaveValue('150');
    await expect(zoomSlider(frame)).toHaveAttribute('aria-valuetext', '150%');
    await expect(view(frame)).toHaveClass(/is-zoomed/);
    await zoomSlider(frame).fill('400');
    await expect(frame.locator('.zoombar__amount')).toHaveText('400%');
    // At 400% the page is four times as large as at Fit, and the part on screen is drawn at that size, not stretched.
    expect(Math.abs((await sheetWidth(frame)) - atFit * 4)).toBeLessThanOrEqual(4);
    await sharpIsReady(frame);
    await frame.getByRole('button', { name: 'Zoom out' }).click();
    await expect(zoomSlider(frame)).toHaveValue('300');
    await frame.getByRole('button', { name: 'Fit' }).click();
    await expect(zoomSlider(frame)).toHaveValue('100');
    await expect(view(frame)).not.toHaveClass(/is-zoomed/);
    // Drawing closer views talks to nobody.
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('zoomed in, the page moves by hand: a mouse drag, or one finger on a phone', async ({ page, browserName, isMobile }) => {
    test.skip(browserName === 'firefox' && !isMobile, 'The test tool cannot finish a mouse drag in Firefox (AGENTS.md). Fingers are tested on the phones.');
    const frame = await openPreview(page);
    await zoomSlider(frame).fill('600');
    const before = await offset(frame);
    if (isMobile) {
      await fingers(frame, [[{ x: 200, y: 150 }, { x: 170, y: 140 }, { x: 140, y: 130 }, { x: 110, y: 120 }]]);
    } else {
      // The mouse can only reach what is on the screen.
      await view(frame).scrollIntoViewIfNeeded();
      const box = (await view(frame).boundingBox())!;
      await expect(view(frame)).toHaveCSS('cursor', 'grab');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 45, box.y + box.height / 2 - 30, { steps: 5 });
      await page.mouse.up();
    }
    const after = await offset(frame);
    expect(after.x).toBeLessThan(before.x - 20);
    expect(after.y).toBeLessThan(before.y - 10);
    // The zoom itself did not change.
    await expect(zoomSlider(frame)).toHaveValue('600');
  });

  test('two fingers pinch to zoom on a phone, and Ctrl with the wheel zooms on a computer', async ({ page, isMobile }) => {
    const frame = await openPreview(page);
    if (isMobile) {
      await fingers(frame, [
        [{ x: 150, y: 120 }, { x: 130, y: 110 }, { x: 110, y: 100 }, { x: 90, y: 90 }],
        [{ x: 190, y: 160 }, { x: 210, y: 170 }, { x: 230, y: 180 }, { x: 250, y: 190 }],
      ]);
    } else {
      // Ctrl and the wheel, as a mouse sends it, and as browsers send a trackpad pinch.
      await view(frame).evaluate((el) => {
        const r = el.getBoundingClientRect();
        el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      });
    }
    await expect.poll(async () => Number(await zoomSlider(frame).inputValue())).toBeGreaterThan(150);
    await expect(view(frame)).toHaveClass(/is-zoomed/);
  });

  test('the zoom and the place on the page stay the same between Compressed and Original', async ({ page }) => {
    const frame = await openPreview(page);
    await zoomSlider(frame).fill('350');
    await view(frame).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    const where = await offset(frame);
    await sharpIsReady(frame);
    await frame.getByRole('button', { name: 'Original' }).click();
    await expect(frame.locator('.smallpreview__page')).toHaveAttribute('alt', 'Page 1, original');
    await expect(zoomSlider(frame)).toHaveValue('350');
    expect(await offset(frame)).toEqual(where);
    // The sharp part is drawn again, from the original.
    await sharpIsReady(frame);
    await frame.getByRole('button', { name: 'Compressed' }).click();
    await expect(frame.locator('.smallpreview__page')).toHaveAttribute('alt', 'Page 1, compressed');
    expect(await offset(frame)).toEqual(where);
    // The next page keeps the zoom, from its top.
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.smallpreview__page')).toHaveAttribute('alt', 'Page 2, compressed');
    await expect(zoomSlider(frame)).toHaveValue('350');
    expect((await offset(frame)).y).toBe(0);
  });

  test('with the keyboard alone: plus and minus zoom, the arrows move, 0 fits the whole page', async ({ page }) => {
    const frame = await openPreview(page);
    await view(frame).focus();
    await expect(view(frame)).toHaveAccessibleName('Page preview');
    for (let n = 0; n < 6; n++) await page.keyboard.press('+');
    // 800% is the most: a seventh press stays there.
    await page.keyboard.press('+');
    await expect(zoomSlider(frame)).toHaveValue('800');
    const before = await offset(frame);
    await page.keyboard.press('ArrowRight');
    expect((await offset(frame)).x).toBeLessThan(before.x);
    await page.keyboard.press('ArrowLeft');
    expect((await offset(frame)).x).toBeCloseTo(before.x, 0);
    await page.keyboard.press('-');
    await expect(zoomSlider(frame)).toHaveValue('600');
    await page.keyboard.press('0');
    await expect(zoomSlider(frame)).toHaveValue('100');
    // The slider itself takes the arrow keys, as any slider does.
    await zoomSlider(frame).focus();
    await page.keyboard.press('ArrowRight');
    await expect(zoomSlider(frame)).toHaveValue('125');
  });

  test('zoomed in, the preview passes the accessibility scan', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'The scanner sometimes loses its tab in Firefox (docs/TESTING.md); the other four targets scan it.');
    const frame = await openPreview(page);
    await zoomSlider(frame).fill('300');
    await sharpIsReady(frame);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help} e.g. ${v.nodes[0].target.join(' ')}`)).toEqual([]);
  });

  test('on a phone every zoom button takes a finger', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Buttons grow to finger size on touch screens only (docs/DESIGN.md).');
    const frame = await openPreview(page);
    await frame.getByRole('button', { name: 'Zoom in' }).click();
    for (const name of ['Zoom out', 'Zoom in', 'Fit']) {
      const box = (await frame.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(44);
    }
  });
});
