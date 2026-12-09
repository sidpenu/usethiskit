// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseFiles, fixture, inspectImage, openTool, readZip, saved, watchNetwork, watchProblems } from './helpers';

/** Text that the test photos hold, and that a cleaned copy must not. */
const SECRETS = ['Acme', '2026:11:0', 'xmpmeta', 'GPSLatitude'];

test.describe('Remove Photo Location', () => {
  test('shows what a photo gives away and saves a copy without it', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'remove-photo-location');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['photo-phone.jpg']);
    const row = frame.locator('.photorow.is-done');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Where it was taken: 12.9716° N, 77.5946° E');
    await expect(row).toContainText('When it was taken: 2026-11-03 18:22');
    await expect(row).toContainText('Phone or camera: Acme Phone 9');
    await expect(row).toContainText('A small hidden copy of the picture');
    await expect(row).toContainText('Checked again: nothing left');
    // The clean copy's size, shown as a size (docs/DESIGN.md).
    await expect(row.locator('.sizeline__new')).toHaveText(/[KM]B$/);
    await expect(frame.locator('.work__count')).toHaveText('1 photo cleaned. It said where it was taken.');
    // The cleaned copy is shown, so it is a picture a browser can still draw.
    await expect.poll(() => row.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

    const file = await saved(page, () => row.getByRole('button', { name: 'Download photo-phone-clean.jpg' }).click());
    expect(file.name).toBe('photo-phone-clean.jpg');
    const original = readFileSync(fixture('photo-phone.jpg')).toString('latin1');
    const cleaned = readFileSync(file.path).toString('latin1');
    expect(original).toContain('Acme Phone 9');
    for (const secret of SECRETS) expect(cleaned, secret).not.toContain(secret);
    expect(inspectImage(file.path)).toMatchObject({ width: 480, height: 640, jpeg: true });
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('cleans several photos and saves them as one ZIP', async ({ page }) => {
    const frame = await openTool(page, 'remove-photo-location');
    await chooseFiles(frame, ['photo-phone.jpg', 'photo-phone-2.jpg', 'photo-wide.jpg']);
    await expect(frame.locator('.photorow.is-done')).toHaveCount(3);
    await expect(frame.locator('.work__count')).toHaveText('3 photos cleaned. 2 photos said where they were taken.');
    await expect(frame.locator('.photorow', { hasText: 'photo-phone-2.jpg' })).toContainText('33.8688° S, 151.2093° E');
    await expect(frame.locator('.photorow', { hasText: 'photo-wide.jpg' })).toContainText('Nothing hidden was found');

    const file = await saved(page, () => frame.getByRole('button', { name: 'Download all' }).click());
    expect(file.name).toBe('clean-photos.zip');
    const entries = readZip(file.path);
    expect(entries.map((e) => e.name)).toEqual(['photo-phone-clean.jpg', 'photo-phone-2-clean.jpg', 'photo-wide-clean.jpg']);
    for (const entry of entries) for (const secret of SECRETS) expect(entry.bytes.toString('latin1'), `${entry.name}: ${secret}`).not.toContain(secret);
    // A photo with nothing hidden comes back byte for byte.
    expect(entries[2].bytes.equals(readFileSync(fixture('photo-wide.jpg')))).toBe(true);
  });

  test('a file that is not a JPG photo is refused in plain words, and the rest carry on', async ({ page }) => {
    const frame = await openTool(page, 'remove-photo-location');
    await chooseFiles(frame, ['photo-tall.png', 'photo-phone.jpg']);
    await expect(frame.locator('.notice')).toContainText('"photo-tall.png" is not a JPG photo');
    await expect(frame.locator('.photorow.is-done')).toHaveCount(1);
    await frame.getByRole('button', { name: 'Start again' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    await expect(frame.locator('.photorow')).toHaveCount(0);
  });
});
