// SPDX-License-Identifier: AGPL-3.0-or-later
// Resize Image and Compress Image (packages/tool-sdk/src/imagetool.ts). On a phone the same jobs are done through the
// phone editor (docs/DESIGN.md): the setting is its slim line, and Save shows the ways to save. The sizes are read from
// the page's own rows, which keep up to date behind the editor.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import { chooseFiles, downloadAllPictures, downloadPicture, fixture, inspectImage, openTool, readZip, saved, typeNumber, unpack, watchNetwork, watchProblems } from './helpers';

/** True once the phone editor shows (a phone, with pictures). */
const onPhone = (frame: FrameLocator) => frame.locator('.pe').isVisible();
/** The longest side, or the percent: typed in the page, or in the phone editor's slim line. */
async function setNumber(frame: FrameLocator, label: string, value: number) {
  if (await onPhone(frame)) await typeNumber(frame.locator('#pe-number'), value);
  else await typeNumber(frame.getByLabel(label), value);
}
/** The Compress slider: the page's, or the phone editor's. */
const slider = async (frame: FrameLocator) => ((await onPhone(frame)) ? frame.locator('#pe-step') : frame.getByLabel('Compress how much?'));
/** Downloads one picture by the name it is saved as: its row's button, or, on a phone, one press on Save for that picture. */
const downloadOne = downloadPicture;
/** Downloads all as one ZIP: the page's button, or All in the phone's Save bar. */
const downloadAll = downloadAllPictures;

