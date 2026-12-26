// SPDX-License-Identifier: AGPL-3.0-or-later
// Image Studio on a phone (docs/DESIGN.md): once a picture is open, the editor fills the screen, dark, with a bar on top,
// the picture, and one row of tools at the bottom. A tool's options are a second bar just above that row, and at most one
// slim line above them holds the one slider, number or few words that option needs.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, openTool, saved, watchNetwork, watchProblems, inspectImage } from './helpers';

const toolButton = (frame: FrameLocator, id: string) => frame.locator(`.studio__tool[data-tool="${id}"]`);
const opts = (frame: FrameLocator) => frame.locator('.studio__opts');
const slim = (frame: FrameLocator) => frame.locator('.studio__slim');
const opt = (frame: FrameLocator, id: string) => frame.locator(`.studio__opt[data-opt="${id}"]`);

async function openEditor(page: Page, files = ['scene.png']) {
  const frame = await openTool(page, 'image-studio');
  await chooseFiles(frame, files);
  await expect(frame.locator('.studio__stage')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/is-editing/);
  // The editor takes the height the page gives it a moment after the page has made room.
  await page.waitForTimeout(700);
  return frame;
}

/** A plain photo of 5000 by 3400 dots, larger than a phone can edit (17 million dots), drawn in the page as a JPG. */
async function largePhoto(page: Page) {
  const b64 = await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 5000;
    c.height = 3400;
    const g = c.getContext('2d')!;
    g.fillStyle = '#7aa6c2';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#e9dcc4';
    g.fillRect(1200, 1400, 1800, 1200);
    const blob = (await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', 0.6)))!;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(text);
  });
  return { name: 'large.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') };
}

/** One press on Save, once the file it saves is made (Save carries data-ready then): it saves at once. */
async function saveNow(page: Page, frame: FrameLocator) {
  await expect(frame.locator('.studio__savetop')).toHaveAttribute('data-ready', 'true');
  return saved(page, () => frame.locator('.studio__savetop').click());
}

/** Fingers on the picture, as fractions of it: each finger is a list of points. Events are made inside the page. */
async function fingers(frame: FrameLocator, paths: [number, number][][]) {
  await frame.locator('.studio__stage').evaluate((stage, all) => {
    const r = stage.getBoundingClientRect();
    const at = ([fx, fy]: [number, number]) => ({ x: r.left + r.width * fx, y: r.top + r.height * fy });
    const fire = (type: string, id: number, p: { x: number; y: number }) => {
      const target = document.elementFromPoint(p.x, p.y) ?? stage;
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 40 + id, pointerType: 'touch', isPrimary: id === 0, button: 0, clientX: p.x, clientY: p.y }));
    };
    // The first finger lands and moves a little before the second comes, as real fingers do.
    fire('pointerdown', 0, at(all[0][0]));
    fire('pointermove', 0, at(all[0][1]));
    for (let id = 1; id < all.length; id++) fire('pointerdown', id, at(all[id][0]));
    for (let step = 1; step < all[0].length; step++) all.forEach((path, id) => fire('pointermove', id, at(path[Math.min(step, path.length - 1)])));
    all.forEach((path, id) => fire('pointerup', id, at(path[path.length - 1])));
  }, paths);
}

