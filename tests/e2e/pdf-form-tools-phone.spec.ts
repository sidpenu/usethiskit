// SPDX-License-Identifier: AGPL-3.0-or-later
// Compress PDF, Protect PDF, Unlock PDF, Remove PDF Metadata and PDF to Text on a phone (docs/DESIGN.md). Under 64rem,
// once a PDF is open, each is the dark editor that fills the screen: Back, the tool's name, a menu and a bright Save on
// top; a page of the PDF (or its words) in the middle; one slim line for the one thing the tool needs (the slider, the
// password, a few words); and a short bar or none. One press on Save saves the file. The saved files are read back with
// a separate program, as in each tool's own spec, which tests the computer's layout.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import { chooseFiles, fixture, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

const PASSWORD = 'four words in a row';
const ALL = '--- Page 1 ---\nALPHA page 1\n\n--- Page 2 ---\nALPHA page 2\n\n--- Page 3 ---\nALPHA page 3';
const opt = (frame: FrameLocator, id: string) => frame.locator(`.pp__bars .studio__opt[data-opt="${id}"]`);
const labels = (frame: FrameLocator) => frame.locator('.pp__bars .studio__opts .studio__optlabel');
const bar = (frame: FrameLocator) => frame.locator('.pp__bars .studio__opts');
const slim = (frame: FrameLocator) => frame.locator('.pp__bars .studio__slim');
const saveButton = (frame: FrameLocator) => frame.locator('.pp__save');
const texts = (path: string, password?: string) => inspectPdf(path, password).pages.map((p) => p.text);
const fileText = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

/** Opens a tool with a PDF: the editor takes the whole screen. */
async function openEditor(page: Page, id: string, file: string) {
  const frame = await openTool(page, id);
  await chooseFiles(frame, [file]);
  await expect(frame.locator('.ppage')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/is-editing/);
  return frame;
}
/** One press on Save: the file was made ahead of the press, so the press itself saves it. */
async function save(page: Page, frame: FrameLocator) {
  await expect(saveButton(frame)).toHaveAttribute('data-ready', 'true');
  return saved(page, () => saveButton(frame).click());
}

