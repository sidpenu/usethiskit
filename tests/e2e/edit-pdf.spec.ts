// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit PDF on a computer and on a phone. The page and what is put on it work the same on both; the controls around
// the page differ (a phone has the dark editor with one bar, docs/DESIGN.md), so the tests press whichever the screen
// shows, and Save is one press on a phone. pdf-page-tools-phone.spec.ts tests what only the phone has.
import { expect, test, type FrameLocator } from '@playwright/test';
import { chooseFiles, drawBox, inPhoneEditor, inspectPdf, makeAndSave, openTool, watchNetwork, watchProblems } from './helpers';

/** Taps the page at a point given in fractions of it, as a finger does: down and up in one place. */
async function tap(frame: FrameLocator, fx: number, fy: number): Promise<void> {
  await frame.locator('.boxlayer').evaluate((layer, [x, y]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type: string) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
    fire('pointerdown');
    fire('pointerup');
  }, [fx, fy]);
}

const ready = async (frame: FrameLocator, pages: number) => expect(frame.locator('.editpager__where')).toHaveText(`Page 1 of ${pages}`);

test.describe('Edit PDF', () => {
  test('text typed on a page is in the saved file, on that page, as real text', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'edit-pdf');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['alpha.pdf']);
    await ready(frame, 3);
    const phone = await inPhoneEditor(frame);
    if (!phone) await expect(frame.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await expect(frame.locator('.edittext')).toBeHidden();

    await tap(frame, 0.15, 0.4);
    await expect(frame.locator('.boxlayer__box.is-text')).toHaveCount(1);
    await expect(frame.locator('.edittext')).toBeVisible();
    await frame.getByLabel('Your text').fill('Asha Rao\n12 Hill Road');
    // The words are typed on the page itself, in the frame of the text.
    await expect(frame.locator('.boxlayer__box.is-text textarea')).toHaveValue('Asha Rao\n12 Hill Road');
    // The chosen text has the red X at its top right, outside the words, so it covers neither them nor the caret.
    const x = frame.getByRole('button', { name: 'Remove this box' });
    await expect(x).toBeVisible();
    const words = (await frame.locator('.boxlayer__box.is-text textarea').boundingBox())!;
    const spot = (await x.boundingBox())!;
    const overlap = Math.max(0, Math.min(spot.x + spot.width, words.x + words.width) - Math.max(spot.x, words.x)) * Math.max(0, Math.min(spot.y + spot.height, words.y + words.height) - Math.max(spot.y, words.y));
    expect(overlap).toBeLessThan(spot.width * spot.height * 0.25);
    await frame.getByRole('button', { name: 'Large' }).click();
    await frame.getByRole('button', { name: 'Blue' }).click();
    if (!phone) await expect(frame.locator('.editstatus')).toHaveText('1 item added on 1 page.');

    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.editpager__where')).toHaveText('Page 2 of 3');
    await tap(frame, 0.2, 0.6);
    await frame.getByLabel('Your text').fill('Second page note');
    if (!phone) await expect(frame.locator('.editstatus')).toHaveText('2 items added on 2 pages.');

    const file = await makeAndSave(page, frame, 'Save changes');
    await expect(frame.getByText(phone ? 'Your PDF is saved' : 'Your PDF is ready')).toBeVisible();
    await expect(frame.locator('.editdone')).toContainText('Added to 2 pages: 2 texts.');
    expect(file.name).toBe('alpha-edited.pdf');
    const report = inspectPdf(file.path);
    expect(report.pages[0].text).toBe('ALPHA page 1 Asha Rao 12 Hill Road');
    expect(report.pages[1].text).toBe('ALPHA page 2 Second page note');
    expect(report.pages[2].text).toBe('ALPHA page 3');
    // Part of the page, not a note laid on it.
    expect(report.pages[0].notes).toEqual([]);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('a white box hides words from the eye, and the result says they are still in the file', async ({ page }) => {
    const frame = await openTool(page, 'edit-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await ready(frame, 3);
    await frame.getByRole('button', { name: 'White box' }).click();
    await drawBox(frame, 0.05, 0.05, 0.6, 0.12);
    await expect(frame.locator('.boxlayer__box.is-white')).toHaveCount(1);
    const file = await makeAndSave(page, frame, 'Save changes');
    await expect(frame.locator('.editdone')).toContainText('Added to 1 page: 1 white box.');
    await expect(frame.locator('.editdone')).toContainText('The words underneath are still in the file. To remove them for good, use Redact PDF.');
    // Exactly as the tool says: covered, not removed.
    expect(inspectPdf(file.path).pages[0].text).toBe('ALPHA page 1');
  });

  test('a picture is chosen once and placed with a tap, and text in another writing system goes in as a picture', async ({ page }) => {
    const frame = await openTool(page, 'edit-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await ready(frame, 3);
    // The picture chooser is the file box inside the editor's toolbar.
    await chooseFiles(frame, ['photo-wide.jpg'], '.editeditor .toolbar');
    await expect(frame.getByRole('button', { name: 'Picture' })).toHaveAttribute('aria-pressed', 'true');
    await tap(frame, 0.5, 0.5);
    await expect(frame.locator('.boxlayer__box.is-picture')).toHaveCount(1);

    await frame.getByRole('button', { name: 'Text', exact: true }).click();
    await tap(frame, 0.1, 0.8);
    await frame.getByLabel('Your text').fill('नमस्ते');
    const file = await makeAndSave(page, frame, 'Save changes');
    await expect(frame.locator('.editdone')).toContainText('Added to 1 page: 1 text, 1 picture.');
    await expect(frame.locator('.editdone')).toContainText('1 text was added as a picture of the words');
    const report = inspectPdf(file.path);
    expect(report.pages[0].text).toBe('ALPHA page 1');
    // The page had no pictures. Now it has the photo and the picture of the words.
    expect(report.pages[0].pictures).toBeGreaterThanOrEqual(2);
  });

  test('an item can be added without tapping the page, removed, and an empty text is not saved', async ({ page }) => {
    const frame = await openTool(page, 'edit-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await ready(frame, 3);
    await frame.getByRole('button', { name: 'Add in the middle' }).click();
    await expect(frame.locator('.boxlayer__box.is-text')).toHaveCount(1);
    if (await inPhoneEditor(frame)) {
      // On a phone Save says in the slim line what is missing, and saves nothing.
      await frame.locator('.pp__save').click();
      await expect(frame.locator('.pp__bars .studio__slim')).toHaveText('The text boxes are still empty. Type something in them, or remove them.');
      await frame.getByRole('button', { name: 'Remove the chosen item' }).click();
      await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
      await expect(frame.locator('.pp__bars .studio__slim')).toHaveText('Nothing is added yet.');
      return;
    }
    await frame.getByRole('button', { name: 'Save changes' }).click();
    await expect(frame.locator('.notice')).toContainText('The text boxes are still empty');
    await frame.getByRole('button', { name: 'Remove the chosen item' }).click();
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    await expect(frame.locator('.editstatus')).toHaveText('Nothing is added yet.');
    await expect(frame.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  test('a locked PDF asks for its password first', async ({ page }) => {
    const frame = await openTool(page, 'edit-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.getByRole('button', { name: 'Open' }).click();
    await ready(frame, 2);
  });
});