test.describe('Image Studio on a phone', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
  });

  test('a picture opens the editor over the whole screen: the bar on top, the row of tools at the bottom, nothing of the site', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page);
    const screen = page.viewportSize()!;
    for (const part of ['.a-top', '.tabbar', '.a-tool__body', '.fsbar']) await expect(page.locator(part).first()).toBeHidden();
    const frameBox = (await page.locator('iframe.toolframe__frame').boundingBox())!;
    expect(frameBox.y).toBeLessThanOrEqual(1);
    expect(Math.abs(frameBox.height - screen.height)).toBeLessThanOrEqual(4);
    const bar = (await frame.locator('.studio__bar').boundingBox())!;
    const row = (await frame.locator('.studio__tools').boundingBox())!;
    expect(bar.y).toBeLessThanOrEqual(4);
    expect(row.y + row.height).toBeGreaterThanOrEqual(screen.height - 4);
    expect(row.y + row.height).toBeLessThanOrEqual(screen.height + 1);
    // Back and Save on top; the panel starts closed, so the picture has all the room.
    await expect(frame.getByRole('button', { name: 'Close the editor' })).toBeVisible();
    await expect(frame.locator('.studio__savetop')).toBeVisible();
    // No tool is open, so the picture has all the room: no second bar, no slim line, no panel.
    await expect(opts(frame)).toBeHidden();
    await expect(slim(frame)).toBeHidden();
    await expect(frame.locator('.studio__panel')).toBeHidden();
    // The page under it does not scroll.
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(problems.list).toEqual([]);
  });

  test('the row of tools scrolls sideways, a tap shows the tool\'s bar above it, and a second tap hides it', async ({ page }) => {
    const frame = await openEditor(page);
    const list = frame.locator('.studio__toollist');
    expect(await list.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await toolButton(frame, 'convert').scrollIntoViewIfNeeded();
    await expect(toolButton(frame, 'convert')).toBeInViewport();
    const stage = frame.locator('.studio__stage');
    const full = (await stage.boundingBox())!;

    await toolButton(frame, 'adjust').click();
    await expect(opts(frame)).toBeVisible();
    await expect(opts(frame)).toHaveAttribute('role', 'toolbar');
    await expect(toolButton(frame, 'adjust')).toHaveAttribute('aria-pressed', 'true');
    // The bar sits just above the row, the picture above both, and no panel of words comes with it.
    const row = (await frame.locator('.studio__tools').boundingBox())!;
    const bar = (await opts(frame).boundingBox())!;
    expect(bar.y + bar.height).toBeLessThanOrEqual(row.y + 1);
    expect(bar.height).toBeLessThan(110);
    await expect.poll(async () => { const b = (await stage.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(bar.y + 1);
    await expect(frame.locator('.studio__panel')).toBeHidden();
    await expect(slim(frame)).toBeHidden();

    // A second tap on the open tool hides its bar and its line, and the picture has the room again.
    await opt(frame, 'brightness').click();
    await expect(slim(frame)).toBeVisible();
    await toolButton(frame, 'adjust').click();
    await expect(opts(frame)).toBeHidden();
    await expect(slim(frame)).toBeHidden();
    await expect(toolButton(frame, 'adjust')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await stage.boundingBox())!.height).toBeGreaterThanOrEqual(full.height - 1);
  });

  test('each tool has its own bar, and the slim line only where an option needs one', async ({ page }) => {
    const frame = await openEditor(page);
    const expected: [string, string[], boolean][] = [
      ['crop', ['Apply crop', 'Free', '1:1', '4:3'], false],
      ['rotate', ['Turn left', 'Turn right', 'Mirror', 'Upside down', 'Straighten'], false],
      ['adjust', ['Brightness', 'Contrast', 'Colour', 'Warmth', 'Looks'], false],
      ['hide', ['Faces', 'Black out', 'Blur', 'Pixels', 'Rectangle', 'Oval'], false],
      ['resize', ['By size', 'By percent', 'More'], true],
      ['convert', ['JPG', 'PNG', 'WebP'], false],
    ];
    for (const [id, labels, line] of expected) {
      await toolButton(frame, id).click();
      await expect(opts(frame)).toBeVisible();
      const shown = await opts(frame).locator('.studio__optlabel').allInnerTexts();
      for (const label of labels) expect(shown, `${id}: ${label}`).toContain(label);
      // Crop holds only the frame's shapes and Apply: turning is Rotate's.
      if (id === 'crop') for (const gone of ['Turn left', 'Turn right', 'Mirror', 'Upside down', 'Straighten']) expect(shown, `crop: no ${gone}`).not.toContain(gone);
      if (line) await expect(slim(frame), `${id}: the slim line`).toBeVisible();
      else await expect(slim(frame), `${id}: no slim line`).toBeHidden();
      await toolButton(frame, id).click();
    }
    // Compress has one setting, so it has no bar: only the slim line, with the quality and the new file's size.
    await toolButton(frame, 'compress').click();
    await expect(opts(frame)).toBeHidden();
    await expect(slim(frame)).toBeVisible();
    await expect(slim(frame).getByRole('slider', { name: 'Quality' })).toBeVisible();
    await expect(slim(frame)).toContainText(/\d+(\.\d+)? (KB|MB)/);
    // Resize's line: the number, its unit, and the size it makes.
    await toolButton(frame, 'resize').click();
    await expect(slim(frame).locator('input[type=number]')).toBeVisible();
    await expect(slim(frame)).toContainText(/\d+ × \d+/);
    await opt(frame, 'more').click();
    await expect(opt(frame, 'more-back')).toBeVisible();
    await expect(opts(frame).locator('.studio__opt[data-opt^="tpl-"]').first()).toBeVisible();
  });

  test('Adjust shows one slider at a time; a dot marks a changed one, and a tap on its value puts it back', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'adjust').click();
    await opt(frame, 'brightness').click();
    await expect(opt(frame, 'brightness')).toHaveAttribute('aria-pressed', 'true');
    await expect(slim(frame).locator('input[type=range]')).toHaveCount(1);
    await expect(slim(frame).getByRole('slider', { name: 'Brightness' })).toBeVisible();
    await slim(frame).getByRole('slider', { name: 'Brightness' }).fill('30');
    await expect(slim(frame).locator('.studio__slimvalue')).toHaveText('+30');
    await expect(opt(frame, 'brightness')).toHaveClass(/has-change/);
    await expect(toolButton(frame, 'adjust').locator('.studio__dot')).toBeVisible();
    // Another entry swaps the one slider; the first keeps its dot.
    await opt(frame, 'contrast').click();
    await expect(slim(frame).locator('input[type=range]')).toHaveCount(1);
    await expect(slim(frame).getByRole('slider', { name: 'Contrast' })).toBeVisible();
    await expect(opt(frame, 'brightness')).toHaveClass(/has-change/);
    await opt(frame, 'brightness').click();
    await slim(frame).getByRole('button', { name: /Put Brightness back to 0/ }).click();
    await expect(slim(frame).locator('.studio__slimvalue')).toHaveText('0');
    await expect(opt(frame, 'brightness')).not.toHaveClass(/has-change/);
  });

  test('Looks swaps the bar to the looks, with Back first, and no slim line', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'adjust').click();
    await opt(frame, 'looks').click();
    await expect(opts(frame).locator('.studio__opt').first()).toHaveAttribute('data-opt', 'looks-back');
    await expect(slim(frame)).toBeHidden();
    await expect(opt(frame, 'brightness')).toHaveCount(0);
    await opts(frame).getByRole('button', { name: 'Warmer', exact: true }).click();
    await expect(opts(frame).getByRole('button', { name: 'Warmer', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await opt(frame, 'looks-back').click();
    await expect(opt(frame, 'brightness')).toBeVisible();
  });

  test('the bar moves its focus with the arrow keys', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'convert').click();
    const buttons = opts(frame).locator('.studio__opt');
    await buttons.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(buttons.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(buttons.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(buttons.first()).toBeFocused();
  });

  test('Start over is in the menu behind the three dots, and can be undone', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'rotate').click();
    await opt(frame, 'right').click();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    await expect(frame.locator('.studio__startover')).toBeHidden();
    const menu = frame.getByRole('button', { name: 'More' });
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await frame.getByRole('menuitem', { name: 'Start over' }).click();
    await expect(frame.locator('.studio__size')).toHaveText('1200 × 800 dots');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await frame.getByRole('button', { name: 'Undo' }).click();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    // Escape closes the menu.
    await menu.click();
    await page.keyboard.press('Escape');
    await expect(frame.getByRole('menu')).toBeHidden();
  });

  test('the row of tools: Rotate is its own tool after Crop, and the tool to cover parts is called Blur', async ({ page }) => {
    const frame = await openEditor(page);
    const ids = await frame.locator('.studio__tool:visible').evaluateAll((tools) => tools.map((t) => (t as HTMLElement).dataset.tool));
    expect(ids.slice(0, 4)).toEqual(['crop', 'rotate', 'adjust', 'hide']);
    for (const [id, name] of [['crop', 'Crop'], ['rotate', 'Rotate'], ['adjust', 'Adjust'], ['hide', 'Blur']]) await expect(toolButton(frame, id)).toContainText(name);
    await expect(toolButton(frame, 'hide')).not.toContainText('Hide');
    // Straighten keeps its slim line, in Rotate.
    await toolButton(frame, 'rotate').click();
    await opt(frame, 'straighten').click();
    await expect(slim(frame).getByRole('slider', { name: 'Straighten' })).toBeVisible();
    // Blur is the way to cover chosen at the start.
    await toolButton(frame, 'hide').click();
    await expect(opt(frame, 'style-blur')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a tool with a change in the picture shows a dot', async ({ page }) => {
    const frame = await openEditor(page);
    const dot = (id: string) => toolButton(frame, id).locator('.studio__dot');
    await expect(dot('rotate')).toBeHidden();
    await toolButton(frame, 'rotate').click();
    await frame.getByRole('button', { name: 'Turn right' }).click();
    await expect(dot('rotate')).toBeVisible();
    // A turn is Rotate's change, not Crop's.
    await expect(dot('crop')).toBeHidden();
    await expect(dot('adjust')).toBeHidden();
    await frame.getByRole('button', { name: 'Undo' }).click();
    await expect(dot('rotate')).toBeHidden();
  });

  test('Back asks before losing changes; Close leaves the editor and the site comes back', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'rotate').click();
    await frame.getByRole('button', { name: 'Turn right' }).click();
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(slim(frame)).toContainText('Changes you have not saved are lost.');
    await frame.getByRole('button', { name: 'Keep editing' }).click();
    await expect(opts(frame)).toBeHidden();
    await expect(slim(frame)).toBeHidden();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await frame.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    await expect(frame.getByRole('button', { name: 'Choose pictures' })).toBeVisible();
    await expect(page.locator('.a-top')).toBeVisible();
    // With nothing changed, Back closes at once.
    await chooseFiles(frame, ['scene.png']);
    await expect(page.locator('html')).toHaveClass(/is-editing/);
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
  });

  test("the phone's own Back returns to the page, with the picture still open", async ({ page }) => {
    const frame = await openEditor(page);
    await page.goBack();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    await expect(page).toHaveURL(/\/image-studio\/$/);
    await expect(frame.locator('.studio__stage')).toBeVisible();
    await expect(page.locator('.a-top')).toBeVisible();
  });

  test('one press on Save saves the file at once, then the Save bar offers it again, Share, and the kinds', async ({ page }) => {
    const frame = await openEditor(page);
    const network = watchNetwork(page);
    // The picture is a PNG: one press saves it as a PNG, with the settings as they are.
    const first = await saveNow(page, frame);
    expect(first.name).toBe('scene-edited.png');
    await expect(opts(frame)).toBeVisible();
    await expect(opt(frame, 'download')).toHaveText('Download again');
    await expect(slim(frame)).toContainText('scene-edited.png');
    await opts(frame).getByRole('button', { name: 'JPG', exact: true }).click();
    await expect(slim(frame)).toContainText('scene-edited.jpg');
    const again = await saved(page, () => opt(frame, 'download').click());
    expect(again.name).toBe('scene-edited.jpg');
    expect(network.requests).toEqual([]);
  });

  test('pressed before the file is made, Save says Preparing, then offers a bright Download, and one more tap saves', async ({ page }) => {
    const frame = await openEditor(page);
    await expect(frame.locator('.studio__savetop')).toHaveAttribute('data-ready', 'true');
    // The browser writes files slowly from now on, as a slow phone does.
    await frame.locator('body').evaluate(() => {
      const write = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, ...args: Parameters<HTMLCanvasElement['toBlob']>) {
        setTimeout(() => write.apply(this, args), 2500);
      };
    });
    await toolButton(frame, 'rotate').click();
    await opt(frame, 'right').click();
    let downloads = 0;
    page.on('download', () => downloads++);
    await frame.locator('.studio__savetop').click();
    await expect(slim(frame)).toContainText('Preparing…');
    await expect(opt(frame, 'download')).toBeDisabled();
    // Once made, Download is the bright one to tap. Nothing was saved behind the person's back.
    await expect(opt(frame, 'download')).toBeEnabled({ timeout: 15_000 });
    await expect(opt(frame, 'download')).toHaveClass(/is-primary/);
    expect(downloads).toBe(0);
    const file = await saved(page, () => opt(frame, 'download').click());
    expect(file.name).toBe('scene-edited.png');
    expect(inspectImage(file.path)).toMatchObject({ width: 800, height: 1200, png: true });
    await expect(opt(frame, 'download')).toHaveText('Download again');
    await expect(opt(frame, 'download')).not.toHaveClass(/is-primary/);
  });

  test('Save is never marked ready for a file that no longer matches the picture, even while one is being made', async ({ page }) => {
    const frame = await openEditor(page);
    const save = frame.locator('.studio__savetop');
    await expect(save).toHaveAttribute('data-ready', 'true');
    // The browser writes files slowly from now on, so a file is still being made when the picture changes again.
    await frame.locator('body').evaluate(() => {
      const write = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, ...args: Parameters<HTMLCanvasElement['toBlob']>) {
        setTimeout(() => write.apply(this, args), 2500);
      };
    });
    await toolButton(frame, 'rotate').click();
    await opt(frame, 'right').click();
    // The mark goes in the same moment as the change.
    await expect(save).not.toHaveAttribute('data-ready', 'true', { timeout: 100 });
    // The file for one turn is being made (it starts 0.7 s after the change) when the second turn comes.
    await page.waitForTimeout(1200);
    await opt(frame, 'right').click();
    await expect(save).not.toHaveAttribute('data-ready', 'true', { timeout: 100 });
    // The file for one turn is done by now; it is not marked ready, as it is out of date.
    await page.waitForTimeout(2600);
    await expect(save).not.toHaveAttribute('data-ready', 'true', { timeout: 100 });
    // Then the file for both turns: one press saves it, the right way round.
    await expect(save).toHaveAttribute('data-ready', 'true', { timeout: 15_000 });
    const file = await saved(page, () => save.click());
    expect(inspectImage(file.path)).toMatchObject({ width: 1200, height: 800, png: true });
  });

  test('after Compress, one press on Save saves the smaller JPG that Compress shows', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'compress').click();
    await expect(slim(frame).locator('.studio__slimvalue')).toContainText(/[KM]B/);
    const file = await saveNow(page, frame);
    expect(file.name).toBe('scene-edited.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 1200, height: 800, jpeg: true });
  });

  test('Save at the top right shows the ways to save, and Download saves it', async ({ page }) => {
    const frame = await openEditor(page);
    const network = watchNetwork(page);
    await saveNow(page, frame);
    await expect(opts(frame)).toBeVisible();
    await expect(opt(frame, 'download')).toBeVisible();
    await opts(frame).getByRole('button', { name: 'PNG', exact: true }).click();
    await expect(slim(frame)).toContainText('scene-edited.png');
    await expect(opt(frame, 'download')).toBeEnabled();
    const file = await saved(page, () => opt(frame, 'download').click());
    expect(file.name).toBe('scene-edited.png');
    expect(network.requests).toEqual([]);
  });

  test('several pictures: a counter over the picture, the one before and after, and all of them behind the counter', async ({ page }) => {
    const frame = await openEditor(page, ['scene.png', 'photo-tall.png', 'photo-wide.jpg']);
    await expect(frame.locator('.studio__count')).toHaveText('1 of 3');
    await frame.getByRole('button', { name: 'The picture after' }).click();
    await expect(frame.locator('.studio__count')).toHaveText('2 of 3');
    await expect(frame.locator('.studio__size')).toHaveText('300 × 500 dots');
    await frame.getByRole('button', { name: 'The picture before' }).click();
    await expect(frame.locator('.studio__count')).toHaveText('1 of 3');
    await frame.locator('.studio__count').click();
    await expect(opts(frame)).toHaveAttribute('aria-label', 'Your pictures');
    const pick = frame.getByRole('button', { name: 'Edit photo-wide.jpg' });
    // The bar is drawn again while it shows (the file is made in the background): a picture stays the same element,
    // and a finger on it lands on its button, so a tap during a redraw is never lost.
    const picture = await pick.locator('img').elementHandle();
    await page.waitForTimeout(1200);
    expect(await pick.locator('img').evaluate((img, before) => img === before, picture)).toBe(true);
    expect(await pick.evaluate((b) => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 3) === b; })).toBe(true);
    await pick.click();
    await expect(frame.locator('.studio__count')).toHaveText('3 of 3');
    await expect(opts(frame)).toBeHidden();
  });

  test('two fingers zoom into the picture while Hide is open, and one finger still draws a box on the zoomed picture', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'hide').click();
    await expect(frame.locator('.boxlayer')).toBeVisible();
    // Two fingers spread apart over the middle of the picture.
    await fingers(frame, [
      [[0.45, 0.45], [0.44, 0.44], [0.4, 0.4], [0.3, 0.3]],
      [[0.55, 0.55], [0.6, 0.6], [0.7, 0.7]],
    ]);
    const zoomButton = frame.locator('.studio__zoomfit');
    await expect(zoomButton).toBeVisible();
    expect(Number((await zoomButton.innerText()).replace(/\D/g, ''))).toBeGreaterThan(150);
    // What the first finger had started is not a box.
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    // One finger on the zoomed picture draws a box, inside the part on the screen.
    const view = (await frame.locator('.studio__view').boundingBox())!;
    const stage = (await frame.locator('.studio__stage').boundingBox())!;
    const fx = (x: number) => (x - stage.x) / stage.width;
    const fy = (y: number) => (y - stage.y) / stage.height;
    const cx = view.x + view.width / 2;
    const cy = view.y + view.height / 2;
    await fingers(frame, [[[fx(cx - 40), fy(cy - 30)], [fx(cx), fy(cy)], [fx(cx + 40), fy(cy + 30)]]]);
    await expect(frame.locator('.boxlayer__box')).toHaveCount(1);
    // The box is where the finger drew it: on the screen, inside the view.
    const box = (await frame.locator('.boxlayer__box').boundingBox())!;
    expect(Math.abs(box.x - (cx - 40))).toBeLessThanOrEqual(6);
    expect(Math.abs(box.width - 80)).toBeLessThanOrEqual(8);
    await zoomButton.click();
    await expect(zoomButton).toBeHidden();
    await expect(frame.locator('.boxlayer__box')).toHaveCount(1);
  });

  test('zoomed in with no panel open, one finger moves the picture', async ({ page }) => {
    const frame = await openEditor(page);
    await fingers(frame, [
      [[0.45, 0.45], [0.44, 0.44], [0.35, 0.35]],
      [[0.55, 0.55], [0.65, 0.65]],
    ]);
    await expect(frame.locator('.studio__zoomfit')).toBeVisible();
    const before = (await frame.locator('.studio__stage').boundingBox())!;
    await fingers(frame, [[[0.5, 0.5], [0.48, 0.5], [0.4, 0.5]]]);
    const after = (await frame.locator('.studio__stage').boundingBox())!;
    expect(after.x).toBeLessThan(before.x - 5);
  });

  test('Hide: the chosen box has a red X at its top right; a tap removes that box and Undo brings it back', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'hide').click();
    await opt(frame, 'add').click();
    await opt(frame, 'add').click();
    const boxes = frame.locator('.boxlayer__box');
    await expect(boxes).toHaveCount(2);
    // Only the chosen box shows its X, and it takes a finger.
    const x = frame.getByRole('button', { name: 'Remove this box' });
    await expect(x).toHaveCount(1);
    await expect(x).toBeVisible();
    const box = (await boxes.nth(1).boundingBox())!;
    const spot = (await x.boundingBox())!;
    expect(spot.x + spot.width / 2).toBeGreaterThan(box.x + box.width - 4);
    expect(spot.y + spot.height / 2).toBeLessThan(box.y + 4);
    const tapArea = await x.evaluate((b) => b.getBoundingClientRect().width - parseFloat(getComputedStyle(b, '::after').top) * 2);
    expect(tapArea).toBeGreaterThanOrEqual(44);
    await x.click();
    await expect(boxes).toHaveCount(1);
    await frame.getByRole('button', { name: 'Undo' }).click();
    await expect(boxes).toHaveCount(2);
  });

  test('Hide: at the edge of the picture the X is inside the box, and zoomed in it keeps its size', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'hide').click();
    // A box drawn into the top right corner of the picture.
    await fingers(frame, [[[0.7, 0.02], [0.85, 0.1], [0.999, 0.2]]]);
    const x = frame.getByRole('button', { name: 'Remove this box' });
    await expect(x).toBeVisible();
    const stage = (await frame.locator('.studio__stage').boundingBox())!;
    const spot = (await x.boundingBox())!;
    expect(spot.x + spot.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
    expect(spot.y).toBeGreaterThanOrEqual(stage.y - 1);
    const before = spot.width;
    await fingers(frame, [
      [[0.45, 0.55], [0.44, 0.56], [0.35, 0.65]],
      [[0.55, 0.65], [0.65, 0.75]],
    ]);
    await expect(frame.locator('.studio__zoomfit')).toBeVisible();
    const after = (await x.boundingBox())!.width;
    expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
  });

  test('a very large photo: no notice and no line on the editor; the size it is saved at is on the Save line', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await frame.locator('input[type=file]').first().setInputFiles(await largePhoto(page));
    await expect(frame.locator('.studio__stage')).toBeVisible({ timeout: 30_000 });
    // Smaller than the photo's 5000 × 3400: it is edited at the size a phone can draw.
    await expect(frame.locator('.studio__size')).toHaveText(/^\d+ × \d+ dots$/);
    expect(Number((await frame.locator('.studio__size').innerText()).split(' ')[0])).toBeLessThan(5000);
    await expect(frame.locator('.studio__notes .notice')).toHaveCount(0);
    await expect(frame.locator('.studio__slim')).toBeHidden();
    await saveNow(page, frame);
    await expect(slim(frame)).toContainText(/\d+ × \d+/);
  });

  test('Blur: on a small oval the resize handle and the red X sit on its curve, outside it and close to it', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'hide').click();
    await opt(frame, 'oval').click();
    await fingers(frame, [[[0.45, 0.45], [0.48, 0.48], [0.52, 0.53]]]);
    const oval = frame.locator('.boxlayer__box.is-oval');
    await expect(oval).toHaveCount(1);
    const box = (await oval.boundingBox())!;
    // Where the oval's edge is nearest each corner: a point on it, at 45 degrees.
    const edge = (sx: number, sy: number) => ({ x: box.x + box.width / 2 + sx * (box.width / 2) * Math.SQRT1_2, y: box.y + box.height / 2 + sy * (box.height / 2) * Math.SQRT1_2 });
    const inside = (r: { x: number; y: number; width: number; height: number }, p: { x: number; y: number }) => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height;
    expect(inside((await oval.locator('.boxlayer__handle').boundingBox())!, edge(1, 1))).toBe(false);
    expect(inside((await frame.getByRole('button', { name: 'Remove this box' }).boundingBox())!, edge(1, -1))).toBe(false);
    // Close, so they never look detached: the handle's top-left corner and the X's bottom-left corner are on the curve.
    const handle = (await oval.locator('.boxlayer__handle').boundingBox())!;
    const x = (await frame.getByRole('button', { name: 'Remove this box' }).boundingBox())!;
    const near = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
    expect(near({ x: handle.x, y: handle.y }, edge(1, 1))).toBeLessThan(6);
    expect(near({ x: x.x, y: x.y + x.height }, edge(1, -1))).toBeLessThan(6);
  });

  test('Blur: the resize handle shows four arrows and touches the box at its bottom-right corner', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'hide').click();
    await opt(frame, 'add').click();
    const box = frame.locator('.boxlayer__box').first();
    const r = (await box.boundingBox())!;
    const handle = box.locator('.boxlayer__handle');
    await expect(handle.locator('svg')).toHaveCount(1);
    const hb = (await handle.boundingBox())!;
    expect(Math.abs(hb.x - (r.x + r.width))).toBeLessThan(4);
    expect(Math.abs(hb.y - (r.y + r.height))).toBeLessThan(4);
    expect(hb.width).toBeGreaterThanOrEqual(22);
  });

  test('Blur: only the chosen box shows its resize button and its X; a tap on another box chooses it', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'hide').click();
    await opt(frame, 'add').click();
    await opt(frame, 'add').click();
    const boxes = frame.locator('.boxlayer__box');
    await expect(boxes).toHaveCount(2);
    // The box added last is the chosen one.
    await expect(boxes.nth(1).locator('.boxlayer__handle')).toBeVisible();
    await expect(boxes.nth(0).locator('.boxlayer__handle')).toBeHidden();
    // The X of the box not chosen is not shown, so it is not offered to a screen reader either.
    await expect(frame.getByRole('button', { name: 'Remove this box' })).toHaveCount(1);
    await expect(boxes.nth(1).getByRole('button', { name: 'Remove this box' })).toBeVisible();
    await expect(boxes.nth(0).locator('.boxlayer__remove')).toBeHidden();
    // The second box starts a little lower, over most of the first: the first is tapped near its top left.
    await boxes.nth(0).click({ position: { x: 12, y: 4 } });
    await expect(boxes.nth(0).locator('.boxlayer__handle')).toBeVisible();
    await expect(boxes.nth(1).locator('.boxlayer__handle')).toBeHidden();
  });

  test('every control takes a finger, and the editor passes the accessibility scan', async ({ page }) => {
    const frame = await openEditor(page, ['scene.png', 'photo-tall.png']);
    await toolButton(frame, 'hide').click();
    await opt(frame, 'add').click();
    await toolButton(frame, 'adjust').click();
    await opt(frame, 'brightness').click();
    const small = await frame.locator('.studio__editor').evaluate((editor) =>
      [...editor.querySelectorAll<HTMLElement>('button, input[type=range], select')]
        // The grabber and the small crosses on the pictures are drawn small and catch a larger area around them.
        .filter((b) => b.offsetParent && !b.matches('.studio__remove'))
        .map((b) => {
          // The area that takes the tap can be larger than what is drawn (a box's red X).
          const after = getComputedStyle(b, '::after');
          const grow = after.content !== 'none' && after.position === 'absolute' ? -parseFloat(after.top || '0') * 2 : 0;
          return { name: b.getAttribute('aria-label') || b.textContent!.trim(), w: b.getBoundingClientRect().width + grow, h: b.getBoundingClientRect().height + grow };
        })
        .filter((b) => Math.min(b.w, b.h) < 43.5 && !(b.h >= 43.5 && b.w >= 30)),
    );
    expect(small).toEqual([]);
    // No word under an icon is cut: each fits its button.
    const cut = await opts(frame).locator('.studio__optlabel').evaluateAll((labels) => labels.filter((l) => l.scrollWidth > l.parentElement!.clientWidth + 1).map((l) => l.textContent));
    expect(cut).toEqual([]);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help} e.g. ${v.nodes[0].target.join(' ')}`)).toEqual([]);
  });
});

test.describe('Image Studio on a phone, finding faces the first time', () => {
  // No offline copy, and the finder's files come slowly, so its download can be seen.
  test.use({ serviceWorkers: 'block' });
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
  });

  test('the first tap on Faces shows the download in the slim line, then a short answer that opens to the whole of it', async ({ page }) => {
    await page.route('**/_ondemand/**', async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
    const frame = await openEditor(page, ['faces.png']);
    await toolButton(frame, 'hide').click();
    await expect(slim(frame)).toBeHidden();
    await opt(frame, 'faces').click();
    await expect(slim(frame)).toBeVisible();
    await expect(slim(frame)).toContainText(/Starting the face finder|Getting the face finder ready/);
    const answer = slim(frame).locator('.facefind__brief');
    await expect(answer).toBeVisible({ timeout: 90_000 });
    await expect(answer).toContainText('Check for any it missed.');
    await expect(answer).toHaveAttribute('aria-expanded', 'false');
    // The full guidance, that it can miss faces, is one tap away.
    await answer.click();
    await expect(answer).toHaveAttribute('aria-expanded', 'true');
    await expect(answer).toContainText(/miss/);
    // Only one line: the bar of Hide's options is still there under it.
    await expect(opts(frame)).toBeVisible();
  });
});

test.describe('Image Studio in a narrow desktop window, with a mouse', () => {
  test.use({ viewport: { width: 900, height: 700 } });
  test('one click on Save saves the file, as in an installed app window', async ({ page, isMobile }) => {
    test.skip(isMobile, 'A computer.');
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    await expect(frame.locator('.studio__savetop')).toBeVisible();
    // The picture has finished opening, so the editor's layout has settled before the click.
    await expect(frame.locator('.studio__size')).toHaveText('1200 × 800 dots');
    await frame.locator('.studio__tool[data-tool="compress"]').click();
    await expect(frame.locator('.studio__tool[data-tool="compress"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(frame.locator('.studio__slim .studio__slimvalue')).toContainText(/[KM]B/);
    const file = await saveNow(page, frame);
    expect(file.name).toBe('scene-edited.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 1200, height: 800, jpeg: true });
  });
});

test('on a computer the editor stays in the page, beside the site', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A computer.');
  const frame = await openTool(page, 'image-studio');
  await chooseFiles(frame, ['scene.png']);
  await expect(frame.locator('.studio__stage')).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/is-editing/);
  await expect(page.locator('.a-top')).toBeVisible();
  await expect(frame.locator('.studio__savetop')).toBeHidden();
});

test('on a computer a very large picture keeps its notice above the editor', async ({ page, isMobile, browserName }) => {
  test.skip(isMobile, 'A computer.');
  // The test tool cannot hand a file made in the test to the sealed frame in Firefox (docs/TESTING.md).
  test.skip(browserName === 'firefox', 'A file made in the test cannot be chosen in Firefox.');
  const frame = await openTool(page, 'image-studio');
  await frame.locator('input[type=file]').first().setInputFiles(await largePhoto(page));
  await expect(frame.locator('.studio__notes .notice')).toContainText('This picture is very large. It is edited and saved at', { timeout: 30_000 });
});

test('on a computer the chosen box has the red X too, Tab reaches it, and Delete still removes a box', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A computer.');
  const frame = await openTool(page, 'image-studio');
  await chooseFiles(frame, ['scene.png']);
  await frame.locator('.studio__tool[data-tool="hide"]').click();
  await frame.getByRole('button', { name: 'Add a box' }).click();
  await frame.getByRole('button', { name: 'Add a box' }).click();
  const boxes = frame.locator('.boxlayer__box');
  await expect(boxes).toHaveCount(2);
  await boxes.nth(1).focus();
  await page.keyboard.press('Tab');
  await expect(frame.getByRole('button', { name: 'Remove this box' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(boxes).toHaveCount(1);
  await boxes.first().focus();
  await page.keyboard.press('Delete');
  await expect(boxes).toHaveCount(0);
});

test('on a computer Ctrl and the wheel zoom into the picture, and the button over it shows the whole picture again', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A computer.');
  const frame = await openTool(page, 'image-studio');
  await chooseFiles(frame, ['scene.png']);
  await expect(frame.locator('.studio__stage')).toBeVisible();
  await frame.locator('.studio__view').evaluate((el) => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  });
  const zoomButton = frame.locator('.studio__zoomfit');
  await expect(zoomButton).toBeVisible();
  await zoomButton.click();
  await expect(zoomButton).toBeHidden();
});
