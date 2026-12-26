// SPDX-License-Identifier: AGPL-3.0-or-later
// Resize Image with a size from the list: a frame of that shape over one picture, and the part in the
// frame saved at exactly that size, or smaller when it has fewer dots. The test picture is 3000 by 3000
// dots in four plain colours (red top left, green top right, blue bottom left, yellow bottom right),
// so the colour of the result shows which part was kept. On a phone the frame is in the phone editor, its size slider
// in the slim line, and Save shows the ways to save (docs/DESIGN.md).
import { expect, test, type FrameLocator } from '@playwright/test';
import { chooseFiles, inspectImage, openTool, readPixels, saved, watchNetwork, watchProblems } from './helpers';

const RED = [230, 30, 30];
const YELLOW = [240, 220, 30];

/** Downloads the framed part: the page's Download, or, on a phone, one press on Save once its file is made. */
async function download(frame: FrameLocator) {
  if (await frame.locator('.pe').isVisible()) {
    await expect(frame.locator('.pe__save')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    await frame.locator('.pe__save').click();
  } else await frame.getByRole('button', { name: 'Download', exact: true }).click();
}

/** Expects every listed dot of a saved picture to be close to one colour. */
function expectColour(path: string, colour: number[], points: [number, number][]) {
  const px = readPixels(path);
  for (const [x, y] of points) {
    const at = (y * px.width + x) * px.n;
    const got = [px.data[at], px.data[at + 1], px.data[at + 2]];
    for (let i = 0; i < 3; i++) expect(Math.abs(got[i] - colour[i]), `dot ${x},${y} is ${got} not ${colour}`).toBeLessThan(12);
  }
}

/** Drags the frame as a finger does, from its middle by a fraction of the picture. Made inside the page (see drawBox in helpers.ts). */
async function dragFrame(frame: FrameLocator, fx: number, fy: number) {
  await frame.locator('.cropframe__box').evaluate((box, [dx, dy]) => {
    const stage = box.parentElement!.getBoundingClientRect();
    const own = box.getBoundingClientRect();
    const x0 = own.left + own.width / 2;
    const y0 = own.top + own.height / 2;
    const fire = (type: string, x: number, y: number) => box.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
    fire('pointerdown', x0, y0);
    fire('pointermove', x0 + (stage.width * dx) / 2, y0 + (stage.height * dy) / 2);
    fire('pointermove', x0 + stage.width * dx, y0 + stage.height * dy);
    fire('pointerup', x0 + stage.width * dx, y0 + stage.height * dy);
  }, [fx, fy]);
}

test.describe('Resize Image, a size from the list', () => {
  test('moved with the keyboard, the framed part is saved at exactly the chosen size', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'resize-image');
    const network = watchNetwork(page);
    await frame.getByLabel('Choose a size').selectOption('instagram-square');
    await chooseFiles(frame, ['quadrants.png']);
    const status = frame.locator('.pictemplate .picstatus');
    const size = frame.locator('.pictemplate .sizeline__extra');
    // The largest square fills the picture, so all four colours are in it.
    await expect(size).toHaveText('1080 × 1080');

    await frame.getByLabel('Frame size').fill('40');
    const box = frame.locator('.cropframe__box');
    for (let i = 0; i < 10; i++) {
      await box.press('Shift+ArrowLeft');
      await box.press('Shift+ArrowUp');
    }
    // A frame of 1200 by 1200 dots in the top left corner: all red.
    await expect(size).toHaveText('1080 × 1080');
    const file = await saved(page, () => download(frame));
    expect(file.name).toBe('quadrants-instagram-square-1080x1080.png');
    expect(inspectImage(file.path)).toMatchObject({ width: 1080, height: 1080, png: true });
    expectColour(file.path, RED, [[0, 0], [1079, 0], [0, 1079], [540, 540], [1079, 1079]]);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('dragged with a finger, a screen size keeps its shape and the part the frame was moved to', async ({ page }) => {
    const frame = await openTool(page, 'resize-image');
    await frame.getByLabel('Choose a size').selectOption('hd');
    await chooseFiles(frame, ['quadrants.png']);
    const status = frame.locator('.pictemplate .picstatus');
    const size = frame.locator('.pictemplate .sizeline__extra');
    await expect(size).toHaveText('1280 × 720');
    // Half the largest 16:9 frame is 1500 by 844 dots. Dragged far down and right, it stops at the corner: all yellow.
    await frame.getByLabel('Frame size').fill('50');
    await dragFrame(frame, 1, 1);
    await expect(size).toHaveText('1280 × 720');
    const file = await saved(page, () => download(frame));
    expect(file.name).toBe('quadrants-hd-1280x720.png');
    expect(inspectImage(file.path)).toMatchObject({ width: 1280, height: 720 });
    expectColour(file.path, YELLOW, [[0, 0], [1279, 0], [0, 719], [640, 360], [1279, 719]]);
  });

  test('a part with too few dots is said plainly and saved at the size it has, and Custom takes the picture back', async ({ page }) => {
    const frame = await openTool(page, 'resize-image');
    await frame.getByLabel('Choose a size').selectOption('instagram-square');
    await chooseFiles(frame, ['quadrants.png']);
    const status = frame.locator('.pictemplate .picstatus');
    const size = frame.locator('.pictemplate .sizeline__extra');
    await expect(size).toHaveText('1080 × 1080');
    await frame.getByLabel('Frame size').fill('20');
    await expect(status).toHaveText('The part in the frame has 600 × 600 dots, fewer than the 1080 × 1080 this size asks for. It will be saved at 600 × 600, because a picture is never made larger.');
    const file = await saved(page, () => download(frame));
    expect(file.name).toBe('quadrants-instagram-square-600x600.png');
    expect(inspectImage(file.path)).toMatchObject({ width: 600, height: 600 });

    // Back to Custom: the list on a computer, the bar's first option on a phone.
    if (await frame.locator('.pe').isVisible()) {
      await frame.locator('.studio__opt[data-opt="save-back"]').click();
      await frame.locator('.studio__opt[data-opt="custom"]').click();
    } else await frame.getByLabel('Choose a size').selectOption('custom');
    await expect(frame.locator('.picrow', { hasText: 'quadrants.png' })).toContainText('3000 × 3000');
    await expect(frame.locator('.cropframe')).toBeHidden();
  });
});
