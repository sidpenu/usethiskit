// SPDX-License-Identifier: AGPL-3.0-or-later
// The PDF tools that work on one page at a time, on a phone (docs/DESIGN.md): Edit PDF, Redact PDF, Sign PDF and
// Watermark PDF. Under 64rem, once a file is open, each is a dark editor that fills the screen: Back, the tool's name,
// a menu and a bright Save on top; the page as large as the room allows, with its pager on the corner and two-finger
// zoom; at most one slim line; and one bar of options. One press on Save saves the file. What is put on the page is
// tested for both layouts in each tool's own spec; here is what only the phone has, and Sign PDF and Watermark PDF,
// whose phone editor works differently from the computer's screen.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, colourOnPage, drawBox, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

const opt = (frame: FrameLocator, id: string) => frame.locator(`.pp__bars .studio__opt[data-opt="${id}"]`);
const labels = (frame: FrameLocator) => frame.locator('.pp__bars .studio__opts .studio__optlabel');
const slim = (frame: FrameLocator) => frame.locator('.pp__bars .studio__slim');
const saveButton = (frame: FrameLocator) => frame.locator('.pp__save');
const boxes = (frame: FrameLocator) => frame.locator('.boxlayer__box');
/** The drawn line of the signature (up, across, down) is 720 by 120 dots of the pad, and the ink is 5 dots thick. */
const INK_SHAPE = (120 + 5) / (720 + 5);

/** Opens a tool with a PDF: the editor takes the whole screen, with the first page in it. */
async function openEditor(page: Page, id: string, file = 'alpha.pdf') {
  const frame = await openTool(page, id);
  await chooseFiles(frame, [file]);
  await expect(frame.locator('.ppage')).toBeVisible();
  await expect(frame.locator('.pp__view img[src]')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/is-editing/);
  return frame;
}
/** One press on Save: the file was made ahead of the press, so the press itself saves it. */
async function save(page: Page, frame: FrameLocator) {
  await expect(saveButton(frame)).toHaveAttribute('data-ready', 'true');
  return saved(page, () => saveButton(frame).click());
}
/** Taps the page at a point given in fractions of it, as a finger does: down and up in one place. */
async function tap(frame: FrameLocator, fx: number, fy: number): Promise<void> {
  await frame.locator('.boxlayer').evaluate((layer, [x, y]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type: string) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
    fire('pointerdown');
    fire('pointerup');
  }, [fx, fy]);
}
/** Draws on the signature pad with one finger: up, across and down. Points are fractions of the pad. */
async function draw(frame: FrameLocator) {
  await frame.locator('.signpad__canvas').evaluate((pad) => {
    const rect = pad.getBoundingClientRect();
    const fire = (type: string, [x, y]: number[]) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
    const list = [[0.1, 0.7], [0.1, 0.5], [0.1, 0.3], [0.5, 0.3], [0.9, 0.3], [0.9, 0.5], [0.9, 0.7]];
    fire('pointerdown', list[0]);
    for (const point of list.slice(1)) fire('pointermove', point);
    fire('pointerup', list[list.length - 1]);
  });
}
/** Two fingers on the page, as fractions of it: each finger is a list of points. Events are made inside the page. */
async function fingers(frame: FrameLocator, paths: [number, number][][]) {
  await frame.locator('.pp__view > *').first().evaluate((stage, all) => {
    const r = stage.getBoundingClientRect();
    const at = ([fx, fy]: [number, number]) => ({ x: r.left + r.width * fx, y: r.top + r.height * fy });
    const fire = (type: string, id: number, p: { x: number; y: number }) => {
      const target = document.elementFromPoint(p.x, p.y) ?? stage;
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 60 + id, pointerType: 'touch', isPrimary: id === 0, button: 0, clientX: p.x, clientY: p.y }));
    };
    fire('pointerdown', 0, at(all[0][0]));
    fire('pointermove', 0, at(all[0][1]));
    for (let id = 1; id < all.length; id++) fire('pointerdown', id, at(all[id][0]));
    for (let step = 1; step < all[0].length; step++) all.forEach((path, id) => fire('pointermove', id, at(path[Math.min(step, path.length - 1)])));
    all.forEach((path, id) => fire('pointerup', id, at(path[path.length - 1])));
  }, paths);
}
/** Waits until the page on screen is the one with these words across it (Watermark PDF). */
const shown = async (frame: FrameLocator, text: string, page = 1) => {
  await expect(frame.locator('.editpage')).toHaveAttribute('alt', new RegExp(`^Page ${page} of .* with the watermark "${text}"$`));
  await expect(frame.locator('.markstage')).not.toHaveClass(/is-waiting/);
};

