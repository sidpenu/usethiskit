// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { FrameLocator } from '@playwright/test';
import { chooseFiles, drawBox, fixture, inspectImage, openTool, phoneSave, readPixels, saved, watchNetwork, watchProblems } from './helpers';

/** The main button: "Hide this part" on a computer; on a phone, Save in the phone editor's top bar (docs/DESIGN.md). */
const mainButton = (frame: FrameLocator, name: string) => frame.locator('.pe__save:visible').or(frame.getByRole('button', { name }));
/** Covers the parts: the main button, which on a phone makes the file and shows the Save bar with Download. */
const hideParts = (frame: FrameLocator, name: string) => mainButton(frame, name).click();

/** "Add a box" covers this part of the 400 by 300 test picture. */
const BOX = { x: 120, y: 120, w: 160, h: 60 };
const inside = (x: number, y: number, b = BOX) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

/** A tap without a drag, made with events inside the page (the test tool cannot drag inside the sealed frame in Firefox). */
async function tap(frame: FrameLocator, fx: number, fy: number): Promise<void> {
  await frame.locator('.boxlayer').evaluate((layer, [x, y]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type: string) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
    fire('pointerdown');
    fire('pointerup');
  }, [fx, fy]);
}

test.describe('Blur Image', () => {
  test('a black box replaces the dots under it and leaves every other dot alone', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'blur-image');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['secret-shot.png']);
    // Blur is chosen when a picture opens. Black out is checked here, dot by dot.
    await expect(frame.getByRole('button', { name: 'Blur', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await frame.getByRole('button', { name: 'Black out' }).click();
    await expect(frame.locator('.hidestatus')).toContainText('Nothing is covered yet');
    await expect(mainButton(frame, 'Hide this part')).toBeDisabled();
    await frame.getByRole('button', { name: 'Add a box' }).click();
    await expect(frame.locator('.hidestatus')).toHaveText('1 part covered.');
    let file;
    // On a phone one press on Save saves the picture; on a computer the result card offers Download.
    if (await frame.locator('.pe').isVisible()) file = await phoneSave(page, frame);
    else {
      await hideParts(frame, 'Hide this part');
      await expect(frame.getByText('Your picture is ready')).toBeVisible();
      await expect(frame.locator('.hidedone__note')).toContainText('1 part was replaced in the picture itself');
      file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    }
    expect(file.name).toBe('secret-shot-hidden.png');
    const before = readPixels(fixture('secret-shot.png'));
    const after = readPixels(file.path);
    expect([after.width, after.height]).toEqual([400, 300]);
    const wrong: string[] = [];
    for (let y = 0; y < 300 && wrong.length < 5; y++) {
      for (let x = 0; x < 400 && wrong.length < 5; x++) {
        const a = [...after.data.subarray((y * 400 + x) * after.n, (y * 400 + x) * after.n + 3)];
        const b = [...before.data.subarray((y * 400 + x) * before.n, (y * 400 + x) * before.n + 3)];
        if (inside(x, y) ? a.join() !== '0,0,0' : a.join() !== b.join()) wrong.push(`${x},${y}: ${a} (was ${b})`);
      }
    }
    expect(wrong).toEqual([]);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('pixelate leaves only large squares of one colour, and warns about writing', async ({ page }) => {
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['secret-shot.png']);
    await frame.getByRole('button', { name: 'Black out' }).click();
    await frame.getByRole('button', { name: 'Add a box' }).click();
    await frame.getByRole('button', { name: 'Pixelate' }).click();
    await expect(frame.locator('.notice')).toContainText('For writing and numbers, use Black out');
    await hideParts(frame, 'Hide this part');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const after = readPixels(file.path);
    const dot = (x: number, y: number) => [...after.data.subarray((y * 400 + x) * after.n, (y * 400 + x) * after.n + 3)].join();
    // The box is 60 high, so its squares are 20 wide. Every dot of a square has the colour of its first dot.
    for (let y = BOX.y; y < BOX.y + BOX.h; y++) for (let x = BOX.x; x < BOX.x + BOX.w; x++) expect(dot(x, y), `${x},${y}`).toBe(dot(BOX.x + Math.floor((x - BOX.x) / 20) * 20, BOX.y + Math.floor((y - BOX.y) / 20) * 20));
  });

  test('a phone photo comes out upright, as a JPG, without its hidden details', async ({ page }) => {
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['photo-phone.jpg']);
    await frame.getByRole('button', { name: 'Add a box' }).click();
    await frame.getByRole('button', { name: 'Blur', exact: true }).click();
    await hideParts(frame, 'Hide this part');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('photo-phone-hidden.jpg');
    // The test photo is stored 480 by 640 with a note that it is turned. Upright, it is 640 by 480.
    expect(inspectImage(file.path)).toMatchObject({ width: 640, height: 480, jpeg: true });
    const text = readFileSync(file.path).toString('latin1');
    for (const secret of ['Acme', '2026:11:03', 'Exif']) expect(text, secret).not.toContain(secret);
  });

  test('boxes can be moved, resized and removed with the keyboard', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones have no keyboard.');
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['secret-shot.png']);
    await frame.getByRole('button', { name: 'Black out' }).click();
    await frame.getByRole('button', { name: 'Add a box' }).click();
    const box = frame.locator('.boxlayer__box').first();
    await expect(box).toBeFocused();
    // One step is 4 dots in a picture 400 wide.
    for (let i = 0; i < 30; i++) await box.press('ArrowLeft');
    for (let i = 0; i < 30; i++) await box.press('ArrowUp');
    for (let i = 0; i < 10; i++) await box.press('Shift+ArrowLeft');
    await hideParts(frame, 'Hide this part');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const after = readPixels(file.path);
    const moved = { x: 0, y: 0, w: 120, h: 60 };
    const dot = (x: number, y: number) => [...after.data.subarray((y * 400 + x) * after.n, (y * 400 + x) * after.n + 3)].join();
    expect(dot(0, 0)).toBe('0,0,0');
    expect(dot(119, 59)).toBe('0,0,0');
    expect(dot(120, 30)).not.toBe('0,0,0');
    expect(dot(30, 60)).not.toBe('0,0,0');
    expect(inside(200, 150)).toBe(true);
    expect(dot(200, 150), 'the place the box started from is not covered any more').not.toBe('0,0,0');
    void moved;

    await frame.getByRole('button', { name: 'Change the boxes' }).click();
    await frame.locator('.boxlayer__box').first().press('Delete');
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    await expect(frame.getByRole('button', { name: 'Add a box' })).toBeFocused();
  });

  test('a box can be drawn with the mouse', async ({ page, isMobile, browserName }) => {
    test.skip(isMobile, 'Mouse test.');
    test.skip(browserName === 'firefox', 'The test tool cannot finish a mouse drag inside the sealed frame in Firefox.');
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['secret-shot.png']);
    await frame.getByRole('button', { name: 'Black out' }).click();
    const layer = frame.locator('.boxlayer');
    await expect(layer).toBeVisible();
    // The page scrolls the tool into view after a picture is chosen. Wait until the picture stands still, and
    // measure it again before each action: a place measured too early would be somewhere else by the time it is used.
    const settled = async () => {
      let last = (await layer.boundingBox())!;
      for (let i = 0; i < 40; i++) {
        await page.waitForTimeout(100);
        const now = (await layer.boundingBox())!;
        if (now.x === last.x && now.y === last.y && now.width === last.width) return now;
        last = now;
      }
      return last;
    };
    let rect = await settled();
    const at = (fx: number, fy: number) => [rect.x + rect.width * fx, rect.y + rect.height * fy] as const;
    await page.mouse.move(...at(0.1, 0.1));
    await page.mouse.down();
    await page.mouse.move(...at(0.3, 0.3), { steps: 5 });
    await page.mouse.move(...at(0.5, 0.5), { steps: 5 });
    await page.mouse.up();
    await expect(frame.locator('.boxlayer__box')).toHaveCount(1);
    // A click without a drag makes no box. It is made near the top of the picture: lower down, the page's
    // floating copy of the main button can lie over the picture, and the click would press that.
    rect = await settled();
    await page.mouse.click(...at(0.85, 0.12));
    await expect(frame.locator('.boxlayer__box')).toHaveCount(1);
    await hideParts(frame, 'Hide this part');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const after = readPixels(file.path);
    const dot = (x: number, y: number) => [...after.data.subarray((y * 400 + x) * after.n, (y * 400 + x) * after.n + 3)].join();
    expect(dot(120, 90)).toBe('0,0,0');
    expect(dot(45, 35)).toBe('0,0,0');
    expect(dot(195, 145)).toBe('0,0,0');
    expect(dot(30, 20)).not.toBe('0,0,0');
    expect(dot(210, 160)).not.toBe('0,0,0');
  });

  test('an oval covers only the ellipse: its inside is black, the corners of its box are unchanged', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['secret-shot.png']);
    await frame.getByRole('button', { name: 'Black out' }).click();
    await frame.getByRole('button', { name: 'Oval' }).click();
    await expect(frame.getByRole('button', { name: 'Oval' })).toHaveAttribute('aria-pressed', 'true');
    await expect(frame.locator('.hidehint')).toContainText(/(Tap|Click) a face/);
    // From (100, 60) to (300, 240) in the 400 by 300 picture.
    await drawBox(frame, 0.25, 0.2, 0.75, 0.8);
    await expect(frame.locator('.boxlayer__box.is-oval')).toHaveCount(1);
    await hideParts(frame, 'Hide this part');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const before = readPixels(fixture('secret-shot.png'));
    const after = readPixels(file.path);
    const at = (img: typeof after, x: number, y: number) => [...img.data.subarray((y * 400 + x) * img.n, (y * 400 + x) * img.n + 3)].join();
    // The drawn box may be off by a fraction of a dot, so a margin is left on both sides of the edge.
    const e = (x: number, y: number) => ((x + 0.5 - 200) / 100) ** 2 + ((y + 0.5 - 150) / 90) ** 2;
    const wrong: string[] = [];
    let corners = 0;
    for (let y = 0; y < 300 && wrong.length < 5; y++) {
      for (let x = 0; x < 400 && wrong.length < 5; x++) {
        if (e(x, y) < 0.9 && at(after, x, y) !== '0,0,0') wrong.push(`inside ${x},${y}: ${at(after, x, y)}`);
        if (e(x, y) > 1.15) {
          if (x >= 100 && x < 300 && y >= 60 && y < 240) corners++;
          if (at(after, x, y) !== at(before, x, y)) wrong.push(`outside ${x},${y}: ${at(after, x, y)} (was ${at(before, x, y)})`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(corners, 'dots in the corners of the box were checked').toBeGreaterThan(3000);
    expect(problems.list).toEqual([]);
  });

  test('with Oval chosen, a tap puts one oval the size of a face where it was; with Rectangle, a tap puts nothing', async ({ page }) => {
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['secret-shot.png']);
    await frame.getByRole('button', { name: 'Black out' }).click();
    await tap(frame, 0.5, 0.5);
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    await frame.getByRole('button', { name: 'Oval' }).click();
    await tap(frame, 0.3, 0.4);
    await expect(frame.locator('.boxlayer__box.is-oval')).toHaveCount(1);
    await expect(frame.locator('.hidestatus')).toHaveText('1 part covered.');
    await hideParts(frame, 'Hide this part');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const after = readPixels(file.path);
    const at = (x: number, y: number) => [...after.data.subarray((y * 400 + x) * after.n, (y * 400 + x) * after.n + 3)].join();
    // The picture's shorter side is 300, so the oval is 37.5 wide and 48.75 tall, centred on (120, 120).
    expect(at(120, 120)).toBe('0,0,0');
    expect(at(120, 100)).toBe('0,0,0');
    expect(at(104, 120)).toBe('0,0,0');
    expect(at(120, 150), 'below the oval').not.toBe('0,0,0');
    expect(at(145, 120), 'right of the oval').not.toBe('0,0,0');
    expect(at(103, 97), 'the corner of its box').not.toBe('0,0,0');
  });

  test('a file that is not a picture is explained', async ({ page }) => {
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['order.json']);
    await expect(frame.locator('.notice')).toContainText('"order.json" could not be opened as a picture');
    await expect(frame.locator('.drop')).toBeVisible();
  });
});
