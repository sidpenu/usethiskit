// SPDX-License-Identifier: AGPL-3.0-or-later
// One press on Save saves, in the phone editor of the single-job picture tools (packages/tool-sdk/src/phoneeditor.ts,
// docs/DESIGN.md). When the file is already made, the press saves it at once, and the Save bar then shows Download
// again and the rest. When it is not made yet, nothing is saved after a wait (a phone may not count that as the
// press): the bar says "Preparing…", then offers Download, drawn bright, so one more tap saves.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, inspectImage, openTool, phoneSave, saved, typeNumber } from './helpers';

const opt = (frame: FrameLocator, id: string) => frame.locator(`.studio__opt[data-opt="${id}"]`);
const slim = (frame: FrameLocator) => frame.locator('.pe__slim');

/** Crop Image with a square frame on the phone photo: 480 by 480 (it is stored turned, with a note). */
async function squareCrop(page: Page) {
  const frame = await openTool(page, 'crop-image');
  await chooseFiles(frame, ['photo-phone.jpg']);
  await expect(frame.locator('.pe')).toBeVisible();
  await frame.locator('.pe__opts').getByRole('button', { name: '1:1', exact: true }).click();
  return frame;
}

/** After the press: the Save bar, its Download now "Download again", and the file's name in the line. */
async function savedBar(frame: FrameLocator, name: string) {
  await expect(opt(frame, 'download')).toHaveText('Download again');
  await expect(opt(frame, 'download')).not.toHaveClass(/is-primary/);
  await expect(slim(frame)).toContainText(name);
}

test.describe('The picture tools on a phone: one press on Save saves', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
  });

  test('Resize Image: the picture shown, at the size set', async ({ page }) => {
    const frame = await openTool(page, 'resize-image');
    await chooseFiles(frame, ['photo-wide.jpg']);
    await typeNumber(frame.locator('#pe-number'), 320);
    const file = await phoneSave(page, frame);
    expect(file.name).toBe('photo-wide-320x200.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 320, height: 200, jpeg: true });
    await savedBar(frame, 'photo-wide-320x200.jpg');
  });

  test('Crop Image: the part in the frame', async ({ page }) => {
    const frame = await squareCrop(page);
    const file = await phoneSave(page, frame);
    expect(file.name).toBe('photo-phone-cropped.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 480, height: 480, jpeg: true });
    await savedBar(frame, 'photo-phone-cropped.jpg');
  });

  test('Blur Image: the picture with its box covered', async ({ page }) => {
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['secret-shot.png']);
    await opt(frame, 'add').click();
    const file = await phoneSave(page, frame);
    expect(file.name).toBe('secret-shot-hidden.png');
    await savedBar(frame, 'secret-shot-hidden.png');
  });

  test('Remove Photo Location: the cleaned copy', async ({ page }) => {
    const frame = await openTool(page, 'remove-photo-location');
    await chooseFiles(frame, ['photo-phone.jpg']);
    const file = await phoneSave(page, frame);
    expect(file.name).toBe('photo-phone-clean.jpg');
    await savedBar(frame, 'photo-phone-clean.jpg');
  });

  test('pressed before the file is made, Save says Preparing, then offers a bright Download, and one more tap saves', async ({ page }) => {
    const frame = await openTool(page, 'crop-image');
    await chooseFiles(frame, ['photo-phone.jpg']);
    await expect(frame.locator('.pe')).toBeVisible();
    // The browser writes files slowly from now on, as a slow phone does.
    await frame.locator('body').evaluate(() => {
      const write = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, ...args: Parameters<HTMLCanvasElement['toBlob']>) {
        setTimeout(() => write.apply(this, args), 2500);
      };
    });
    await frame.locator('.pe__opts').getByRole('button', { name: '1:1', exact: true }).click();
    let downloads = 0;
    page.on('download', () => downloads++);
    await frame.locator('.pe__save').click();
    await expect(slim(frame)).toContainText('Preparing…');
    await expect(opt(frame, 'download')).toBeDisabled();
    // Once made, Download is the bright one to tap. Nothing was saved behind the person's back.
    await expect(opt(frame, 'download')).toBeEnabled({ timeout: 15_000 });
    await expect(opt(frame, 'download')).toHaveClass(/is-primary/);
    expect(downloads).toBe(0);
    const file = await saved(page, () => opt(frame, 'download').click());
    expect(file.name).toBe('photo-phone-cropped.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 480, height: 480, jpeg: true });
    await savedBar(frame, 'photo-phone-cropped.jpg');
  });
});

test.describe('The picture tools in a narrow desktop window, with a mouse', () => {
  test.use({ viewport: { width: 900, height: 700 } });
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, 'A desktop window.');
  });

  test('Crop Image: the phone editor shows, and one click on Save saves', async ({ page }) => {
    const frame = await squareCrop(page);
    const file = await phoneSave(page, frame);
    expect(file.name).toBe('photo-phone-cropped.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 480, height: 480, jpeg: true });
    await savedBar(frame, 'photo-phone-cropped.jpg');
  });
});
