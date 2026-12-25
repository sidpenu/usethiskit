// SPDX-License-Identifier: AGPL-3.0-or-later
// HEIC to JPG, used the way a visitor uses it. The two HEIC photos are small ones made for the tests
// (tools/heic-to-jpg/fixture.ts): four coloured quarters, one stored upright and one stored on its side.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import { chooseFiles, fixture, inspectImage, openTool, readPixels, readZip, saved, unpack, watchNetwork, watchProblems } from './helpers';

/** Waits until the page has received the HEIC decoder, which it asks for as soon as the tool opens. */
async function decoderArrived(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByType('resource').some((entry) => entry.name.includes('/_ondemand/heic-decoder.') && (entry as PerformanceResourceTiming).responseEnd > 0)), { message: 'the page received the HEIC decoder' })
    .toBe(true);
}

/** The colours of the fixture's quarters: top left, top right, bottom left, bottom right. */
const QUARTERS = [[220, 30, 30], [30, 170, 60], [30, 60, 220], [240, 240, 240]];

/** Checks that a saved picture shows the four quarters the right way up. A JPG is allowed to be a little off. */
function expectUpright(path: string, slack: number) {
  const { width, height, n, data } = readPixels(path);
  const at = (x: number, y: number) => [...data.subarray((y * width + x) * n, (y * width + x) * n + 3)];
  const spots: [number, number][] = [[6, 6], [width - 7, 6], [6, height - 7], [width - 7, height - 7]];
  spots.forEach(([x, y], i) => {
    const got = at(x, y);
    for (let c = 0; c < 3; c++) expect(Math.abs(got[c] - QUARTERS[i][c]), `quarter ${i + 1} is ${got.join(',')}, wanted about ${QUARTERS[i].join(',')}`).toBeLessThanOrEqual(slack);
  });
}

