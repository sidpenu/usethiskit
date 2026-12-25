// SPDX-License-Identifier: AGPL-3.0-or-later
// The frame of an added text fits the words, in Edit PDF and in PDF Studio's Edit, on every screen size.
//
// The owner typed two lines on an Android phone and the blue frame was a tall narrow box a quarter as wide as
// the words: a tap that slipped had drawn a box, and the text kept the size of that box. The frame is now
// worked out from the words, the same way the saved box is (packages/pdf-engine/src/text-box.ts).
//
// The words of the chosen text are typed on the page. While they are typed, the box they are typed in must show
// every letter (nothing scrolled out of sight). Once another page has been shown and the text is drawn as plain
// words again, the rectangle of the words themselves is measured and compared with the frame's.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, openTool } from './helpers';

const TWO_LINES = 'The text is here to write\nNext is mine';

/** A press that slips, as a finger often does: down in one place, up 6% of the page further down. */
const slippingTap = (frame: FrameLocator, fx: number, fy: number) =>
  frame.locator('.boxlayer').evaluate((layer, [x, y]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type: string, dy: number) =>
      layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * (y + dy) }));
    fire('pointerdown', 0);
    fire('pointermove', 0.03);
    fire('pointermove', 0.06);
    fire('pointerup', 0.06);
  }, [fx, fy]);

/** While typing: the box the words are typed in shows them all, and has the frame's size. */
async function expectTypingFits(frame: FrameLocator) {
  const m = await frame.locator('.boxlayer__box.is-text textarea').evaluate((area) => {
    const ta = area as HTMLTextAreaElement;
    const frameRect = ta.parentElement!.getBoundingClientRect();
    const own = ta.getBoundingClientRect();
    return { scrollW: ta.scrollWidth, clientW: ta.clientWidth, scrollH: ta.scrollHeight, clientH: ta.clientHeight, frame: [frameRect.width, frameRect.height], own: [own.width, own.height] };
  });
  expect(m.scrollW, 'no letter is cut off at the side').toBeLessThanOrEqual(m.clientW + 1);
  expect(m.scrollH, 'no line is cut off at the bottom').toBeLessThanOrEqual(m.clientH + 1);
  expect(Math.abs(m.own[0] - m.frame[0])).toBeLessThan(1.5);
  expect(Math.abs(m.own[1] - m.frame[1])).toBeLessThan(1.5);
}

/** Not typing: the rectangle of the words against the rectangle of the frame around them. */
async function expectFrameFitsWords(frame: FrameLocator, text: string) {
  const m = await frame.locator('.boxlayer__box.is-text').first().evaluate((box) => {
    const words = box.querySelector('.boxlayer__words')!;
    const range = document.createRange();
    range.selectNodeContents(words);
    const w = range.getBoundingClientRect();
    const f = box.getBoundingClientRect();
    return { text: words.textContent, letter: parseFloat(getComputedStyle(words).fontSize), words: [w.left, w.top, w.right, w.bottom], frame: [f.left, f.top, f.right, f.bottom] };
  });
  expect(m.text).toBe(text);
  const [wl, wt, wr, wb] = m.words;
  const [fl, ft, fr, fb] = m.frame;
  // The words are inside the frame (a pixel of rounding allowed)...
  expect(wl).toBeGreaterThanOrEqual(fl - 1);
  expect(wt).toBeGreaterThanOrEqual(ft - 1);
  expect(wr).toBeLessThanOrEqual(fr + 1);
  expect(wb).toBeLessThanOrEqual(fb + 1);
  // ...and the frame is only a little larger: half a letter at each side, a quarter above and below.
  expect(fr - fl - (wr - wl)).toBeLessThanOrEqual(m.letter * 1.15 + 1);
  expect(fb - ft - (wb - wt)).toBeLessThanOrEqual(m.letter * 0.8 + 1);
}

/**
 * Turns the phone (or the window) on its side. Not in Firefox: there the test tool's change of window size never
 * finishes with the installed Firefox this project tests with (AGENTS.md), so the turn is left out and said so.
 */
async function turn(page: Page) {
  if (test.info().project.name === 'firefox') {
    test.info().annotations.push({ type: 'not tested', description: 'Turning the window: the test tool cannot resize the installed Firefox.' });
    return;
  }
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
}