test.describe('The PDF tools with one setting, on a phone', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
  });

  test('Protect PDF: a page of the PDF, the password as the slim line shown as typed, no bar, and one press saves the locked copy', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'protect-pdf', 'alpha.pdf');
    await page.waitForTimeout(500);
    const screen = page.viewportSize()!;
    await expect(frame.locator('.pp__name')).toHaveText('Protect');
    await expect(frame.locator('.pp__view img[src]')).toBeVisible();
    await expect(frame.locator('.pp__pager > span')).toHaveText('Page 1 of 3');
    // One setting, so no bar: only the slim line, at the bottom of the screen.
    await expect(bar(frame)).toBeHidden();
    const line = (await slim(frame).boundingBox())!;
    expect(line.y + line.height).toBeGreaterThanOrEqual(screen.height - 12);
    for (const old of ['.lockform', '.lockstate', '.lockactions']) await expect(frame.locator(old).first()).toBeHidden();
    const field = slim(frame).getByLabel('Password', { exact: true });
    await expect(field).toHaveAttribute('type', 'text');
    // Nothing typed: Save brings the field to attention and saves nothing.
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(field).toBeFocused();
    await field.fill('four, words');
    await expect(frame.locator('.pp__problem')).toHaveText('A password cannot contain a comma here.');
    await saveButton(frame).click();
    expect(downloads).toBe(0);
    // The eye hides what is typed, and shows it again.
    await frame.getByRole('button', { name: 'Hide the password' }).click();
    await expect(field).toHaveAttribute('type', 'password');
    await frame.getByRole('button', { name: 'Hide the password' }).click();
    await expect(field).toHaveAttribute('type', 'text');
    await field.fill(PASSWORD);
    await expect(frame.locator('.pp__problem')).toBeHidden();
    const network = watchNetwork(page);
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-locked.pdf');
    const shut = inspectPdf(file.path);
    expect(shut.needsPassword).toBe(true);
    expect(shut.pages).toEqual([]);
    expect(texts(file.path, PASSWORD)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
    expect(network.requests).toEqual([]);
    await expect(frame.getByText('Your locked PDF is saved')).toBeVisible();
    await expect(frame.locator('.lockdone')).toContainText('refuses a wrong password and opens with yours');
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    const again = await saved(page, () => frame.getByRole('button', { name: 'Download again' }).click());
    expect(again.name).toBe('alpha-locked.pdf');
    expect(problems.list).toEqual([]);
  });

  test('Protect PDF: a PDF opened with its password gets a copy without one', async ({ page }) => {
    const frame = await openTool(page, 'protect-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.getByRole('button', { name: 'Open' }).click();
    await expect(frame.locator('.pp__view img[src]')).toBeVisible();
    await expect(slim(frame)).toHaveText('It opens with a password now. Save makes a copy without one.');
    const file = await save(page, frame);
    expect(file.name).toBe('locked-unlocked.pdf');
    expect(inspectPdf(file.path).needsPassword).toBe(false);
    await expect(frame.getByText('Your unlocked PDF is saved')).toBeVisible();
  });

  test('Unlock PDF: the right password shows the unlocked page, and one press saves a copy that opens without it', async ({ page }) => {
    const frame = await openTool(page, 'unlock-pdf');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.locator('.pwrow__input').fill('wrong');
    await frame.getByRole('button', { name: 'Open' }).click();
    await expect(frame.locator('.pwrow')).toContainText('That password did not work');
    await frame.locator('.pwrow__input').fill('open-sesame');
    await frame.locator('.pwrow__input').press('Enter');
    await expect(frame.locator('.ppage')).toBeVisible();
    await expect(frame.locator('.pp__name')).toHaveText('Unlock');
    await expect(frame.locator('.pp__view img[src]')).toBeVisible();
    await expect(slim(frame)).toHaveText('The password was right. Save makes a copy that opens without it.');
    await expect(bar(frame)).toBeHidden();
    const network = watchNetwork(page);
    const file = await save(page, frame);
    expect(file.name).toBe('locked-unlocked.pdf');
    const report = inspectPdf(file.path);
    expect(report.needsPassword).toBe(false);
    expect(report.pages.map((p) => p.text)).toEqual(['LOCKED page 1', 'LOCKED page 2']);
    expect(network.requests).toEqual([]);
    await expect(frame.getByText('Your unlocked PDF is saved')).toBeVisible();
    await expect(frame.locator('.unlockdone')).toContainText('it opens with no password and has every page');
    // A PDF that has no password is told so, and no editor opens for it.
    await frame.getByRole('button', { name: 'Unlock another PDF' }).click();
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.getByText('nothing to remove')).toBeVisible();
    await expect(frame.locator('.ppage')).toBeHidden();
  });

  test('Remove PDF Metadata: a few words say what was found, Details shows the list over the page, and Save removes it all', async ({ page }) => {
    const frame = await openEditor(page, 'remove-pdf-metadata', 'details.pdf');
    await expect(frame.locator('.pp__name')).toHaveText('Clean');
    await expect(frame.locator('.pp__view img[src]')).toBeVisible();
    await expect(slim(frame)).toHaveText(/^\d+ kinds of detail found\. Save removes them\.$/);
    await expect(labels(frame)).toHaveText(['Details', 'Attached']);
    await expect(opt(frame, 'attached')).toHaveAttribute('aria-pressed', 'true');
    await opt(frame, 'details').click();
    const list = frame.locator('.pp__over .metalist');
    for (const text of ['Salary review 2026', 'Priya Nair', 'WordMaker 12', 'private-notes.txt']) await expect(list).toContainText(text);
    await expect(frame.locator('.pp__view')).toBeHidden();
    await opt(frame, 'details').click();
    await expect(list).toBeHidden();
    const file = await save(page, frame);
    expect(file.name).toBe('details-clean.pdf');
    const after = inspectPdf(file.path);
    expect(after.info).toEqual({ title: '', author: '', creator: '', producer: '', created: '' });
    expect(after.attachments).toEqual([]);
    expect(after.pages.map((p) => p.text)).toEqual(['PAY page 1', 'PAY page 2']);
    await expect(frame.getByText('Your PDF is saved')).toBeVisible();
    await expect(frame.locator('.metadone')).toContainText('opened again and checked: none of them is left');
  });

  test('Remove PDF Metadata: attached files stay when Attached is off, and a PDF that says nothing is reported as fine', async ({ page }) => {
    const frame = await openEditor(page, 'remove-pdf-metadata', 'details.pdf');
    await opt(frame, 'attached').click();
    await expect(opt(frame, 'attached')).toHaveAttribute('aria-pressed', 'false');
    const file = await save(page, frame);
    const after = inspectPdf(file.path);
    expect(after.attachments).toEqual(['private-notes.txt']);
    expect(after.info.author).toBe('');
    await expect(frame.locator('.metadone')).toContainText('The 1 attached file you chose to keep is still inside');
    await frame.getByRole('button', { name: 'Choose another PDF' }).click();
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.notice')).toContainText('says nothing about itself');
    await expect(frame.locator('.ppage')).toBeHidden();
  });

  test('PDF to Text: the words fill the screen, the bar has the views and Copy, and Save saves the text file at once', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'pdf-to-text', 'alpha.pdf');
    await expect(frame.locator('.pp__name')).toHaveText('To text');
    await expect(labels(frame)).toHaveText(['All pages', 'One page', 'Marks', 'Copy']);
    const box = frame.locator('.pp__view').getByLabel('The words of the PDF');
    await expect(box).toHaveValue(ALL);
    await expect(slim(frame)).toHaveText('9 words on 3 pages.');
    // The words take the room between the bars.
    const [top, words, bars] = await Promise.all([frame.locator('.pp__top').boundingBox(), box.boundingBox(), frame.locator('.pp__bars').boundingBox()]);
    expect(words!.height).toBeGreaterThan((bars!.y - (top!.y + top!.height)) * 0.85);
    const network = watchNetwork(page);
    const file = await saved(page, () => saveButton(frame).click());
    expect(file.name).toBe('alpha.txt');
    expect(fileText(file.path)).toBe(ALL);
    expect(network.requests).toEqual([]);
    // No result screen: the editor stays, and says what was saved.
    await expect(slim(frame)).toHaveText('Saved as alpha.txt.');
    await expect(page.locator('html')).toHaveClass(/is-editing/);
    await opt(frame, 'marks').click();
    await expect(box).toHaveValue('ALPHA page 1\n\nALPHA page 2\n\nALPHA page 3');
    await opt(frame, 'one').click();
    await expect(labels(frame)).toHaveText(['All pages', 'One page', 'Copy this page']);
    await expect(frame.locator('.pp__pager > span')).toHaveText('Page 1 of 3');
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(box).toHaveValue('ALPHA page 2');
    const one = await saved(page, () => saveButton(frame).click());
    expect(one.name).toBe('alpha-page-2.txt');
    expect(fileText(one.path)).toBe('ALPHA page 2');
    await opt(frame, 'copy').click();
    await expect(labels(frame).last()).toHaveText(/^(Copied|Select and copy)$/);
    expect(problems.list).toEqual([]);
  });

  test('PDF to Text: a scanned PDF is told for what it is in place of the words, and a scanned page among typed ones is named', async ({ page }) => {
    let frame = await openEditor(page, 'pdf-to-text', 'scan-two.pdf');
    await expect(frame.locator('.pp__over')).toContainText('This PDF is made of pictures of pages');
    await expect(frame.locator('.pp__over')).toContainText('It does not read writing off a picture.');
    await expect(frame.locator('.notice-error')).toHaveCount(0);
    await expect(bar(frame)).toBeHidden();
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('There are no words to save.');
    expect(downloads).toBe(0);
    frame = await openEditor(page, 'pdf-to-text', 'mixed.pdf');
    await expect(slim(frame)).toContainText('6 words on 3 pages.');
    await expect(slim(frame)).toContainText('Page 2 is a picture and holds no words.');
    await expect(frame.locator('.pp__view').getByLabel('The words of the PDF')).toHaveValue('--- Page 1 ---\nTYPED page 1\n\n--- Page 2 ---\n\n--- Page 3 ---\nTYPED page 2');
  });

  test('Compress PDF: the page in the middle, the slider with the new size as the slim line, and one press saves the copy shown', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'compress-pdf', 'scan.pdf');
    await expect(frame.locator('.pp__name')).toHaveText('Compress');
    await expect(saveButton(frame)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    await expect(labels(frame)).toHaveText(['Compressed', 'Original', 'Zoom', 'Fit']);
    await expect(frame.locator('.pp__view .smallpreview__page[src]')).toBeVisible();
    const slider = slim(frame).locator('#small-step');
    await expect(slider).toHaveValue('50');
    const size = slim(frame).locator('.studio__slimvalue');
    await expect(size).toHaveText(/^[\d.,]+ [KM]B · −\d+%$/);
    const percent = async () => Number(((await size.innerText()).match(/−(\d+)%$/) ?? [])[1] ?? 0);
    const middle = await percent();
    await slider.fill('100');
    await expect(saveButton(frame)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
    await expect(async () => expect(await percent()).toBeGreaterThan(middle)).toPass();
    const smallest = await percent();
    const network = watchNetwork(page);
    const file = await save(page, frame);
    expect(file.name).toBe('scan-smaller.pdf');
    // The number on the screen is the saving of the file that was really saved.
    expect(Math.round((1 - statSync(file.path).size / statSync(fixture('scan.pdf')).size) * 100)).toBe(smallest);
    expect(inspectPdf(file.path).pageCount).toBe(1);
    expect(network.requests).toEqual([]);
    // The editor stays: the bar now has the file again, and the two versions can still be compared up close.
    await expect(opt(frame, 'again')).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/is-editing/);
    const again = await saved(page, () => opt(frame, 'again').click());
    expect(again.name).toBe('scan-smaller.pdf');
    await opt(frame, 'original').click();
    await expect(opt(frame, 'original')).toHaveAttribute('aria-pressed', 'true');
    await expect(frame.locator('.smallpreview__page')).toHaveAttribute('alt', 'Page 1, original');
    await expect(opt(frame, 'fit')).toBeDisabled();
    await opt(frame, 'zoom').click();
    await expect(frame.locator('.zoomview')).toHaveClass(/is-zoomed/);
    await opt(frame, 'fit').click();
    await expect(frame.locator('.zoomview')).not.toHaveClass(/is-zoomed/);
    expect(problems.list).toEqual([]);
  });

  test('Compress PDF: a PDF that cannot get smaller says why in place of the page, and a second PDF turns the screen into the list', async ({ page }) => {
    const frame = await openEditor(page, 'compress-pdf', 'tight.pdf');
    const nothing = frame.locator('.pp__over .smallnothing');
    await expect(nothing).toBeVisible({ timeout: 30_000 });
    await expect(nothing).toContainText('This PDF cannot be made noticeably smaller.');
    await expect(bar(frame)).toBeHidden();
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('This PDF cannot be made noticeably smaller.');
    expect(downloads).toBe(0);
    // Add more PDFs, from the menu: several PDFs keep their list, with the same slider.
    await frame.locator('.studio__menubtn').click();
    await expect(frame.getByRole('menuitem')).toHaveText(['Add more PDFs', 'Choose another PDF']);
    await frame.getByRole('menuitem', { name: 'Add more PDFs' }).click();
    await chooseFiles(frame, ['scan.pdf'], '.smallform:not(.manyform) .smallactions');
    await expect(frame.locator('.manyrow')).toHaveCount(2);
    await expect(frame.locator('.ppage')).toBeHidden();
    await expect(frame.locator('.manyform').getByLabel('Compress how much?')).toBeVisible();
  });

  test('Back closes at once when nothing was changed, and asks first when a password was typed', async ({ page }) => {
    const frame = await openEditor(page, 'protect-pdf', 'alpha.pdf');
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    await chooseFiles(frame, ['alpha.pdf']);
    await slim(frame).getByLabel('Password', { exact: true }).fill(PASSWORD);
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(labels(frame)).toHaveText(['Close', 'Keep editing']);
    await opt(frame, 'keep').click();
    await expect(slim(frame).getByLabel('Password', { exact: true })).toHaveValue(PASSWORD);
    await frame.locator('.studio__menubtn').click();
    await frame.getByRole('menuitem', { name: 'Choose another PDF' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
  });

  test('the words under the icons, the slim line, the name on top and Save fit in every language, in every tool', async ({ page }) => {
    test.setTimeout(240_000);
    const tools: [string, string, string[]][] = [
      ['compress-pdf', 'scan.pdf', []],
      ['protect-pdf', 'alpha.pdf', []],
      ['remove-pdf-metadata', 'details.pdf', ['details']],
      ['pdf-to-text', 'alpha.pdf', ['one']],
    ];
    for (const lang of ['', 'es/', 'fr/', 'hi/', 'ru/', 'ja/']) {
      for (const [id, file, taps] of tools) {
        const frame = await openTool(page, `${lang}${id}`);
        await chooseFiles(frame, [file]);
        await expect(frame.locator('.ppage')).toBeVisible();
        if (id === 'compress-pdf') await expect(saveButton(frame)).toHaveAttribute('data-ready', 'true', { timeout: 30_000 });
        for (const next of [null, ...taps]) {
          if (next) await opt(frame, next).click();
          const what = `${lang || 'en/'}${id}${next ? `, after ${next}` : ''}`;
          const cut = await frame.locator('.pp__bars .studio__optlabel, .pp__bars .studio__slimlabel, .pp__name').evaluateAll((all) =>
            all.filter((l) => l.getClientRects().length && l.scrollWidth > (l.classList.contains('studio__optlabel') ? l.parentElement!.clientWidth : l.clientWidth) + 1).map((l) => l.textContent),
          );
          expect(cut, what).toEqual([]);
          const saveBox = (await saveButton(frame).boundingBox())!;
          expect(saveBox.x + saveBox.width, what).toBeLessThanOrEqual(page.viewportSize()!.width);
          // The slim line never grows past three lines of words.
          const line = await slim(frame).boundingBox();
          if (line) expect(line.height, what).toBeLessThanOrEqual(96);
        }
      }
    }
  });
});

test('on a computer these tools are as before: no phone editor', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The computer layout.');
  for (const [id, file, shownPart] of [['protect-pdf', 'alpha.pdf', '.lockform'], ['remove-pdf-metadata', 'details.pdf', '.metalist'], ['pdf-to-text', 'alpha.pdf', '.wordsactions'], ['compress-pdf', 'scan.pdf', '.smallslider']]) {
    const frame = await openTool(page, id);
    await chooseFiles(frame, [file]);
    await expect(frame.locator(shownPart), id).toBeVisible();
    await expect(frame.locator('.pp__top'), id).toHaveCount(0);
    await expect(frame.locator('.ppage'), id).toHaveCount(0);
    await expect(page.locator('html'), id).not.toHaveClass(/is-editing/);
  }
});