test.describe('HEIC to JPG', () => {
  test('a HEIC photo becomes a JPG of the same size, without its hidden details, and nothing is sent anywhere', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'heic-to-jpg');
    await decoderArrived(page);
    const network = watchNetwork(page);
    await chooseFiles(frame, ['phone-upright.heic']);
    const row = frame.locator('.picrow');
    await expect(row).toContainText('phone-upright.heic');
    // The size in dots is shown, so it is plain that the photo was not made smaller.
    await expect(row.locator('.sizeline__extra')).toHaveText('64 × 48');
    await expect(row.locator('img')).toHaveCount(1);
    // A JPG is larger than the HEIC it came from. That is expected, and no "saving" is claimed.
    await expect(frame.locator('.sizeline__saved:visible')).toHaveCount(0);
    await expect(frame.getByLabel('Quality')).toHaveValue('10');

    const file = await saved(page, () => row.getByRole('button', { name: 'Download phone-upright.jpg' }).click());
    expect(file.name).toBe('phone-upright.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 64, height: 48, jpeg: true });
    expectUpright(file.path, 24);
    // The HEIC names a camera and a place. The JPG carries neither, and no block of hidden details at all.
    expect(readFileSync(fixture('phone-upright.heic')).toString('latin1')).toContain('UseThisKit test camera');
    const text = readFileSync(file.path).toString('latin1');
    for (const secret of ['UseThisKit test camera', 'Exif', 'GPS']) expect(text, secret).not.toContain(secret);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('a photo stored on its side, as a phone held upright stores it, comes out upright', async ({ page }) => {
    const frame = await openTool(page, 'heic-to-jpg');
    await chooseFiles(frame, ['phone-turned.heic']);
    const row = frame.locator('.picrow');
    await expect(row.locator('.sizeline__extra')).toHaveText('48 × 64');
    const file = await saved(page, () => row.getByRole('button', { name: /^Download/ }).click());
    expect(file.name).toBe('phone-turned.jpg');
    expect(inspectImage(file.path)).toMatchObject({ width: 48, height: 64, jpeg: true });
    expectUpright(file.path, 24);
  });

  test('PNG keeps every dot exactly, and the quality slider steps aside for it', async ({ page }) => {
    const frame = await openTool(page, 'heic-to-jpg');
    await chooseFiles(frame, ['phone-turned.heic']);
    const row = frame.locator('.picrow');
    await expect(row.getByRole('button', { name: 'Download phone-turned.jpg' })).toBeVisible();
    await frame.getByRole('button', { name: 'PNG', exact: true }).click();
    await expect(frame.getByLabel('Quality')).toBeHidden();
    await expect(frame.locator('.picsettings')).toContainText('A PNG stores every dot exactly');
    const file = await saved(page, () => row.getByRole('button', { name: 'Download phone-turned.png' }).click());
    expect(inspectImage(file.path)).toMatchObject({ width: 48, height: 64, png: true });
    // Nothing is lost on the way into a PNG, so the colours are the ones the photo holds.
    expectUpright(file.path, 12);
    await frame.getByRole('button', { name: 'JPG', exact: true }).click();
    await expect(frame.getByLabel('Quality')).toBeVisible();
    await expect(row.getByRole('button', { name: 'Download phone-turned.jpg' })).toBeVisible();
  });

  test('the quality slider trades quality for size, at the same number of dots', async ({ page }) => {
    const frame = await openTool(page, 'heic-to-jpg');
    // A drawn landscape of 960 by 640 dots: enough going on in it for the quality to show in the file's size.
    await chooseFiles(frame, ['IMG_4021.heic']);
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('960 × 640');
    const button = frame.locator('.picrow').getByRole('button', { name: 'Download IMG_4021.jpg' });
    const slider = frame.getByLabel('Quality');
    const first = statSync((await saved(page, () => button.click())).path).size;
    await slider.fill('0');
    await expect(slider).toHaveAttribute('aria-valuetext', /Best quality/);
    let best = 0;
    // The picture is made again a moment after the slider moves, so the saved file is looked at until it has changed.
    await expect(async () => {
      best = statSync((await saved(page, () => button.click())).path).size;
      expect(best).toBeGreaterThan(first);
    }).toPass();
    await slider.fill('100');
    await expect(frame.locator('#pic-step-text')).toContainText('Smallest file');
    await expect(async () => {
      const smallest = await saved(page, () => button.click());
      expect(statSync(smallest.path).size).toBeLessThan(first);
      expect(inspectImage(smallest.path)).toMatchObject({ width: 960, height: 640, jpeg: true });
    }).toPass();
  });

  test('a larger photo stored on its side comes out upright at its full size, sky above and sea below', async ({ page }) => {
    const frame = await openTool(page, 'heic-to-jpg');
    // Stored as 852 by 640 with the note to turn it: shown, it is 640 wide and 852 high.
    await chooseFiles(frame, ['IMG_4023.heic']);
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('640 × 852');
    const file = await saved(page, () => frame.locator('.picrow').getByRole('button', { name: 'Download IMG_4023.jpg' }).click());
    expect(inspectImage(file.path)).toMatchObject({ width: 640, height: 852, jpeg: true });
    // Sky at the top, sea at the bottom: the top row is lighter blue than the bottom row is dark.
    const { width, height, n, data } = readPixels(file.path);
    const at = (x: number, y: number) => [...data.subarray((y * width + x) * n, (y * width + x) * n + 3)];
    const top = at(20, 10);
    const bottom = at(20, height - 10);
    expect(top[2], `top ${top.join(',')} is sky`).toBeGreaterThan(150);
    expect(bottom[0] + bottom[1] + bottom[2], `bottom ${bottom.join(',')} is darker than the top ${top.join(',')}`).toBeLessThan(top[0] + top[1] + top[2]);
  });

  test('several photos are saved as one ZIP, each a JPG under its own name', async ({ page }, testInfo) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'heic-to-jpg');
    await chooseFiles(frame, ['phone-upright.heic', 'phone-turned.heic']);
    await expect(frame.locator('.picrow')).toHaveCount(2);
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('2 pictures');
    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all' }).click());
    expect(zip.name).toBe('converted-photos.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['phone-upright.jpg', 'phone-turned.jpg']);
    expect(inspectImage(unpack(testInfo, entries[0]))).toMatchObject({ width: 64, height: 48, jpeg: true });
    const turned = unpack(testInfo, entries[1]);
    expect(inspectImage(turned)).toMatchObject({ width: 48, height: 64, jpeg: true });
    expectUpright(turned, 24);
    expect(problems.list).toEqual([]);
  });

  test('a file that is not a HEIC photo is refused in plain words, by its name and by what is inside it', async ({ page }) => {
    const frame = await openTool(page, 'heic-to-jpg');
    // A JPG is turned away at the door.
    await chooseFiles(frame, ['photo-wide.jpg']);
    await expect(frame.locator('.notice')).toContainText('"photo-wide.jpg" is not a HEIC photo, so it was not added.');
    await expect(frame.locator('.picrow')).toHaveCount(0);
    // A JPG that only has a HEIC name gets in, is looked at, and is not converted.
    await chooseFiles(frame, ['not-really.heic', 'phone-upright.heic']);
    const fake = frame.locator('.picrow', { hasText: 'not-really.heic' });
    await expect(fake.getByRole('alert')).toContainText('already a JPG');
    await expect(fake.getByRole('button', { name: /^Download/ })).toHaveCount(0);
    // The real photo beside it is converted all the same.
    await expect(frame.locator('.picrow', { hasText: 'phone-upright.heic' }).getByRole('button', { name: 'Download phone-upright.jpg' })).toBeVisible();
  });

  test('it keeps working with the connection off, once the tool has opened', async ({ page, context }) => {
    const frame = await openTool(page, 'heic-to-jpg');
    await decoderArrived(page);
    await context.setOffline(true);
    await chooseFiles(frame, ['phone-turned.heic']);
    const row = frame.locator('.picrow');
    const file = await saved(page, () => row.getByRole('button', { name: 'Download phone-turned.jpg' }).click());
    expect(inspectImage(file.path)).toMatchObject({ width: 48, height: 64, jpeg: true });
    await context.setOffline(false);
  });

  test('Compress Image and Resize Image send a HEIC photo to this tool', async ({ page }) => {
    for (const id of ['compress-image', 'resize-image']) {
      const frame = await openTool(page, id);
      await chooseFiles(frame, ['phone-upright.heic']);
      await expect(frame.locator('.notice'), id).toContainText('"phone-upright.heic" is a HEIC photo, which this tool cannot open. Change it to JPG first with the HEIC to JPG tool.');
    }
  });
});