test.describe('Resize Image', () => {
  test('makes pictures fit the longest side that was set, and never larger', async ({ page }, testInfo) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'resize-image');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
    // The test pictures are 640 by 400 and 300 by 500, both under the 1920 the tool starts with.
    await expect(frame.locator('.pictotal .picnote')).toContainText('already this size or smaller');
    await expect(frame.locator('.picrow', { hasText: 'photo-wide.jpg' })).toContainText('Keep your original: this one is no better.');
    await expect(frame.getByRole('button', { name: /^Download/ })).toHaveCount(0);
    // On a phone Save is off for a picture that would be no better.
    if (await onPhone(frame)) await expect(frame.locator('.pe__save')).toBeDisabled();

    await setNumber(frame, 'Longest side, in dots', 320);
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('2 pictures');
    const wide = frame.locator('.picrow', { hasText: 'photo-wide.jpg' });
    await expect(wide).toContainText('640 × 400');
    await expect(wide).toContainText('→ 320 × 200');
    await expect(frame.locator('.picrow', { hasText: 'photo-tall.png' })).toContainText('→ 192 × 320');

    const one = await downloadOne(page, frame, 'photo-wide-320x200.jpg');
    expect(one.name).toBe('photo-wide-320x200.jpg');
    expect(inspectImage(one.path)).toMatchObject({ width: 320, height: 200, jpeg: true });

    const zip = await downloadAll(page, frame);
    expect(zip.name).toBe('resized-pictures.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['photo-wide-320x200.jpg', 'photo-tall-192x320.png']);
    expect(inspectImage(unpack(testInfo, entries[1]))).toMatchObject({ width: 192, height: 320, png: true });
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('by percent gives half the width and half the height, and a phone photo comes out upright without its hidden details', async ({ page }) => {
    const frame = await openTool(page, 'resize-image');
    await chooseFiles(frame, ['photo-phone.jpg']);
    if (await onPhone(frame)) await frame.locator('.studio__opt[data-opt="percent"]').click();
    else await frame.getByRole('button', { name: 'By percent' }).click();
    await setNumber(frame, 'Percent of the original size', 50);
    const row = frame.locator('.picrow');
    // With one picture, its size is the total at the top of the settings, right above the slider.
    const saving = frame.locator('.pictotal .sizeline__saved');
    // The test photo is stored 480 by 640 with a note that it is turned. Upright, it is 640 by 480.
    await expect(row).toContainText('640 × 480');
    await expect(row).toContainText('→ 320 × 240');
    const file = await downloadOne(page, frame, 'photo-phone-320x240.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 320, height: 240, jpeg: true });
    const text = readFileSync(file.path).toString('latin1');
    for (const secret of ['Acme', '2026:11:03']) expect(text, secret).not.toContain(secret);
  });

  test('a file that is not a picture is refused in plain words', async ({ page }) => {
    const frame = await openTool(page, 'resize-image');
    await chooseFiles(frame, ['order.json']);
    await expect(frame.locator('.notice')).toContainText('"order.json" is not a picture this tool takes');
  });
});

test.describe('Compress Image', () => {
  test('a stronger step gives a smaller file with the same number of dots, and the saving shown is the real one', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'compress-image');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['photo-wide.jpg']);
    const row = frame.locator('.picrow');
    // With one picture, its size is the total at the top of the settings, right above the slider.
    const saving = frame.locator('.pictotal .sizeline__saved');
    await expect(row).toContainText('photo-wide.jpg');
    const step = await slider(frame);
    await expect(step).toHaveValue('50');
    await step.fill('20');
    await expect(step).toHaveAttribute('aria-valuetext', '20 of 100. High quality.');
    await expect(row.locator('img')).toHaveCount(1);
    // The test picture is already stored at middling quality, so a copy at high quality may be no smaller.
    // Two points further right both shrink it, and the one further right shrinks it more.
    await step.fill('75');
    await expect(step).toHaveAttribute('aria-valuetext', /Lower quality/);
    await expect(saving).toHaveText(/^\d+% smaller$/);
    const gentler = Number((await saving.innerText()).replace(/\D/g, ''));

    await step.fill('100');
    await expect(frame.locator('#pic-step-text')).toContainText('Smallest file');
    await expect(saving).toHaveText(/^\d+% smaller$/);
    await expect(async () => {
      const shown = Number((await saving.innerText()).replace(/\D/g, ''));
      const file = await downloadOne(page, frame, 'photo-wide-small.jpg');
      if (await onPhone(frame)) await frame.locator('.studio__opt[data-opt="save-back"]').click();
      const before = statSync(fixture('photo-wide.jpg')).size;
      const after = statSync(file.path).size;
      expect(Math.round((1 - after / before) * 100)).toBe(shown);
      expect(inspectImage(file.path)).toMatchObject({ width: 640, height: 400, jpeg: true });
      expect(shown).toBeGreaterThan(gentler);
    }).toPass();
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('the sizes follow the slider while it moves, without the rows going blank', async ({ page }) => {
    const frame = await openTool(page, 'compress-image');
    await chooseFiles(frame, ['photo-wide.jpg']);
    const row = frame.locator('.picrow');
    // With one picture, its size is the total at the top of the settings, right above the slider.
    const saving = frame.locator('.pictotal .sizeline__saved');
    await expect(saving).toHaveText(/^\d+% smaller$/);
    const percent = async () => Number((await saving.innerText()).replace(/\D/g, ''));
    const middle = await percent();
    // Moved as a drag moves it, in small steps, never let go.
    const step = await slider(frame);
    for (const value of [60, 70, 80, 90]) {
      await step.evaluate((el: HTMLInputElement, v) => {
        el.value = String(v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
      // The row keeps showing a size the whole time.
      await expect(saving).toHaveText(/^\d+% smaller$/);
      // ...and never goes blank: the last size stays, paler, with the ring beside it, until the new one is known.
      await expect(frame.locator('.pictotal .sizeline__new')).toHaveText(/[KM]B$/);
    }
    await expect(async () => expect(await percent()).toBeGreaterThan(middle)).toPass();
  });

  test('several pictures are saved as one ZIP, and a PNG becomes a JPG', async ({ page }) => {
    const frame = await openTool(page, 'compress-image');
    await chooseFiles(frame, ['photo-phone.jpg', 'photo-tall.png']);
    await expect(frame.locator('.picrow')).toHaveCount(2);
    await (await slider(frame)).fill('100');
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('2 pictures');
    const zip = await downloadAll(page, frame);
    expect(zip.name).toBe('smaller-pictures.zip');
    expect(readZip(zip.path).map((e) => e.name)).toEqual(['photo-phone-small.jpg', 'photo-tall-small.jpg']);
  });
});
