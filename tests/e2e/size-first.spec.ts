// SPDX-License-Identifier: AGPL-3.0-or-later
// Results show the size, not sentences (docs/DESIGN.md): the new size large, the saving in green beside it, the old
// size small and grey. While a size or a result is being worked out, a turning ring stands where it will appear,
// not words such as "Working on 1 picture…". Screen readers still hear a short status.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, openTool, watchProblems } from './helpers';

/**
 * Remembers, inside the tool's frame, every time a turning ring was drawn: a size line waiting or updating, or a
 * button working. A ring can be on screen for less time than a test can look, so the frame notes it as it happens.
 */
async function watchRings(page: Page) {
  await page.addInitScript(() => {
    const seen = new Set<string>();
    (window as unknown as { __rings: Set<string> }).__rings = seen;
    const look = () => {
      for (const spin of document.querySelectorAll<HTMLElement>('.spin')) {
        if (getComputedStyle(spin).display === 'none') continue;
        const line = spin.closest<HTMLElement>('.sizeline');
        seen.add(line ? `size:${line.dataset.state}` : spin.closest('button') ? 'button' : 'ring');
      }
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'class', 'hidden'] });
  });
}
const rings = (frame: FrameLocator) => frame.locator('html').evaluate(() => [...(window as unknown as { __rings: Set<string> }).__rings]);

/** The drawn size line: its new size, and whether the saving and the old size are there. */
async function expectSize(line: ReturnType<FrameLocator['locator']>, options: { smaller: boolean }) {
  await expect(line).toHaveAttribute('data-state', 'done');
  await expect(line.locator('.sizeline__new')).toHaveText(/^[0-9.,]+\s?[KM]?B$/);
  if (options.smaller) {
    await expect(line.locator('.sizeline__saved')).toHaveText(/^\d+% smaller$/);
    await expect(line.locator('.sizeline__saved')).toHaveCSS('color', 'rgb(9, 107, 71)');
    // The old size is there. On a phone the editor covers the page's own line (its line has the size), so it is read, not seen.
    if (await line.isVisible()) await expect(line.locator('.sizeline__old')).toBeVisible();
    else await expect(line.locator('.sizeline__old')).toHaveText(/[0-9]/);
  }
  // Said once to screen readers, in a short line. The drawn numbers are hidden from them, so nothing is read twice.
  await expect(line.locator('.sizeline__drawn')).toHaveAttribute('aria-hidden', 'true');
}

