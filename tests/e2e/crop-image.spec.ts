// SPDX-License-Identifier: AGPL-3.0-or-later
// Crop Image: a picture in, a frame on it, and only the part in the frame out. The frame is moved the three ways
// a person can: by a corner, by choosing a shape, and with the keyboard. Saved JPG and PNG files are read back with
// a separate program, and a PNG's dots are compared with the original's, one by one.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseFiles, fixture, inspectImage, openTool, readPixels, saved, watchNetwork, watchProblems } from './helpers';

const status = (frame: FrameLocator) => frame.locator('.cropstatus');
const shape = (frame: FrameLocator, name: string) => frame.getByRole('group', { name: 'Shape of the frame' }).getByRole('button', { name, exact: true });
const crop = (frame: FrameLocator) => frame.getByRole('button', { name: 'Crop picture' });
const download = (page: Page, frame: FrameLocator) => saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
/** One dot of a saved picture, every value of it, as "r,g,b" or "r,g,b,a". */
const at = (p: ReturnType<typeof readPixels>, x: number, y: number, values = 3) => [...p.data.subarray((y * p.width + x) * p.n, (y * p.width + x) * p.n + values)].join();
const isWebp = (path: string) => {
  const head = readFileSync(path).subarray(0, 12).toString('latin1');
  return head.startsWith('RIFF') && head.endsWith('WEBP');
};
/** Safari cannot write WebP: its canvas hands back a PNG. The test build of WebKit behaves the same. */
const writesWebp = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 2;
        canvas.toBlob((blob) => resolve(blob?.type === 'image/webp'), 'image/webp');
      }),
  );

/** Drags a corner of the frame, as a finger does. Events are made inside the page (Firefox cannot drag in the frame). */
async function dragHandle(frame: FrameLocator, corner: string, toX: number, toY: number) {
  await frame.locator(`.cropbox__handle--${corner}`).evaluate((handle, [fx, fy]) => {
    const layer = handle.closest('.cropbox')!;
    const rect = layer.getBoundingClientRect();
    // Pressed exactly on the frame's corner, so the corner follows the finger to the very dot.
    const box = handle.closest('.cropbox__frame')!.getBoundingClientRect();
    const fire = (target: Element, type: string, x: number, y: number) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
    const corner = (handle as HTMLElement).dataset.corner!;
    fire(handle, 'pointerdown', corner.endsWith('e') ? box.right : box.left, corner.startsWith('s') ? box.bottom : box.top);
    fire(layer, 'pointermove', rect.left + rect.width * fx, rect.top + rect.height * fy);
    fire(layer, 'pointerup', rect.left + rect.width * fx, rect.top + rect.height * fy);
  }, [toX, toY]);
}