test.describe('The one-page PDF tools on a phone', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
  });

  test('a PDF opens the editor over the whole screen: the bar on top, the page large, its pager on the corner, the bar at the bottom', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'edit-pdf');
    // The editor takes the height the page gives it a moment after the page has made room.
    await page.waitForTimeout(500);
    const screen = page.viewportSize()!;
    for (const part of ['.a-top', '.tabbar', '.a-tool__body']) await expect(page.locator(part).first()).toBeHidden();
    const frameBox = (await page.locator('iframe.toolframe__frame').boundingBox())!;
    expect(frameBox.y).toBeLessThanOrEqual(1);
    expect(Math.abs(frameBox.height - screen.height)).toBeLessThanOrEqual(4);
    const top = (await frame.locator('.pp__top').boundingBox())!;
    const bars = (await frame.locator('.pp__bars').boundingBox())!;
    expect(top.y).toBeLessThanOrEqual(4);
    expect(bars.y + bars.height).toBeGreaterThanOrEqual(screen.height - 8);
    expect(bars.y + bars.height).toBeLessThanOrEqual(screen.height + 1);
    await expect(frame.getByRole('button', { name: 'Close the editor' })).toBeVisible();
    await expect(frame.locator('.pp__name')).toHaveText('Edit');
    await expect(saveButton(frame)).toHaveText('Save');
    await expect(labels(frame)).toHaveText(['Text', 'Picture', 'White out', 'Add', 'Remove', 'Clear']);
    await expect(opt(frame, 'kind-text')).toHaveAttribute('aria-pressed', 'true');
    await expect(slim(frame)).toBeHidden();
    // Nothing of the computer's screen is drawn: no file name, no line of help, no second Save.
    for (const old of ['.editname', '.editkinds', '.edithint', '.edititems', '.editstatus', '.editactions', '.lockline']) await expect(frame.locator(old).first()).toBeHidden();
    // The page is as large as the room between the bars allows: as wide as the screen, or as tall as the room.
    const stage = (await frame.locator('.editstage').boundingBox())!;
    const room = bars.y - (top.y + top.height);
    expect(stage.width > screen.width * 0.9 || stage.height > room * 0.8).toBe(true);
    expect(stage.y).toBeGreaterThanOrEqual(top.y + top.height - 1);
    expect(stage.y + stage.height).toBeLessThanOrEqual(bars.y + 1);
    // Which page, with the page before and after, is on the page's corner.
    await expect(frame.locator('.pp__pager .editpager__where')).toHaveText('Page 1 of 3');
    const pager = (await frame.locator('.pp__pager').boundingBox())!;
    expect(pager.y + pager.height).toBeLessThanOrEqual(bars.y + 1);
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.editpager__where')).toHaveText('Page 2 of 3');
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(await frame.locator('html').evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
    expect(problems.list).toEqual([]);
  });

  test('two fingers zoom into the page and draw nothing; one finger still draws; the button shows the whole page again', async ({ page }) => {
    const frame = await openEditor(page, 'redact-pdf');
    await fingers(frame, [
      [[0.45, 0.45], [0.44, 0.44], [0.3, 0.3]],
      [[0.55, 0.55], [0.7, 0.7]],
    ]);
    const zoomButton = frame.locator('.pp__mid .studio__zoomfit');
    await expect(zoomButton).toBeVisible();
    await expect(zoomButton).toHaveText(/^\d+%$/);
    await expect(boxes(frame)).toHaveCount(0);
    await zoomButton.click();
    await expect(zoomButton).toBeHidden();
    await drawBox(frame, 0.05, 0.05, 0.6, 0.12);
    await expect(boxes(frame)).toHaveCount(1);
    await expect(slim(frame)).toHaveText('1 part covered on 1 page.');
  });

  test('Redact PDF: the shapes are in the bar, one press saves, and the result says the covered parts were removed', async ({ page }) => {
    const frame = await openEditor(page, 'redact-pdf');
    await expect(frame.locator('.pp__name')).toHaveText('Redact');
    await expect(labels(frame)).toHaveText(['Rectangle', 'Oval', 'Add', 'Remove', 'Clear']);
    await expect(opt(frame, 'remove')).toBeDisabled();
    // Nothing is covered: Save says what to do, and saves nothing.
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('Drag a finger across the part to black out.');
    expect(downloads).toBe(0);
    await opt(frame, 'oval').click();
    await expect(opt(frame, 'oval')).toHaveAttribute('aria-pressed', 'true');
    await drawBox(frame, 0.02, 0.02, 0.5, 0.15);
    await expect(frame.locator('.boxlayer__box.is-oval')).toHaveCount(1);
    const network = watchNetwork(page);
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-redacted.pdf');
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['', 'ALPHA page 2', 'ALPHA page 3']);
    expect(network.requests).toEqual([]);
    await expect(frame.getByText('Your PDF is saved')).toBeVisible();
    await expect(frame.locator('.redactdone')).toContainText('1 part on 1 page was removed from the file itself');
    await expect(frame.locator('.redactdone')).toContainText('opened again and checked');
    // Saved: the page is back, and the file can be had again.
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    const again = await saved(page, () => frame.getByRole('button', { name: 'Download again' }).click());
    expect(again.name).toBe('alpha-redacted.pdf');
  });

  test('pressed before the file is made, Save prepares it and the result offers Download; nothing is saved without a tap', async ({ page }) => {
    const frame = await openEditor(page, 'redact-pdf');
    let downloads = 0;
    page.on('download', () => downloads++);
    await drawBox(frame, 0.05, 0.05, 0.6, 0.12);
    // The file is made a moment after the last change. Save is pressed before that.
    await expect(saveButton(frame)).toHaveAttribute('data-ready', 'false');
    await saveButton(frame).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    expect(downloads).toBe(0);
    await expect(page.locator('html')).toHaveClass(/is-editing/);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download', exact: true }).click());
    expect(inspectPdf(file.path).pages[0].text).toBe('');
    expect(downloads).toBe(1);
  });

  test('Back: with nothing changed it closes at once; with a change it asks in the bar first; the menu has another PDF', async ({ page }) => {
    const frame = await openEditor(page, 'edit-pdf');
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.pp__view img[src]')).toBeVisible();
    await opt(frame, 'kind-white').click();
    await drawBox(frame, 0.1, 0.1, 0.4, 0.2);
    await expect(frame.locator('.boxlayer__box.is-white')).toHaveCount(1);
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(labels(frame)).toHaveText(['Close', 'Keep editing']);
    await expect(slim(frame)).toHaveText('Changes you have not saved are lost. Your original files are not changed.');
    await opt(frame, 'keep').click();
    await expect(labels(frame)).toHaveText(['Text', 'Picture', 'White out', 'Add', 'Remove', 'Clear']);
    await expect(frame.locator('.boxlayer__box.is-white')).toHaveCount(1);
    await frame.locator('.studio__menubtn').click();
    await expect(frame.getByRole('menuitem')).toHaveText(['Choose another PDF']);
    await frame.getByRole('menuitem', { name: 'Choose another PDF' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
  });

  test('Edit PDF: the size and colour of a chosen text are the slim line, and Remove and Clear work from the bar', async ({ page }) => {
    const frame = await openEditor(page, 'edit-pdf');
    await expect(opt(frame, 'remove')).toBeDisabled();
    await tap(frame, 0.2, 0.4);
    await expect(frame.locator('.boxlayer__box.is-text')).toHaveCount(1);
    await frame.getByLabel('Your text').fill('Asha Rao');
    // The slim line holds the three sizes and the three colours, and nothing else.
    await expect(slim(frame).getByRole('group', { name: 'Size of the letters' })).toBeVisible();
    await expect(slim(frame).getByRole('group', { name: 'Colour of the letters' })).toBeVisible();
    await slim(frame).getByRole('button', { name: 'Large' }).click();
    await expect(slim(frame).getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true');
    await opt(frame, 'add').click();
    await expect(boxes(frame)).toHaveCount(2);
    await opt(frame, 'remove').click();
    await expect(boxes(frame)).toHaveCount(1);
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-edited.pdf');
    expect(inspectPdf(file.path).pages[0].text).toBe('ALPHA page 1 Asha Rao');
    await frame.getByRole('button', { name: 'Change what was added' }).click();
    await expect(boxes(frame)).toHaveCount(1);
    await opt(frame, 'clear').click();
    await expect(boxes(frame)).toHaveCount(0);
    await expect(slim(frame)).toBeHidden();
  });

  test('Sign PDF: Draw shows the pad over the page, Use puts the signature in the middle, and it is in the saved PDF there in its own shape', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'sign-pdf');
    await expect(frame.locator('.pp__name')).toHaveText('Sign');
    await expect(labels(frame)).toHaveText(['Draw', 'Type', 'Photo', 'Every page', 'Add', 'Remove']);
    await expect(opt(frame, 'add')).toBeDisabled();
    // No signature yet: Save says what to do first.
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('Make your signature first: Draw, Type or Photo.');
    await opt(frame, 'draw').click();
    await expect(frame.locator('.pp__over .signpad__canvas')).toBeVisible();
    await expect(labels(frame)).toHaveText(['Back', 'Black', 'Blue', 'Clear', 'Use']);
    await expect(opt(frame, 'use')).toBeDisabled();
    // The pad takes the page's place: the page is out of sight while the signature is drawn.
    await expect(frame.locator('.pp__view')).toBeHidden();
    await opt(frame, 'ink-blue').click();
    await draw(frame);
    await expect(opt(frame, 'use')).toBeEnabled();
    await expect(opt(frame, 'use')).toHaveClass(/is-primary/);
    await opt(frame, 'clear').click();
    await expect(opt(frame, 'use')).toBeDisabled();
    await draw(frame);
    const network = watchNetwork(page);
    await opt(frame, 'use').click();
    await expect(frame.locator('.pp__view')).toBeVisible();
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    await expect(slim(frame)).toHaveText('Your signature is on 1 page.');
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-signed.pdf');
    const report = inspectPdf(file.path);
    expect(report.pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
    expect(report.pages.map((p) => p.pictures)).toEqual([1, 0, 0]);
    const ink = colourOnPage(file.path, 0);
    expect(ink.count).toBeGreaterThan(200);
    expect(Math.abs(ink.x + ink.w / 2 - 0.5)).toBeLessThan(0.03);
    expect(Math.abs(ink.y + ink.h / 2 - 0.5)).toBeLessThan(0.03);
    const shape = (ink.h * ink.pageHeight) / (ink.w * ink.pageWidth);
    expect(Math.abs(shape - INK_SHAPE) / INK_SHAPE).toBeLessThan(0.08);
    await expect(frame.getByText('Your signed PDF is saved')).toBeVisible();
    await expect(frame.locator('.editdone')).toContainText('Your signature was placed on 1 page.');
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('Sign PDF: a typed name is the slim line, and a tap puts the signature where the finger was', async ({ page }) => {
    const frame = await openEditor(page, 'sign-pdf');
    await opt(frame, 'type').click();
    await expect(labels(frame)).toHaveText(['Back', 'Black', 'Blue', 'Handwriting', 'Slanted', 'Use']);
    await expect(opt(frame, 'use')).toBeDisabled();
    await opt(frame, 'ink-blue').click();
    await slim(frame).getByLabel('Your name').fill('Alex Morgan');
    await expect(opt(frame, 'use')).toBeEnabled();
    // The name is drawn over the page as it will be placed: it has blue dots in it.
    const blue = await frame.locator('.pp__over .signpreview').evaluate((canvas) => {
      const c = canvas as HTMLCanvasElement;
      const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128 && data[i + 2] > data[i] + 60) n++;
      return n;
    });
    expect(blue).toBeGreaterThan(100);
    await opt(frame, 'hand-italic').click();
    await expect(opt(frame, 'hand-italic')).toHaveAttribute('aria-pressed', 'true');
    await opt(frame, 'use').click();
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    // The one in the middle is taken off, and a tap puts it lower on the left.
    await opt(frame, 'remove').click();
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(0);
    await expect(slim(frame)).toHaveText('Tap the page where your signature goes.');
    await tap(frame, 0.3, 0.8);
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    const file = await save(page, frame);
    const ink = colourOnPage(file.path, 0);
    expect(ink.count).toBeGreaterThan(100);
    expect(Math.abs(ink.x + ink.w / 2 - 0.3)).toBeLessThan(0.04);
    expect(Math.abs(ink.y + ink.h / 2 - 0.8)).toBeLessThan(0.03);
    expect(inspectPdf(file.path).pages[0].pictures).toBe(1);
  });

  test('Sign PDF: a photo is used the moment it is chosen, Every page puts it on all pages, and the signature stays for the next PDF', async ({ page }) => {
    const frame = await openEditor(page, 'sign-pdf');
    // The second file box of the screen is the photo chooser.
    await opt(frame, 'photo').click();
    await chooseFiles(frame, ['notes.txt'], 1);
    await expect(frame.locator('.notice-error')).toContainText('"notes.txt" is not a picture this tool takes');
    await chooseFiles(frame, ['quadrants.png'], 1);
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    await expect(frame.locator('.notice-error')).toHaveCount(0);
    await opt(frame, 'every').click();
    await expect(slim(frame)).toHaveText('Your signature is on 3 pages.');
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.editpager__where')).toHaveText('Page 2 of 3');
    await expect(frame.locator('.boxlayer__box.is-signature')).toHaveCount(1);
    await frame.locator('.boxlayer__box.is-signature').focus();
    await opt(frame, 'remove').click();
    await expect(slim(frame)).toHaveText('Your signature is on 2 pages.');
    const file = await save(page, frame);
    expect(inspectPdf(file.path).pages.map((p) => p.pictures)).toEqual([1, 0, 1]);
    const [first, third] = [colourOnPage(file.path, 0), colourOnPage(file.path, 2)];
    for (const key of ['x', 'y', 'w', 'h'] as const) expect(Math.abs(first[key] - third[key]), key).toBeLessThan(0.005);
    // The next PDF opens on its page with the same signature ready to place.
    await frame.getByRole('button', { name: 'Sign another PDF' }).click();
    await chooseFiles(frame, ['bravo.pdf']);
    await expect(frame.locator('.pp__view img[src]')).toBeVisible();
    await expect(opt(frame, 'add')).toBeEnabled();
    await expect(slim(frame)).toHaveText('Tap the page where your signature goes.');
    await tap(frame, 0.4, 0.4);
    const next = await save(page, frame);
    expect(next.name).toBe('bravo-signed.pdf');
    expect(inspectPdf(next.path).pages.map((p) => p.pictures)).toEqual([1, 0]);
  });

  test('Watermark PDF: the words are the slim line, each choice opens in the bar, and the words are on every saved page', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'watermark-pdf');
    await expect(frame.locator('.pp__name')).toHaveText('Watermark');
    await expect(labels(frame)).toHaveText(['Place', 'Slant', 'Size', 'Colour', 'Strength', 'Ideas']);
    const words = slim(frame).locator('#mark-words');
    await expect(words).toBeVisible();
    await expect(slim(frame).locator('label')).toHaveText('Words');
    // Without words there is nothing to add: Save brings the words field to attention and saves nothing.
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(words).toBeFocused();
    expect(downloads).toBe(0);
    await words.fill('CONFIDENTIAL');
    await opt(frame, 'colour').click();
    await expect(labels(frame)).toHaveText(['Back', 'Grey', 'Red', 'Blue']);
    await opt(frame, 'colour-red').click();
    await expect(opt(frame, 'colour-red')).toHaveAttribute('aria-pressed', 'true');
    await opt(frame, 'back').click();
    await opt(frame, 'strength').click();
    await expect(labels(frame)).toHaveText(['Back', 'Faint', 'Medium', 'Strong']);
    await opt(frame, 'strength-strong').click();
    await opt(frame, 'back').click();
    await shown(frame, 'CONFIDENTIAL');
    const network = watchNetwork(page);
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-watermarked.pdf');
    const report = inspectPdf(file.path);
    for (const [i, p] of report.pages.entries()) {
      expect(p.text.replace(/\s+/g, ''), `page ${i + 1}`).toContain(`ALPHApage${i + 1}`);
      expect(p.text, `page ${i + 1}`).toContain('CONFIDENTIAL');
      const mark = colourOnPage(file.path, i);
      expect(mark.count, `page ${i + 1} has the red words`).toBeGreaterThan(1000);
      expect(Math.abs(mark.x + mark.w / 2 - 0.5), `page ${i + 1} across`).toBeLessThan(0.03);
      expect(Math.abs(mark.y + mark.h / 2 - 0.5), `page ${i + 1} down`).toBeLessThan(0.03);
    }
    await expect(frame.getByText('Your watermarked PDF is saved')).toBeVisible();
    await expect(frame.locator('.editdone')).toContainText('The words are on all 3 pages.');
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('Watermark PDF: flat at the top from the bar, a suggested word, the pager, and words in another writing system as a picture', async ({ page }) => {
    const frame = await openEditor(page, 'watermark-pdf');
    await opt(frame, 'words').click();
    await expect(labels(frame)).toHaveText(['Back', 'Copy', 'Draft', 'Confidential']);
    await opt(frame, 'idea-draft').click();
    await expect(slim(frame).locator('#mark-words')).toHaveValue('Draft');
    await opt(frame, 'back').click();
    for (const [group, choice] of [['colour', 'colour-red'], ['strength', 'strength-strong'], ['angle', 'angle-flat'], ['position', 'position-top'], ['size', 'size-medium']]) {
      await opt(frame, group).click();
      await opt(frame, choice).click();
      await expect(opt(frame, choice)).toHaveAttribute('aria-pressed', 'true');
      await opt(frame, 'back').click();
    }
    await shown(frame, 'Draft');
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.editpager__where')).toHaveText('Page 2 of 3');
    await shown(frame, 'Draft', 2);
    const top = colourOnPage((await save(page, frame)).path, 0);
    expect(top.y + top.h / 2).toBeLessThan(0.15);
    expect(top.w * top.pageWidth).toBeGreaterThan(top.h * top.pageHeight * 2.5);
    await frame.getByRole('button', { name: 'Change the watermark' }).click();
    await slim(frame).locator('#mark-words').fill('गोपनीय');
    await save(page, frame);
    await expect(frame.locator('.editdone')).toContainText('The words were added as a picture of them');
  });

  test('the words under the icons, the name on top and Save fit in every language, in every tool', async ({ page }) => {
    test.setTimeout(240_000);
    const tools: [string, string[]][] = [
      ['edit-pdf', ['add']],
      ['redact-pdf', ['add']],
      ['sign-pdf', ['type', 'back', 'draw']],
      ['watermark-pdf', ['position', 'back', 'angle', 'back', 'size', 'back', 'colour', 'back', 'strength', 'back', 'words']],
    ];
    for (const lang of ['', 'es/', 'fr/', 'hi/', 'ru/', 'ja/']) {
      for (const [id, taps] of tools) {
        const frame = await openTool(page, `${lang}${id}`);
        await chooseFiles(frame, ['alpha.pdf']);
        await expect(frame.locator('.ppage')).toBeVisible();
        await expect(frame.locator('.pp__view img[src]')).toBeVisible();
        for (const next of [null, ...taps]) {
          if (next) await opt(frame, next).click();
          const what = `${lang || 'en/'}${id}${next ? `, after ${next}` : ''}`;
          const cut = await frame.locator('.pp__bars .studio__optlabel, .pp__bars .studio__slimlabel, .pp__name').evaluateAll((all) =>
            all.filter((l) => l.getClientRects().length && l.scrollWidth > (l.classList.contains('studio__optlabel') ? l.parentElement!.clientWidth : l.clientWidth) + 1).map((l) => l.textContent),
          );
          expect(cut, what).toEqual([]);
          // A word under an icon takes two lines at most.
          const tall = await frame.locator('.pp__bars .studio__optlabel').evaluateAll((all) => all.filter((l) => l.getClientRects().length && l.getBoundingClientRect().height > parseFloat(getComputedStyle(l).lineHeight) * 2 + 1).map((l) => l.textContent));
          expect(tall, what).toEqual([]);
          const saveBox = (await saveButton(frame).boundingBox())!;
          expect(saveBox.x + saveBox.width, what).toBeLessThanOrEqual(page.viewportSize()!.width);
        }
      }
    }
  });
});

test('on a computer the one-page PDF tools are as before: no phone editor', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The computer layout.');
  for (const [id, shownPart] of [['edit-pdf', '.editkinds'], ['redact-pdf', '.redacthint'], ['watermark-pdf', '.markchoices']]) {
    const frame = await openTool(page, id);
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator(shownPart), id).toBeVisible();
    await expect(frame.locator('.pp__top'), id).toHaveCount(0);
    await expect(frame.locator('.ppage'), id).toHaveCount(0);
    await expect(page.locator('html'), id).not.toHaveClass(/is-editing/);
  }
});