test.describe('The frame of an added text fits the words', () => {
  test('Edit PDF: after a slipping tap, with two lines, in every size, and after turning the phone', async ({ page }) => {
    const frame = await openTool(page, 'edit-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    // The page counter shows before the page's picture has come from the worker: wait for the picture.
    await expect(frame.locator('.editpager__where')).toHaveText('Page 1 of 3');
    await expect(frame.locator('.editpage[src]')).toBeVisible();

    await slippingTap(frame, 0.2, 0.45);
    await expect(frame.locator('.boxlayer__box.is-text')).toHaveCount(1);
    const words = frame.getByLabel('Your text');
    await words.fill(TWO_LINES);
    await expectTypingFits(frame);
    for (const size of ['Small', 'Large', 'Medium']) {
      await frame.getByRole('button', { name: size, exact: true }).click();
      await expectTypingFits(frame);
    }
    // Shown as plain words, on its page again.
    await frame.getByRole('button', { name: 'Next page' }).click();
    await frame.getByRole('button', { name: 'Previous page' }).click();
    await expect(frame.locator('.boxlayer__box.is-text textarea')).toHaveCount(0);
    await expectFrameFitsWords(frame, TWO_LINES);

    await turn(page);
    await expect(() => expectFrameFitsWords(frame, TWO_LINES)).toPass({ timeout: 5000 });
    // Typing goes on after the turn, and the frame grows with it.
    await frame.locator('.boxlayer__box.is-text').first().click();
    await words.fill(`${TWO_LINES} and a longer third line`);
    await expectTypingFits(frame);
    await turn(page);
    // The page is shown at its new width a moment after the window turned; the words are then sized again.
    await expect(() => expectTypingFits(frame)).toPass({ timeout: 5000 });
  });

  test('Edit PDF: a picture keeps its shape and a white box keeps the size drawn', async ({ page }) => {
    const frame = await openTool(page, 'edit-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    // The page counter shows before the page's picture has come from the worker: wait for the picture.
    await expect(frame.locator('.editpager__where')).toHaveText('Page 1 of 3');
    await expect(frame.locator('.editpage[src]')).toBeVisible();
    await chooseFiles(frame, ['photo-wide.jpg'], '.editeditor .toolbar');
    await slippingTap(frame, 0.3, 0.3);
    const picture = frame.locator('.boxlayer__box.is-picture');
    await expect(picture).toHaveCount(1);
    const ratio = await frame.locator('.boxlayer').evaluate(async (layer) => {
      const el = layer.querySelector<HTMLElement>('.boxlayer__box.is-picture')!;
      const url = getComputedStyle(el).backgroundImage.slice(5, -2);
      const img = new Image();
      img.src = url;
      await img.decode();
      const r = el.getBoundingClientRect();
      return { shown: r.height / r.width, own: img.naturalHeight / img.naturalWidth };
    });
    expect(Math.abs(ratio.shown - ratio.own) / ratio.own).toBeLessThan(0.03);

    await frame.getByRole('button', { name: 'White box' }).click();
    const layer = await frame.locator('.boxlayer').boundingBox();
    await frame.locator('.boxlayer').evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const fire = (type: string, fx: number, fy: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 12, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy }));
      fire('pointerdown', 0.1, 0.7);
      fire('pointermove', 0.4, 0.75);
      fire('pointermove', 0.6, 0.8);
      fire('pointerup', 0.6, 0.8);
    });
    const white = await frame.locator('.boxlayer__box.is-white').boundingBox();
    expect(white).not.toBeNull();
    expect(Math.abs(white!.width - layer!.width * 0.5)).toBeLessThan(2);
    expect(Math.abs(white!.height - layer!.height * 0.1)).toBeLessThan(2);
  });

  test('PDF Studio Edit: the same text frame fits the words', async ({ page }) => {
    const frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['alpha.pdf']);
    // On a phone, Edit is in the row of tools and Text in the bar above it (docs/DESIGN.md).
    await expect(frame.locator('.st-ptools:visible, .st-railitem:visible').first()).toBeVisible();
    const phone = await frame.locator('.st-ptools').isVisible();
    if (phone) await frame.locator('.st-ptool[data-tool="edit"]').click();
    else await frame.locator('.st-railitem', { hasText: 'Edit PDF' }).click();
    await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
    if (phone) await frame.locator('.studio__opt[data-opt="kind-text"]').click();
    else await frame.locator('.st-kind', { hasText: 'Text' }).click();
    await slippingTap(frame, 0.2, 0.45);
    await frame.getByLabel('Your text').fill(TWO_LINES);
    await expectTypingFits(frame);
    await frame.getByRole('button', { name: 'Large', exact: true }).click();
    await expectTypingFits(frame);
    await frame.getByRole('button', { name: 'Next page' }).click();
    await frame.getByRole('button', { name: 'Previous page' }).click();
    await expectFrameFitsWords(frame, TWO_LINES);
    await turn(page);
    await expect(() => expectFrameFitsWords(frame, TWO_LINES)).toPass({ timeout: 5000 });
  });
});