test.describe('Crop Image', () => {
  test('a corner dragged inward: the saved PNG is that part of the picture dot for dot, and nothing is sent', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'crop-image');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['scene.png']);
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    // It opens free, with the frame around all of it: nothing to crop yet.
    await expect(shape(frame, 'Free')).toHaveAttribute('aria-pressed', 'true');
    await expect(status(frame)).toContainText('whole picture');
    await expect(crop(frame)).toBeDisabled();
    // The top left corner to a quarter of the way in, then the bottom right corner to three quarters.
    await dragHandle(frame, 'nw', 0.25, 0.25);
    await dragHandle(frame, 'se', 0.75, 0.75);
    await expect(status(frame)).toHaveText('The part in the frame: 600 × 400.');
    await crop(frame).click();
    await expect(frame.getByText('Your cropped picture is ready')).toBeVisible();
    const file = await download(page, frame);
    expect(file.name).toBe('scene-cropped.png');
    const after = readPixels(file.path);
    const before = readPixels(fixture('scene.png'));
    expect([after.width, after.height]).toEqual([600, 400]);
    // Every dot of the saved part is the original's dot 300 to the right and 200 down.
    let different = 0;
    for (let y = 0; y < 400; y++) for (let x = 0; x < 600; x++) if (at(after, x, y) !== at(before, x + 300, y + 200)) different++;
    expect(different, 'dots that differ from the original').toBe(0);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('each shape gives the largest frame of that shape, and a square is cut from the middle', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['scene.png']);
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    // The picture is 1200 by 800.
    for (const [name, size] of [['4:5', '640 × 800'], ['3:4', '600 × 800'], ['2:3', '533 × 800'], ['9:16', '450 × 800'], ['4:3', '1067 × 800'], ['16:9', '1200 × 675'], ['1:1', '800 × 800']]) {
      await shape(frame, name).click();
      await expect(shape(frame, name)).toHaveAttribute('aria-pressed', 'true');
      await expect(status(frame)).toHaveText(`The part in the frame: ${size}.`);
      await expect(crop(frame)).toBeEnabled();
    }
    // 3:2 is the picture's own shape: the frame is around all of it, and there is nothing to cut.
    await shape(frame, '3:2').click();
    await expect(status(frame)).toContainText('whole picture');
    await expect(crop(frame)).toBeDisabled();
    await shape(frame, '1:1').click();
    // A fixed shape stays that shape when a corner is dragged, however the finger moves.
    await dragHandle(frame, 'se', 0.6, 0.9);
    const text = (await status(frame).textContent()) ?? '';
    const [w, h] = text.match(/\d+/g)!.map(Number);
    expect(w, text).toBe(h);
    await frame.getByRole('button', { name: 'Largest frame' }).click();
    await expect(status(frame)).toHaveText('The part in the frame: 800 × 800.');
    await crop(frame).click();
    const file = await download(page, frame);
    const after = readPixels(file.path);
    const before = readPixels(fixture('scene.png'));
    expect([after.width, after.height]).toEqual([800, 800]);
    for (const [x, y] of [[0, 0], [400, 300], [799, 799]]) expect(at(after, x, y), `${x},${y}`).toBe(at(before, x + 200, y));
  });

  test('the keyboard moves and resizes the frame, and the saved part is where the frame was', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['scene.png']);
    const box = frame.locator('.cropbox__frame');
    await expect(box).toBeVisible();
    await box.focus();
    // Minus makes the frame a twentieth smaller around its middle. An arrow moves it a hundredth of the picture.
    await page.keyboard.press('-');
    await expect(status(frame)).toHaveText('The part in the frame: 1143 × 762.');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await crop(frame).click();
    const file = await download(page, frame);
    const after = readPixels(file.path);
    const before = readPixels(fixture('scene.png'));
    expect([after.width, after.height]).toEqual([1143, 762]);
    // The frame started 28.6 dots in and 19 down, and moved 12 dots each way.
    for (const [x, y] of [[0, 0], [500, 300], [1142, 761]]) expect(at(after, x, y), `${x},${y}`).toBe(at(before, x + 41, y + 31));
  });

  test('a JPG stays a JPG, named for what was done, without hidden details', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['photo-phone.jpg']);
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    // Stored 480 by 640 with a note that it is turned. Upright, it is 640 by 480, and a square of it is 480 by 480.
    await shape(frame, '1:1').click();
    await expect(status(frame)).toHaveText('The part in the frame: 480 × 480.');
    await crop(frame).click();
    await expect(frame.locator('.result')).toContainText('photo-phone-cropped.jpg');
    const file = await download(page, frame);
    expect(file.name).toBe('photo-phone-cropped.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 480, height: 480, jpeg: true });
    const text = readFileSync(file.path).toString('latin1');
    expect(text.includes('Exif'), 'no Exif block').toBe(false);
    expect(text.includes('Acme'), 'no phone maker').toBe(false);
  });

  test('see-through parts of a PNG stay see-through', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['see-through.png']);
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    // 64 by 48: the left half see-through, the right half orange. The square in the middle starts 8 dots in.
    await shape(frame, '1:1').click();
    await expect(status(frame)).toHaveText('The part in the frame: 48 × 48.');
    await crop(frame).click();
    const file = await download(page, frame);
    expect(inspectImage(file.path)).toMatchObject({ width: 48, height: 48, png: true });
    const after = readPixels(file.path);
    expect(after.n).toBe(4);
    expect(after.data[(24 * 48 + 4) * 4 + 3], 'the left is see-through').toBe(0);
    expect(at(after, 40, 24, 4)).toBe(at(readPixels(fixture('see-through.png')), 48, 24, 4));
  });

  test('a WebP stays a WebP where the browser can write one, and is a PNG that says so where it cannot', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['two-tone.webp']);
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    // 64 by 48, the left half blue and the right half yellow. The right half is kept.
    await dragHandle(frame, 'nw', 0.5, 0);
    await expect(status(frame)).toHaveText('The part in the frame: 32 × 48.');
    await crop(frame).click();
    await expect(frame.getByText('Your cropped picture is ready')).toBeVisible();
    const said = frame.getByText('This browser cannot write WebP, so the picture was saved as PNG.');
    const file = await download(page, frame);
    if (await writesWebp(page)) {
      expect(file.name).toBe('two-tone-cropped.webp');
      expect(isWebp(file.path)).toBe(true);
      await expect(said).toHaveCount(0);
    } else {
      expect(file.name).toBe('two-tone-cropped.png');
      expect(inspectImage(file.path)).toMatchObject({ width: 32, height: 48, png: true });
      await expect(said).toBeVisible();
      // Only yellow is left.
      const after = readPixels(file.path);
      for (const [x, y] of [[0, 0], [16, 24], [31, 47]]) expect(at(after, x, y), `${x},${y}`).toBe('240,220,30');
    }
  });

  test('back from the result the frame is where it was, and another picture starts afresh', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['scene.png']);
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    await shape(frame, '16:9').click();
    await crop(frame).click();
    await expect(frame.locator('.result')).toContainText('1200 × 675');
    await frame.getByRole('button', { name: 'Change the crop' }).click();
    await expect(shape(frame, '16:9')).toHaveAttribute('aria-pressed', 'true');
    await expect(status(frame)).toHaveText('The part in the frame: 1200 × 675.');
    // "Whole picture" is offered once a free frame has been made smaller, and puts it back.
    await shape(frame, 'Free').click();
    await expect(frame.getByRole('button', { name: 'Whole picture' })).toBeHidden();
    await dragHandle(frame, 'se', 0.5, 0.5);
    await expect(status(frame)).toHaveText('The part in the frame: 600 × 400.');
    await frame.getByRole('button', { name: 'Whole picture' }).click();
    await expect(status(frame)).toContainText('whole picture');
    await frame.getByRole('button', { name: 'Choose another picture' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    await chooseFiles(frame, ['photo-wide.jpg']);
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    await expect(shape(frame, 'Free')).toHaveAttribute('aria-pressed', 'true');
    await expect(crop(frame)).toBeDisabled();
  });

  test('a file that is not a picture is refused in plain words', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['notes.txt']);
    await expect(frame.getByRole('alert')).toContainText('"notes.txt" could not be opened as a picture');
    await expect(frame.locator('.drop')).toBeVisible();
  });

  test('the layout: beside the picture on a computer; on a phone the picture first, the shapes in one row, one main button', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['photo-upright.jpg']);
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    const stage = (await frame.locator('.cropstage').boundingBox())!;
    const shapes = frame.locator('.cropshape');
    const first = (await shapes.first().boundingBox())!;
    const last = (await shapes.last().boundingBox())!;
    const go = (await crop(frame).boundingBox())!;
    const wide = await frame.locator('.cropeditor').evaluate(() => matchMedia('(min-width: 60rem)').matches);
    if (wide) {
      // The choices are to the right of the picture, and the button is on the screen without scrolling.
      expect(first.x).toBeGreaterThan(stage.x + stage.width);
      expect(go.y + go.height).toBeLessThan(page.viewportSize()!.height);
    } else {
      // The picture comes first and is tall: more than two fifths of the screen for an upright photo.
      expect(stage.y + stage.height).toBeLessThanOrEqual(first.y);
      expect(stage.height).toBeGreaterThan(page.viewportSize()!.height * 0.4);
      // One row of shapes, each large enough for a finger, with the button under it.
      expect(Math.abs(first.y - last.y)).toBeLessThan(2);
      expect(first.width).toBeGreaterThanOrEqual(44);
      expect(first.height).toBeGreaterThanOrEqual(44);
      expect(go.y).toBeGreaterThan(first.y + first.height);
      expect(go.width).toBeGreaterThan(stage.width * 0.8);
      // The last shape is reached by scrolling the row sideways, not the page.
      await shapes.last().scrollIntoViewIfNeeded();
      await shapes.last().click();
      await expect(shapes.last()).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  });
});