test.describe('Results show the size, and a ring while it is worked out', () => {
  test('Compress Image: the size above the slider, the ring while the picture is made again', async ({ page }) => {
    const problems = watchProblems(page);
    await watchRings(page);
    const frame = await openTool(page, 'compress-image');
    await chooseFiles(frame, ['photo-phone.jpg']);
    const total = frame.locator('.pictotal .sizeline');
    await expectSize(total, { smaller: true });
    await expect(frame.locator('.pictotal [role="status"]')).toHaveText(/smaller, was/);
    if (await frame.locator('.pe').isVisible()) {
      // On a phone the picture fills the editor, and the new size and the saving are at the slider's right.
      await expect(frame.locator('.pe__picture')).toBeVisible();
      await expect(frame.locator('.pe__slim .pe__result')).toHaveText(/^[\d.,]+\s?[KM]?B · −\d+%$/);
      await frame.locator('#pe-step').fill('95');
    } else {
      // The size sits above the slider, so a thumb on the slider does not hide it.
      const sizeBox = (await total.boundingBox())!;
      const sliderBox = (await frame.getByLabel('Compress how much?').boundingBox())!;
      expect(sizeBox.y + sizeBox.height).toBeLessThanOrEqual(sliderBox.y);
      // One picture is shown large, to judge it.
      await expect(frame.locator('.picpreview')).toBeVisible();
      await frame.getByLabel('Compress how much?').fill('95');
    }
    await expectSize(total, { smaller: true });
    expect(await rings(frame)).toEqual(expect.arrayContaining(['size:waiting']));
    // No sentence that repeats the numbers.
    await expect(frame.locator('.picwork')).not.toContainText('before,');
    await expect(frame.locator('.picwork')).not.toContainText('ready.');
    expect(problems.list).toEqual([]);
  });

  test('Resize Image: each row shows its size and its new dimensions, and the total says how many pictures', async ({ page }) => {
    await watchRings(page);
    const frame = await openTool(page, 'resize-image');
    await chooseFiles(frame, ['photo-wide.jpg', 'photo-tall.png']);
    await expect(frame.locator('.picrow')).toHaveCount(2);
    if (await frame.locator('.pe').isVisible()) await frame.locator('.studio__opt[data-opt="percent"]').click();
    else await frame.getByRole('button', { name: 'By percent' }).click();
    await expectSize(frame.locator('.pictotal .sizeline'), { smaller: true });
    await expect(frame.locator('.pictotal .sizeline__extra')).toHaveText('2 pictures');
    const wide = frame.locator('.picrow', { hasText: 'photo-wide.jpg' });
    await expect(wide.locator('.sizeline__extra')).toHaveText('640 × 400 → 320 × 200');
    expect(await rings(frame)).toEqual(expect.arrayContaining(['size:waiting']));
  });

  test('Compress PDF: the size above the slider, the ring while the copy is made', async ({ page, isMobile }) => {
    test.skip(isMobile, 'On a phone the size is in the slim line beside the slider: pdf-form-tools-phone.spec.ts.');
    await watchRings(page);
    const frame = await openTool(page, 'compress-pdf');
    await chooseFiles(frame, ['scan.pdf']);
    const line = frame.locator('.smallresult .sizeline');
    await expectSize(line, { smaller: true });
    const sizeBox = (await line.boundingBox())!;
    const sliderBox = (await frame.getByLabel('Compress how much?').boundingBox())!;
    expect(sizeBox.y + sizeBox.height).toBeLessThanOrEqual(sliderBox.y);
    expect((await rings(frame)).some((r) => r === 'size:waiting' || r === 'size:updating')).toBe(true);
    await expect(frame.locator('.smallwork')).not.toContainText('Making the copy');
    await expect(frame.locator('.smallwork')).not.toContainText('Working out the size');
  });

  test('Remove Photo Location: the ring while a photo is cleaned, then the clean copy\'s size', async ({ page, isMobile }) => {
    // On a phone the photo is in the phone editor, and its size is in the Save bar's line (remove-photo-location.spec.ts).
    test.skip(isMobile, 'The phone editor covers the rows.');
    await watchRings(page);
    const frame = await openTool(page, 'remove-photo-location');
    await chooseFiles(frame, ['photo-phone.jpg']);
    const row = frame.locator('.photorow.is-done');
    await expectSize(row.locator('.sizeline'), { smaller: false });
    expect(await rings(frame)).toEqual(expect.arrayContaining(['ring']));
    await expect(frame.locator('.photowork')).not.toContainText('Looking inside');
  });

  test('Passport Photo: the photo\'s size and dimensions under it, and the country\'s rules fold away', async ({ page, isMobile }) => {
    // On a phone the photo is in the phone editor, the country and size in its line (passport-photo.spec.ts).
    test.skip(isMobile, 'The phone editor covers the page.');
    await watchRings(page);
    const frame = await openTool(page, 'passport-photo');
    await frame.getByLabel('Country').selectOption('uk');
    await expect(frame.locator('.passfacts')).toHaveAttribute('open', '');
    await chooseFiles(frame, ['photo-upright.jpg']);
    await expectSize(frame.locator('.passeditor .sizeline'), { smaller: false });
    await expect(frame.locator('.passeditor .sizeline__extra')).toHaveText('827 × 1063');
    expect(await rings(frame)).toEqual(expect.arrayContaining(['size:waiting']));
    // With a photo open, the rules are one line that opens on a tap, so the photo is near the top.
    await expect(frame.locator('.passfacts')).not.toHaveAttribute('open', '');
    await expect(frame.locator('.passfacts__summary')).toContainText('United Kingdom');
    await frame.locator('.passfacts__summary').click();
    await expect(frame.locator('.passfacts')).toHaveAttribute('open', '');
  });

  for (const [name, id, files, go, done] of [
    ['Blur Image', 'blur-image', ['photo-wide.jpg'], 'Hide this part', 'Your picture is ready'],
    ['Protect PDF', 'protect-pdf', ['alpha.pdf'], 'Lock this PDF', 'Your locked PDF is ready'],
    ['Remove PDF Metadata', 'remove-pdf-metadata', ['details.pdf'], 'Remove these details', 'Your PDF is ready'],
    ['Redact PDF', 'redact-pdf', ['alpha.pdf'], 'Redact this part', 'Your PDF is ready'],
  ] as const) {
    test(`${name}: the result card shows the size large`, async ({ page, isMobile }) => {
      // On a phone Blur Image has the phone editor: its file's size is in the Save bar's line (blur-image.spec.ts).
      test.skip(isMobile && id === 'blur-image', 'The phone editor has no result card.');
      await watchRings(page);
      const frame = await openTool(page, id);
      await chooseFiles(frame, [...files]);
      if (id === 'blur-image' || id === 'redact-pdf') await frame.getByRole('button', { name: 'Add a box' }).click();
      if (id === 'protect-pdf') {
        // A phone has one field, shown as it is typed. A computer has two.
        if (await frame.locator('#pp-password').isVisible()) await frame.locator('#pp-password').fill('four words in a row');
        else {
          await frame.getByLabel('Password', { exact: true }).fill('four words in a row');
          await frame.getByLabel('Type it again').fill('four words in a row');
        }
      }
      // A tool with a phone editor (docs/DESIGN.md) saves in one press on Save, and the result says so.
      const phoneSave = frame.locator('.pp__save');
      const onPhone = await phoneSave.isVisible();
      if (onPhone) {
        await expect(phoneSave).toHaveAttribute('data-ready', 'true');
        await phoneSave.click();
        await expect(frame.locator('.result__title')).toBeVisible();
      } else {
        await frame.getByRole('button', { name: go }).click();
        await expect(frame.getByText(done)).toBeVisible();
      }
      await expectSize(frame.locator('.result .sizeline'), { smaller: false });
      // The size is not repeated in the line under the title.
      await expect(frame.locator('.result__meta')).not.toContainText(/[KM]B/);
      // On a phone the file was made ahead of the press, so no button waited with a ring.
      if (id !== 'redact-pdf' && !onPhone) expect(await rings(frame)).toEqual(expect.arrayContaining(['button']));
    });
  }

  test('with less motion asked for, the ring does not turn', async ({ page, browserName }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const frame = await openTool(page, 'compress-image');
    if (browserName === 'firefox') {
      // In Firefox, as the test tool drives it, the emulated setting did not reach the sealed frame (8 December 2026):
      // the ring kept turning in the test. There, the frame's own styles are checked for the rule instead.
      const rule = await frame.locator('html').evaluate(() =>
        [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).some((r) => r instanceof CSSMediaRule && r.conditionText.includes('prefers-reduced-motion') && r.cssText.includes('.spin') && r.cssText.includes('spin-fade')),
      );
      expect(rule).toBe(true);
      return;
    }
    const name = await frame.locator('html').evaluate(() => {
      const ring = document.createElement('span');
      ring.className = 'spin spin-md';
      document.body.append(ring);
      const value = getComputedStyle(ring).animationName;
      ring.remove();
      return value;
    });
    expect(name).toBe('spin-fade');
  });
});
