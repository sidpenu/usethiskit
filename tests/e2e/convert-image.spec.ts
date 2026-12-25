// SPDX-License-Identifier: AGPL-3.0-or-later
// Convert Image: JPG, PNG, WebP and HEIC pictures in, and each saved as the kind chosen, at its full size.
// Saved JPG and PNG files are read back with a separate program. A saved WebP is checked by its first
// bytes and then given back to the tool, which must open it at the same size.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { copyFileSync, readFileSync } from 'node:fs';
import { chooseFiles, fixture, inspectImage, openTool, readPixels, readZip, saved, unpack, watchNetwork, watchProblems } from './helpers';

const kind = (frame: FrameLocator, word: 'JPG' | 'PNG' | 'WebP') => frame.getByRole('group', { name: 'Kind of picture to save' }).getByRole('button', { name: word, exact: true });
const download = (frame: FrameLocator, name: string) => frame.locator('.picrow').getByRole('button', { name: `Download ${name}`, exact: true });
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

test.describe('Convert Image', () => {
  test('a JPG becomes a PNG of the same size, and nothing is sent anywhere; the HEIC opener is not fetched for it', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'convert-image');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['photo-wide.jpg']);
    const row = frame.locator('.picrow');
    await expect(row).toContainText('photo-wide.jpg');
    await expect(kind(frame, 'JPG')).toHaveAttribute('aria-pressed', 'true');
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('640 × 400');
    await kind(frame, 'PNG').click();
    // A PNG has no quality to choose: the slider steps aside.
    await expect(frame.getByLabel('Quality')).toBeHidden();
    await expect(frame.getByText('Smallest file')).toBeHidden();
    const file = await saved(page, () => download(frame, 'photo-wide.png').click());
    expect(file.name).toBe('photo-wide.png');
    expect(inspectImage(file.path)).toMatchObject({ width: 640, height: 400, png: true });
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
    expect(await page.evaluate(() => performance.getEntriesByType('resource').some((entry) => entry.name.includes('heic-decoder')))).toBe(false);
  });

  test('a PNG becomes a JPG of the same size; see-through parts turn white in a JPG and stay see-through in a PNG', async ({ page }) => {
    const frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['see-through.png']);
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('64 × 48');
    const jpg = await saved(page, () => download(frame, 'see-through.jpg').click());
    expect(inspectImage(jpg.path)).toMatchObject({ width: 64, height: 48, jpeg: true });
    const flat = readPixels(jpg.path);
    const left = [...flat.data.subarray((24 * 64 + 8) * flat.n, (24 * 64 + 8) * flat.n + 3)];
    const right = [...flat.data.subarray((24 * 64 + 56) * flat.n, (24 * 64 + 56) * flat.n + 3)];
    for (const c of left) expect(c, `the see-through half is white in the JPG, got ${left.join(',')}`).toBeGreaterThan(235);
    expect(right[0], `the orange half is still orange, got ${right.join(',')}`).toBeGreaterThan(200);
    expect(right[2]).toBeLessThan(90);

    await kind(frame, 'PNG').click();
    const png = await saved(page, () => download(frame, 'see-through.png').click());
    const kept = readPixels(png.path);
    expect(kept.n).toBe(4);
    expect(kept.data[(24 * 64 + 8) * 4 + 3], 'the left half is still see-through').toBe(0);
    expect([...kept.data.subarray((24 * 64 + 56) * 4, (24 * 64 + 56) * 4 + 4)]).toEqual([240, 130, 20, 255]);
  });

  test('WebP is written where the browser can, opened again at the same size, and a browser that cannot says so and saves a PNG', async ({ page }, testInfo) => {
    const frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['see-through.png']);
    await kind(frame, 'WebP').click();
    await expect(frame.getByLabel('Quality')).toBeVisible();
    if (!(await writesWebp(page))) {
      await expect(frame.locator('.picnote')).toHaveText('This browser cannot write WebP, so these pictures were saved as PNG.');
      const file = await saved(page, () => download(frame, 'see-through.png').click());
      expect(inspectImage(file.path)).toMatchObject({ width: 64, height: 48, png: true });
      return;
    }
    await expect(frame.locator('.picnote')).toBeHidden();
    const file = await saved(page, () => download(frame, 'see-through.webp').click());
    expect(file.name).toBe('see-through.webp');
    expect(isWebp(file.path)).toBe(true);
    // The WebP goes back in, and comes out as a PNG: same size, the left half still see-through.
    test.skip(testInfo.project.name === 'firefox', 'The test tool cannot hand a file from the disk to the sealed frame in Firefox.');
    await frame.getByRole('button', { name: 'Start again' }).click();
    // The saved file is kept under a temporary name, so it is given its real name first.
    const again = testInfo.outputPath('round-trip.webp');
    copyFileSync(file.path, again);
    await frame.locator('input[type=file]').first().setInputFiles(again);
    await expect(frame.locator('.picrow')).toContainText('round-trip.webp');
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('64 × 48');
    await kind(frame, 'PNG').click();
    const back = await saved(page, () => download(frame, 'round-trip.png').click());
    const dots = readPixels(back.path);
    expect([dots.width, dots.height, dots.n]).toEqual([64, 48, 4]);
    expect(dots.data[(24 * 64 + 8) * 4 + 3], 'the left half is still see-through after WebP').toBe(0);
    expect(dots.data[(24 * 64 + 56) * 4 + 3]).toBe(255);
  });

  test('a WebP and a HEIC photo are opened too; the HEIC opener is fetched when the first HEIC is added, and the photo comes out upright', async ({ page }) => {
    const frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['tiny.webp']);
    await expect(frame.locator('.picrow')).toContainText('tiny.webp');
    const small = await saved(page, () => download(frame, 'tiny.jpg').click());
    expect(inspectImage(small.path).jpeg).toBe(true);
    const fetched = () => page.evaluate(() => performance.getEntriesByType('resource').some((entry) => entry.name.includes('/_ondemand/heic-decoder.')));
    expect(await fetched()).toBe(false);

    await frame.getByRole('button', { name: 'Start again' }).click();
    // Stored on its side with the note to turn it, as a phone held upright stores a photo: shown, it is 48 by 64.
    await chooseFiles(frame, ['phone-turned.heic']);
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('48 × 64');
    expect(await fetched()).toBe(true);
    await kind(frame, 'PNG').click();
    const file = await saved(page, () => download(frame, 'phone-turned.png').click());
    expect(inspectImage(file.path)).toMatchObject({ width: 48, height: 64, png: true });
    // Red at the top left and blue at the bottom left: the right way up.
    const { width, n, data } = readPixels(file.path);
    const at = (x: number, y: number) => [...data.subarray((y * width + x) * n, (y * width + x) * n + 3)];
    expect(at(6, 6)[0]).toBeGreaterThan(180);
    expect(at(6, 57)[2]).toBeGreaterThan(180);
  });

  test('the slider trades quality for size in a JPG, at the same number of dots', async ({ page }) => {
    const frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['scene.png']);
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('1200 × 800');
    const slider = frame.getByLabel('Quality');
    const button = download(frame, 'scene.jpg');
    let best = 0;
    await slider.fill('0');
    await expect(async () => {
      const file = await saved(page, () => button.click());
      best = readFileSync(file.path).length;
      expect(inspectImage(file.path)).toMatchObject({ width: 1200, height: 800, jpeg: true });
    }).toPass();
    await slider.fill('100');
    await expect(async () => {
      const file = await saved(page, () => button.click());
      expect(readFileSync(file.path).length).toBeLessThan(best);
      expect(inspectImage(file.path)).toMatchObject({ width: 1200, height: 800, jpeg: true });
    }).toPass();
  });

  test('pictures of different kinds are saved together as one ZIP, each under its own name with the new ending', async ({ page }, testInfo) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png', 'phone-upright.heic']);
    await expect(frame.locator('.picrow')).toHaveCount(3);
    await kind(frame, 'PNG').click();
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('3 pictures');
    await expect(frame.locator('.picrow').getByRole('button', { name: /^Download .*\.png$/ })).toHaveCount(3);
    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all' }).click());
    expect(zip.name).toBe('converted-pictures.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['photo-wide.png', 'photo-tall.png', 'phone-upright.png']);
    expect(inspectImage(unpack(testInfo, entries[0]))).toMatchObject({ width: 640, height: 400, png: true });
    expect(inspectImage(unpack(testInfo, entries[1]))).toMatchObject({ width: 300, height: 500, png: true });
    expect(inspectImage(unpack(testInfo, entries[2]))).toMatchObject({ width: 64, height: 48, png: true });
    expect(problems.list).toEqual([]);
  });

  test('the place and the camera stored in a photo are not in the converted file', async ({ page }) => {
    const frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['photo-phone.jpg']);
    const before = readFileSync(fixture('photo-phone.jpg')).toString('latin1');
    expect(before).toContain('Acme Phone 9');
    for (const [word, name] of [['JPG', 'photo-phone.jpg'], ['PNG', 'photo-phone.png']] as const) {
      await kind(frame, word).click();
      const file = await saved(page, () => download(frame, name).click());
      const text = readFileSync(file.path).toString('latin1');
      for (const secret of ['Acme', 'Exif', 'GPS']) expect(text, `${word}: ${secret}`).not.toContain(secret);
    }
  });

  test('a file that is no picture is turned away by name, and a JPG that only has a HEIC name is converted all the same', async ({ page }) => {
    const frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['notes.txt', 'not-really.heic']);
    await expect(frame.locator('.notice-warn')).toContainText('"notes.txt" is not a picture this tool opens, so it was not added. It takes JPG, PNG, WebP and HEIC.');
    await expect(frame.locator('.picrow')).toHaveCount(1);
    await kind(frame, 'PNG').click();
    const file = await saved(page, () => download(frame, 'not-really.png').click());
    expect(inspectImage(file.path).png).toBe(true);
  });

  test('it keeps working with the connection off: JPG, PNG and WebP at once, and HEIC after one HEIC photo was opened', async ({ page, context }) => {
    const frame = await openTool(page, 'convert-image');
    await chooseFiles(frame, ['phone-upright.heic']);
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('64 × 48');
    await context.setOffline(true);
    await frame.getByRole('button', { name: 'Start again' }).click();
    await chooseFiles(frame, ['photo-wide.jpg', 'phone-turned.heic']);
    await expect(frame.locator('.picrow')).toHaveCount(2);
    await kind(frame, 'PNG').click();
    const one = await saved(page, () => download(frame, 'photo-wide.png').click());
    expect(inspectImage(one.path)).toMatchObject({ width: 640, height: 400, png: true });
    const two = await saved(page, () => download(frame, 'phone-turned.png').click());
    expect(inspectImage(two.path)).toMatchObject({ width: 48, height: 64, png: true });
    await context.setOffline(false);
  });

  test('on a phone, everything that can be tapped is at least 44 px tall, and nothing scrolls sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'Touch target sizes matter on touch screens.');
    const frame = await openTool(page, 'convert-image');
    const small = async (what: string) => {
      const found = await frame.locator('button, a[href], input:not([type=file]), textarea, select').evaluateAll((elements) =>
        elements
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => ({ label: (el.getAttribute('aria-label') || el.id || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }))
          .filter((b) => b.h < 44 || b.w < 36),
      );
      expect(found, what).toEqual([]);
      expect(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${what}: nothing scrolls sideways`).toBe(true);
    };
    await small('the first screen');
    await chooseFiles(frame, ['photo-wide.jpg', 'see-through.png', 'photo-tall.png']);
    await expect(frame.locator('.picrow')).toHaveCount(3);
    await small('three pictures as JPG');
    await kind(frame, 'PNG').click();
    await expect(frame.locator('.picrow').getByRole('button', { name: /\.png$/ })).toHaveCount(3);
    await small('three pictures as PNG');
  });
});
