// SPDX-License-Identifier: AGPL-3.0-or-later
// The page-grid PDF tools on a phone (docs/DESIGN.md): under 64rem, once a file is open, each is a dark editor that
// fills the screen. A bar on top with Back, the tool's name, a menu and a bright Save; the files or the pages; at most
// one slim line; and one bar of options, icon over one word. One press on Save saves the file. Every job the
// computer's screen does is done here through the bar, and the saved files are read back with a separate program.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseFiles, colourOnPage, engineArrived, inspectImage, inspectPdf, openTool, pageLabels, readZip, saved, unpack, watchNetwork, watchProblems } from './helpers';

const opt = (frame: FrameLocator, id: string) => frame.locator(`.pp .studio__opt[data-opt="${id}"]`);
const labels = (frame: FrameLocator) => frame.locator('.pp .studio__opts .studio__optlabel');
const slim = (frame: FrameLocator) => frame.locator('.pp .studio__slim');
const card = (frame: FrameLocator, n: number) => frame.locator('.pp-card .pagecard__main').nth(n - 1);
const saveButton = (frame: FrameLocator) => frame.locator('.pp__save');
const clearPicked = (frame: FrameLocator) => frame.getByRole('button', { name: 'Clear the selection' }).click();
const texts = (path: string) => inspectPdf(path).pages.map((p) => p.text);

/** Opens a tool with files: the editor takes the whole screen. */
async function openEditor(page: Page, id: string, files: string[]) {
  const frame = await openTool(page, id);
  await chooseFiles(frame, files);
  await expect(frame.locator('.pp')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/is-editing/);
  return frame;
}
/** One press on Save: the file was made ahead of the press, so the press itself saves it. */
async function save(page: Page, frame: FrameLocator) {
  await expect(saveButton(frame)).toHaveAttribute('data-ready', 'true');
  return saved(page, () => saveButton(frame).click());
}
/** Adds files through the editor's own file box, after the bar's button said where they go. */
const addFiles = (frame: FrameLocator, names: string[]) => chooseFiles(frame, names, '.pp');

test.describe('The PDF tools on a phone', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
  });

  test('a file opens the editor over the whole screen: Back, the name and Save on top, the bar at the bottom', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'rotate-pdf', ['alpha.pdf']);
    // The editor takes the height the page gives it a moment after the page has made room.
    await page.waitForTimeout(500);
    const screen = page.viewportSize()!;
    for (const part of ['.a-top', '.tabbar', '.a-tool__body']) await expect(page.locator(part).first()).toBeHidden();
    const frameBox = (await page.locator('iframe.toolframe__frame').boundingBox())!;
    expect(frameBox.y).toBeLessThanOrEqual(1);
    expect(Math.abs(frameBox.height - screen.height)).toBeLessThanOrEqual(4);
    const top = (await frame.locator('.pp__top').boundingBox())!;
    const bars = (await frame.locator('.pp__bars').boundingBox())!;
    expect(top.y).toBeLessThanOrEqual(4);
    expect(bars.y + bars.height).toBeGreaterThanOrEqual(screen.height - 8);
    expect(bars.y + bars.height).toBeLessThanOrEqual(screen.height + 1);
    await expect(frame.getByRole('button', { name: 'Close the editor' })).toBeVisible();
    await expect(frame.locator('.pp__name')).toHaveText('Rotate');
    await expect(saveButton(frame)).toHaveText('Save');
    // One bar, no slim line, no heading and no paragraph. Nothing of the computer's screen is drawn.
    await expect(labels(frame)).toHaveText(['Left', 'Right', 'All left', 'All right', 'Undo', 'Arrange']);
    await expect(slim(frame)).toBeHidden();
    for (const old of ['.pdfbar', '.pdfoptions', '.pdffoot', '.pagecard__tools', '.pdftouchhint']) await expect(frame.locator(old)).toHaveCount(0);
    await expect(frame.locator('.pp h1, .pp h2, .pp h3')).toHaveCount(0);
    // Three pages across, and neither the page nor the editor scrolls sideways.
    const [a, b, c] = await Promise.all([1, 2, 3].map(async (n) => (await card(frame, n).boundingBox())!));
    expect(Math.abs(a.y - c.y)).toBeLessThanOrEqual(1);
    expect(b.x).toBeGreaterThan(a.x);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(await frame.locator('html').evaluate((html) => html.scrollWidth <= html.clientWidth)).toBe(true);
    expect(problems.list).toEqual([]);
  });

  test('Merge PDF: a picked file moves up, the name comes from the menu, and one press on Save saves it', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'merge-pdf', ['alpha.pdf', 'bravo.pdf']);
    await expect(labels(frame)).toHaveText(['Add', 'Sort', 'Up', 'Down', 'Remove']);
    await expect(frame.locator('.filerow__name')).toHaveText(['alpha.pdf', 'bravo.pdf']);
    await expect(frame.locator('.filerow').first()).toContainText('3 pages');
    // Nothing is picked: there is nothing to move or remove yet.
    await expect(opt(frame, 'up')).toBeDisabled();
    await expect(opt(frame, 'remove')).toBeDisabled();
    await frame.locator('.pp-file').nth(1).click();
    await expect(frame.locator('.pp-file').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await opt(frame, 'up').click();
    await expect(frame.locator('.filerow__name')).toHaveText(['bravo.pdf', 'alpha.pdf']);
    await frame.locator('.studio__menubtn').click();
    await frame.getByRole('menuitem', { name: 'File name' }).click();
    await frame.getByLabel('File name').fill('both parts');
    const network = watchNetwork(page);
    const file = await save(page, frame);
    expect(file.name).toBe('both parts.pdf');
    expect(texts(file.path)).toEqual(['BRAVO page 1', 'BRAVO page 2', 'ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
    expect(network.requests, 'merging and saving must not use the network').toEqual([]);
    // The result says it is saved, and the page is back: the work is safe.
    await expect(frame.getByText('Your PDF is saved')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    const again = await saved(page, () => frame.getByRole('button', { name: 'Download again' }).click());
    expect(again.name).toBe('both parts.pdf');
    // Back to the files: the editor is there again, with the files as they were.
    await frame.getByRole('button', { name: 'Back to files' }).click();
    await expect(frame.locator('.filerow__name')).toHaveText(['bravo.pdf', 'alpha.pdf']);
    await expect(page.locator('html')).toHaveClass(/is-editing/);
    expect(problems.list).toEqual([]);
  });

  test('Merge PDF: sorts by name, removes a file, asks for a password, and says what is missing with one file', async ({ page }) => {
    const frame = await openEditor(page, 'merge-pdf', ['charlie.pdf', 'bravo.pdf', 'locked.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(2);
    await expect(frame.locator('.pwrow')).toContainText('locked with a password');
    await frame.getByLabel('Password for locked.pdf').fill('wrong');
    await frame.getByRole('button', { name: 'Unlock' }).click();
    await expect(frame.locator('.pwrow')).toContainText('That password did not work');
    await frame.getByLabel('Password for locked.pdf').fill('open-sesame');
    await frame.getByRole('button', { name: 'Unlock' }).click();
    await expect(frame.locator('.filerow__name')).toHaveText(['charlie.pdf', 'bravo.pdf', 'locked.pdf']);
    await opt(frame, 'sort').click();
    await expect(frame.locator('.filerow__name')).toHaveText(['bravo.pdf', 'charlie.pdf', 'locked.pdf']);
    await frame.locator('.pp-file').nth(1).click();
    await opt(frame, 'remove').click();
    await expect(frame.locator('.filerow__name')).toHaveText(['bravo.pdf', 'locked.pdf']);
    const file = await save(page, frame);
    const result = inspectPdf(file.path);
    expect(result.needsPassword).toBe(false);
    expect(result.pages.map((p) => p.text)).toEqual(['BRAVO page 1', 'BRAVO page 2', 'LOCKED page 1', 'LOCKED page 2']);
    // With one file there is nothing to merge: Save says so in the slim line, and saves nothing.
    await frame.getByRole('button', { name: 'Start again' }).click();
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(1);
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('Add at least one more PDF to merge.');
    await opt(frame, 'add').click();
    await addFiles(frame, ['bravo.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(2);
    await expect(slim(frame)).toBeHidden();
    expect(downloads).toBe(0);
  });

  test('Split PDF: typed and tapped pages become one PDF', async ({ page }) => {
    const frame = await openEditor(page, 'split-pdf', ['long.pdf']);
    await expect(labels(frame)).toHaveText(['Pick', 'Each page', 'Every N', 'Ranges', 'All', 'Arrange']);
    await expect(opt(frame, 'make-one')).toHaveAttribute('aria-pressed', 'true');
    await expect(frame.locator('.pp-card')).toHaveCount(12);
    await opt(frame, 'ranges').click();
    await frame.getByLabel('Pages', { exact: true }).fill('2-3');
    await frame.getByLabel('Pages', { exact: true }).press('Enter');
    await expect(frame.locator('.pp-card.is-marked')).toHaveCount(2);
    await card(frame, 9).click();
    await expect(frame.locator('.pp-card.is-marked')).toHaveCount(3);
    const file = await save(page, frame);
    expect(file.name).toBe('long-pages.pdf');
    expect(texts(file.path)).toEqual(['LONG page 2', 'LONG page 3', 'LONG page 9']);
  });

  test('Split PDF: each page as its own file, and every few pages, each saved as one ZIP in one press', async ({ page }, testInfo) => {
    let frame = await openEditor(page, 'split-pdf', ['alpha.pdf']);
    await opt(frame, 'make-each').click();
    const zip = await save(page, frame);
    expect(zip.name).toBe('alpha-split.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['alpha-page-1.pdf', 'alpha-page-2.pdf', 'alpha-page-3.pdf']);
    for (const [i, entry] of entries.entries()) expect(texts(unpack(testInfo, entry))).toEqual([`ALPHA page ${i + 1}`]);
    // The result lists the files, and each can be saved on its own.
    await expect(frame.getByText('Your 3 PDFs are ready')).toBeVisible();
    const one = await saved(page, () => frame.getByRole('button', { name: 'Download alpha-page-2.pdf' }).click());
    expect(texts(one.path)).toEqual(['ALPHA page 2']);

    frame = await openEditor(page, 'split-pdf', ['long.pdf']);
    await opt(frame, 'make-every').click();
    await expect(slim(frame).locator('.studio__slimvalue')).toHaveText('Split into 6 files');
    await frame.getByLabel('Pages in each file').click();
    await frame.getByLabel('Pages in each file').press('ControlOrMeta+a');
    await frame.getByLabel('Pages in each file').pressSequentially('5');
    await expect(slim(frame).locator('.studio__slimvalue')).toHaveText('Split into 3 files');
    const parts = readZip((await save(page, frame)).path);
    expect(parts.map((e) => e.name)).toEqual(['long-part-1-pages-1-5.pdf', 'long-part-2-pages-6-10.pdf', 'long-part-3-pages-11-12.pdf']);
    expect(parts.map((e) => inspectPdf(unpack(testInfo, e)).pageCount)).toEqual([5, 5, 2]);
    expect(texts(unpack(testInfo, parts[2]))).toEqual(['LONG page 11', 'LONG page 12']);
  });

  test('Organize PDF: picked pages are moved, turned and deleted from the bar, and saved that way', async ({ page }) => {
    const frame = await openEditor(page, 'organize-pdf', ['alpha.pdf']);
    await expect(labels(frame)).toHaveText(['Turn', 'Delete', 'Move', 'Add', 'Blank', 'All']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    await expect(opt(frame, 'turn')).toBeDisabled();
    await expect(frame.locator('.pagecard__img:not([hidden])')).toHaveCount(3);
    await card(frame, 3).click();
    await expect(slim(frame)).toContainText('1 page picked');
    await opt(frame, 'move').click();
    await expect(slim(frame)).toHaveText('Tap the arrow where the pages should go.');
    await frame.getByRole('button', { name: 'Move them here, before page 1', exact: true }).click();
    await expect(pageLabels(frame)).toHaveText(['3', '1', '2']);
    await clearPicked(frame);
    await expect(slim(frame)).toBeHidden();
    await card(frame, 2).click();
    await opt(frame, 'turn').click();
    await expect(frame.locator('.pp-card').nth(1).locator('.pagecard__img')).toHaveAttribute('data-turn', '90');
    await clearPicked(frame);
    await card(frame, 3).click();
    await opt(frame, 'delete').click();
    await expect(pageLabels(frame)).toHaveText(['3', '1']);
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-organized.pdf');
    expect(inspectPdf(file.path).pages.map((p) => [p.text, p.turn])).toEqual([['ALPHA page 3', 0], ['ALPHA page 1', 90]]);
  });

  test('Organize PDF: pages of two files are mixed, a blank page is added, a move is cancelled, and deleting all starts over', async ({ page }) => {
    const frame = await openEditor(page, 'organize-pdf', ['alpha.pdf', 'bravo.pdf']);
    await expect(pageLabels(frame)).toHaveText(['A1', 'A2', 'A3', 'B1', 'B2']);
    await card(frame, 4).click();
    await opt(frame, 'move').click();
    await opt(frame, 'cancel').click();
    await expect(pageLabels(frame)).toHaveText(['A1', 'A2', 'A3', 'B1', 'B2']);
    await opt(frame, 'move').click();
    await frame.getByRole('button', { name: 'Move them here, before page 1 of file A', exact: true }).click();
    await clearPicked(frame);
    await opt(frame, 'blank').click();
    await expect(pageLabels(frame)).toHaveText(['B1', 'A1', 'A2', 'A3', 'B2', 'Blank']);
    const file = await save(page, frame);
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => p.text)).toEqual(['BRAVO page 1', 'ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3', 'BRAVO page 2', '']);
    expect(result.pages[5]).toMatchObject({ width: 595, height: 842 });
    await frame.getByRole('button', { name: 'Back to pages' }).click();
    await opt(frame, 'all').click();
    await expect(slim(frame)).toContainText('6 pages picked');
    await opt(frame, 'delete').click();
    await expect(frame.locator('.drop')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
  });

  test('Delete PDF Pages: tapped and typed pages are removed, and it will not remove every page', async ({ page }) => {
    const frame = await openEditor(page, 'delete-pdf-pages', ['long.pdf']);
    await expect(labels(frame)).toHaveText(['All', 'Ranges', 'Arrange']);
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('Tap the pages you want to remove.');
    await card(frame, 2).click();
    await expect(card(frame, 2)).toHaveAttribute('aria-pressed', 'true');
    await expect(slim(frame)).toContainText('1 page to remove');
    // The field shows what is marked, so it can be added to.
    await opt(frame, 'ranges').click();
    await expect(frame.getByLabel('Pages to remove')).toHaveValue('2');
    await frame.getByLabel('Pages to remove').fill('2, 9000');
    await frame.getByRole('button', { name: 'Select', exact: true }).click();
    await expect(frame.locator('.pp__problem')).toHaveText('Use page numbers from 1 to 12, for example 1-3, 7.');
    await frame.getByLabel('Pages to remove').fill('2, 5-7, 12');
    await frame.getByLabel('Pages to remove').press('Enter');
    await expect(frame.locator('.pp-card.is-marked')).toHaveCount(5);
    // Every page marked: a PDF needs one page, and Save says so.
    await opt(frame, 'ranges').click();
    await opt(frame, 'all').click();
    await expect(frame.locator('.pp-card.is-marked')).toHaveCount(12);
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('A PDF needs at least one page. Keep one.');
    expect(downloads).toBe(0);
    await opt(frame, 'all').click();
    await expect(frame.locator('.pp-card.is-marked')).toHaveCount(0);
    for (const n of [2, 5, 6, 7, 12]) await card(frame, n).click();
    await expect(slim(frame)).toContainText('5 pages to remove');
    const file = await save(page, frame);
    expect(file.name).toBe('long-pages-removed.pdf');
    expect(texts(file.path)).toEqual([1, 3, 4, 8, 9, 10, 11].map((n) => `LONG page ${n}`));
  });

  test('Delete PDF Pages: Arrange moves and turns pages, and they are saved that way next to the pages removed', async ({ page }) => {
    const frame = await openEditor(page, 'delete-pdf-pages', ['long.pdf']);
    await opt(frame, 'arrange').click();
    await expect(labels(frame)).toHaveText(['Done', 'Turn', 'Move', 'All']);
    await card(frame, 3).click();
    await opt(frame, 'move').click();
    await frame.getByRole('button', { name: 'Move them here, before page 1', exact: true }).click();
    await expect(pageLabels(frame).first()).toHaveText('3');
    await clearPicked(frame);
    await card(frame, 2).click();
    await opt(frame, 'turn').click();
    await opt(frame, 'done').click();
    await expect(labels(frame)).toHaveText(['All', 'Ranges', 'Arrange']);
    // Now a tap marks a page for removal again: pages 2 and 4.
    await card(frame, 3).click();
    await card(frame, 4).click();
    const result = inspectPdf((await save(page, frame)).path);
    expect(result.pageCount).toBe(10);
    expect(result.pages.slice(0, 4).map((p) => [p.text, p.turn])).toEqual([['LONG page 3', 0], ['LONG page 1', 90], ['LONG page 5', 0], ['LONG page 6', 0]]);
  });

  test('Delete PDF Pages keeps notes, links and bookmarks on the pages that stay', async ({ page }) => {
    const frame = await openEditor(page, 'delete-pdf-pages', ['rich.pdf']);
    await card(frame, 3).click();
    const result = inspectPdf((await save(page, frame)).path);
    expect(result.pageCount).toBe(2);
    expect(result.pages[0].notes).toEqual(['Highlight', 'Text']);
    expect(result.pages[0].links).toContain('https://example.com/');
    expect(result.pages[1].fields).toBe(1);
    expect(result.bookmarks).toContain('Chapter One');
  });

  test('Add Pages to PDF: pages of another PDF go before the picked page, a blank page at the end', async ({ page }) => {
    const frame = await openEditor(page, 'add-pages-to-pdf', ['alpha.pdf']);
    await expect(labels(frame)).toHaveText(['Add', 'Blank', 'Turn', 'Delete', 'Move', 'All']);
    // Nothing has been added yet, so there is nothing to save.
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('Tap Add or Blank to put new pages in.');
    expect(downloads).toBe(0);
    await card(frame, 2).click();
    await expect(slim(frame)).toContainText('1 page picked · new pages go before it');
    await opt(frame, 'add').click();
    await addFiles(frame, ['bravo.pdf']);
    await expect(pageLabels(frame)).toHaveText(['A1', 'B1', 'B2', 'A2', 'A3']);
    await clearPicked(frame);
    await opt(frame, 'blank').click();
    await expect(pageLabels(frame)).toHaveText(['A1', 'B1', 'B2', 'A2', 'A3', 'Blank']);
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-with-added-pages.pdf');
    expect(texts(file.path)).toEqual(['ALPHA page 1', 'BRAVO page 1', 'BRAVO page 2', 'ALPHA page 2', 'ALPHA page 3', '']);
  });

  test('Add Pages to PDF: a blank page takes the size of the page before it, and can be taken out again', async ({ page }) => {
    let frame = await openEditor(page, 'add-pages-to-pdf', ['charlie.pdf']);
    await opt(frame, 'blank').click();
    await expect(pageLabels(frame)).toHaveText(['1', 'Blank']);
    expect(inspectPdf((await save(page, frame)).path).pages.map((p) => [p.width, p.height])).toEqual([[842, 595], [842, 595]]);

    frame = await openEditor(page, 'add-pages-to-pdf', ['bravo.pdf']);
    await card(frame, 1).click();
    await opt(frame, 'blank').click();
    await expect(pageLabels(frame)).toHaveText(['Blank', '1', '2']);
    await clearPicked(frame);
    await card(frame, 1).click();
    await opt(frame, 'delete').click();
    await expect(pageLabels(frame)).toHaveText(['1', '2']);
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('Tap Add or Blank to put new pages in.');
  });

  test('Rotate PDF: a tap turns a page the way the bar says, all can be turned, and the turns are saved', async ({ page }) => {
    const frame = await openEditor(page, 'rotate-pdf', ['alpha.pdf']);
    await expect(opt(frame, 'right')).toHaveAttribute('aria-pressed', 'true');
    await saveButton(frame).click();
    await expect(slim(frame)).toHaveText('Tap a page to turn it.');
    await card(frame, 1).click();
    await expect(frame.locator('.pagecard__img').first()).toHaveAttribute('data-turn', '90');
    await expect(slim(frame)).toHaveText('1 page turned.');
    await opt(frame, 'all-right').click();
    await expect(frame.locator('.pagecard__img').first()).toHaveAttribute('data-turn', '180');
    // Left: a tap now turns a page the other way.
    await opt(frame, 'left').click();
    await expect(opt(frame, 'left')).toHaveAttribute('aria-pressed', 'true');
    await card(frame, 3).click();
    await expect(frame.locator('.pagecard__img').nth(2)).toHaveAttribute('data-turn', '0');
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-rotated.pdf');
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => p.turn)).toEqual([180, 90, 0]);
    expect(result.pages.map((p) => [p.width, p.height])).toEqual([[595, 842], [842, 595], [595, 842]]);
    expect(result.pages.map((p) => p.text.replace(/\s+/g, ' '))).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
  });

  test('Rotate PDF: turns can be undone, a page can be moved and deleted in Arrange, and nothing else in the file changes', async ({ page }) => {
    const frame = await openEditor(page, 'rotate-pdf', ['rich.pdf']);
    await expect(opt(frame, 'undo')).toBeDisabled();
    await opt(frame, 'all-left').click();
    await opt(frame, 'undo').click();
    await expect(slim(frame)).toBeHidden();
    await card(frame, 3).click();
    const result = inspectPdf((await save(page, frame)).path);
    expect(result.pages.map((p) => p.turn)).toEqual([0, 0, 90]);
    expect(result.pages[0].notes).toEqual(['Highlight', 'Text']);
    expect(result.pages[0].links).toEqual(['https://example.com/', 'page 2']);
    expect(result.pages[1].fields).toBe(1);
    expect(result.bookmarks).toEqual(['Chapter One', 'Chapter Two']);

    const other = await openEditor(page, 'rotate-pdf', ['alpha.pdf']);
    await opt(other, 'arrange').click();
    await expect(labels(other)).toHaveText(['Done', 'Move', 'Delete', 'All']);
    await card(other, 3).click();
    await opt(other, 'move').click();
    await other.getByRole('button', { name: 'Move them here, before page 1', exact: true }).click();
    await clearPicked(other);
    await card(other, 3).click();
    await opt(other, 'delete').click();
    await opt(other, 'done').click();
    // Moving a page alone is enough to save.
    expect(texts((await save(page, other)).path)).toEqual(['ALPHA page 3', 'ALPHA page 1']);
  });

  test('PDF to JPG: every page as a JPG in one ZIP, and one picked page as a small PNG', async ({ page }, testInfo) => {
    let frame = await openEditor(page, 'pdf-to-jpg', ['alpha.pdf']);
    await expect(labels(frame)).toHaveText(['JPG', 'PNG', 'Small', 'Good', 'Print', 'All', 'Ranges', 'Arrange']);
    await expect(frame.locator('.pp-card.is-marked')).toHaveCount(3);
    await expect(slim(frame)).toContainText('3 pages picked');
    const zip = await save(page, frame);
    expect(zip.name).toBe('alpha-pictures.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['alpha-page-1.jpg', 'alpha-page-2.jpg', 'alpha-page-3.jpg']);
    const picture = inspectImage(unpack(testInfo, entries[0]));
    expect(picture.jpeg).toBe(true);
    // An A4 page at the "Good" size, 150 dots per inch.
    expect(Math.abs(picture.width - 1240)).toBeLessThanOrEqual(1);
    expect(Math.abs(picture.height - 1754)).toBeLessThanOrEqual(1);

    frame = await openEditor(page, 'pdf-to-jpg', ['alpha.pdf']);
    await opt(frame, 'all').click();
    await expect(frame.locator('.pp-card.is-marked')).toHaveCount(0);
    await card(frame, 2).click();
    await opt(frame, 'png').click();
    await opt(frame, 'size-96').click();
    const file = await save(page, frame);
    expect(file.name).toBe('alpha-page-2.png');
    const small = inspectImage(file.path);
    expect(small.png).toBe(true);
    expect(Math.abs(small.width - 794)).toBeLessThanOrEqual(1);
  });

  test('PDF to JPG: a page turned in Arrange comes out as a turned picture', async ({ page }, testInfo) => {
    const frame = await openEditor(page, 'pdf-to-jpg', ['alpha.pdf']);
    await opt(frame, 'arrange').click();
    await card(frame, 2).click();
    await opt(frame, 'turn').click();
    await opt(frame, 'done').click();
    // Page 3 is left out with a tap.
    await card(frame, 3).click();
    const entries = readZip((await save(page, frame)).path);
    expect(entries.map((e) => e.name)).toEqual(['alpha-page-1.jpg', 'alpha-page-2.jpg']);
    const upright = inspectImage(unpack(testInfo, entries[0]));
    const turned = inspectImage(unpack(testInfo, entries[1]));
    expect(upright.height).toBeGreaterThan(upright.width);
    expect([turned.width, turned.height]).toEqual([upright.height, upright.width]);
  });

  test('JPG to PDF: one page for each picture; on A4 paper in a new order, with a turn and a name', async ({ page }) => {
    let frame = await openEditor(page, 'jpg-to-pdf', ['photo-wide.jpg', 'photo-tall.png', 'photo-sideways.jpg']);
    await expect(labels(frame)).toHaveText(['Add', 'Sort', 'Turn', 'Delete', 'Move', 'Paper', 'All']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    await expect(frame.locator('.pagecard__img:not([hidden])')).toHaveCount(3);
    const network = watchNetwork(page);
    const file = await save(page, frame);
    expect(file.name).toBe('pictures.pdf');
    const result = inspectPdf(file.path);
    // 640 x 400 and 300 x 500 pixels at 96 per inch. The third was taken with the phone held sideways.
    expect(result.pages.map((p) => [p.width, p.height])).toEqual([[480, 300], [225, 375], [300, 450]]);
    expect(result.pages.map((p) => p.pictures)).toEqual([1, 1, 1]);
    expect(network.requests).toEqual([]);

    frame = await openEditor(page, 'jpg-to-pdf', ['photo-wide.jpg', 'photo-tall.png']);
    await opt(frame, 'paper').click();
    await expect(labels(frame)).toHaveText(['Back', 'Picture', 'A4', 'Letter']);
    await opt(frame, 'paper-a4').click();
    await expect(labels(frame)).toHaveText(['Back', 'Picture', 'A4', 'Letter', 'No edge', 'Small edge', 'Wide edge']);
    await opt(frame, 'back').click();
    await card(frame, 2).click();
    await opt(frame, 'move').click();
    await expect(slim(frame)).toHaveText('Tap the arrow where the pictures should go.');
    await frame.getByRole('button', { name: 'Move them here, before picture 1', exact: true }).click();
    await clearPicked(frame);
    // Turn the wide picture upright.
    await card(frame, 2).click();
    await opt(frame, 'turn').click();
    await frame.locator('.studio__menubtn').click();
    await frame.getByRole('menuitem', { name: 'File name' }).click();
    await frame.getByLabel('File name').fill('holiday');
    const paper = await save(page, frame);
    expect(paper.name).toBe('holiday.pdf');
    expect(inspectPdf(paper.path).pages.map((p) => [p.width, p.height])).toEqual([[595, 842], [595, 842]]);
  });

  test('JPG to PDF: a WebP is taken, a file that is no picture is left out by name', async ({ page }) => {
    const frame = await openEditor(page, 'jpg-to-pdf', ['tiny.webp', 'notes.txt']);
    await expect(frame.locator('.pp__notes .notice').filter({ hasText: 'notes.txt' })).toContainText('not a JPG, PNG or WebP picture');
    await expect(pageLabels(frame)).toHaveText(['1']);
    const file = await save(page, frame);
    expect(file.name).toBe('tiny.pdf');
    expect(inspectPdf(file.path).pages[0].pictures).toBe(1);
  });

  test('Scan to PDF: grey from the start, Colour keeps the colours, and the small pages show the look', async ({ page }) => {
    let frame = await openEditor(page, 'scan-to-pdf', ['page-1.png', 'page-2.png', 'page-3.png']);
    await expect(labels(frame)).toHaveText(['Add', 'Grey', 'B&W', 'Colour', 'Sort', 'Turn', 'Delete', 'Move', 'Paper', 'All']);
    await expect(opt(frame, 'look-grey')).toHaveAttribute('aria-pressed', 'true');
    const file = await save(page, frame);
    expect(file.name).toBe('pictures.pdf');
    const report = inspectPdf(file.path);
    expect(report.pages.map((p) => [p.width, p.height])).toEqual([[450, 600], [450, 600], [450, 600]]);
    const pages = [0, 1, 2].map((i) => colourOnPage(file.path, i));
    for (const [i, p] of pages.entries()) {
      expect(p.count, `page ${i + 1} has no coloured dots`).toBe(0);
      expect(p.tones.light / (p.tones.light + p.tones.middle + p.tones.dark), `page ${i + 1} is mostly white`).toBeGreaterThan(0.6);
    }
    // The pages are in the order shown: 3, 6 and 9 lines of writing.
    expect(pages[1].tones.dark).toBeGreaterThan(pages[0].tones.dark * 1.5);
    expect(pages[2].tones.dark).toBeGreaterThan(pages[1].tones.dark * 1.3);

    frame = await openEditor(page, 'scan-to-pdf', ['page-2.png']);
    const shown = async () => (await frame.locator('.pagecard__img:not([hidden])').first().getAttribute('src')) ?? '';
    await expect(frame.locator('.pagecard__img:not([hidden])')).toHaveCount(1);
    const grey = await shown();
    await opt(frame, 'look-photo').click();
    await expect(opt(frame, 'look-photo')).toHaveAttribute('aria-pressed', 'true');
    // The small page is drawn again in the new look.
    await expect.poll(shown).not.toBe(grey);
    const colour = await save(page, frame);
    expect(colour.name).toBe('page-2.pdf');
    expect(colourOnPage(colour.path, 0).count).toBeGreaterThan(5000);
    await frame.getByRole('button', { name: 'Back to pictures' }).click();
    await opt(frame, 'look-ink').click();
    const ink = colourOnPage((await save(page, frame)).path, 0);
    expect(ink.count).toBe(0);
    expect(ink.tones.middle).toBeLessThan((ink.tones.light + ink.tones.dark) * 0.02);
  });

  test('pressed before the file is made, Save says Preparing, then the result offers Download, and one more tap saves', async ({ page }) => {
    const frame = await openEditor(page, 'scan-to-pdf', ['page-1.png', 'page-2.png']);
    await expect(saveButton(frame)).toHaveAttribute('data-ready', 'true');
    // The browser writes pictures slowly from now on, as a slow phone does.
    await frame.locator('body').evaluate(() => {
      const write = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, ...args: Parameters<HTMLCanvasElement['toBlob']>) {
        setTimeout(() => write.apply(this, args), 1500);
      };
    });
    let downloads = 0;
    page.on('download', () => downloads++);
    await opt(frame, 'look-ink').click();
    await expect(saveButton(frame)).toHaveAttribute('data-ready', 'false');
    await saveButton(frame).click();
    await expect(saveButton(frame)).toHaveText('Preparing…');
    await expect(saveButton(frame)).toBeDisabled();
    await expect(slim(frame)).toHaveText('Preparing…');
    // Once made, the result offers Download. Nothing was saved behind the person's back.
    await expect(frame.getByText('Your PDF is ready')).toBeVisible({ timeout: 20_000 });
    expect(downloads).toBe(0);
    await expect(page.locator('html')).toHaveClass(/is-editing/);
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download', exact: true }).click());
    expect(file.name).toBe('pictures.pdf');
    expect(inspectPdf(file.path).pageCount).toBe(2);
    expect(downloads).toBe(1);
  });

  test('a large job is not made ahead: Save prepares it, then Download saves it', async ({ page }) => {
    // Twelve pages for print are too much to draw after every tap.
    const frame = await openEditor(page, 'pdf-to-jpg', ['long.pdf']);
    await opt(frame, 'size-300').click();
    await page.waitForTimeout(1500);
    await expect(saveButton(frame)).toHaveAttribute('data-ready', 'false');
    let downloads = 0;
    page.on('download', () => downloads++);
    await saveButton(frame).click();
    await expect(frame.getByText('Your 12 pictures are ready')).toBeVisible({ timeout: 60_000 });
    expect(downloads).toBe(0);
    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all 12 as ZIP' }).click());
    expect(readZip(zip.path)).toHaveLength(12);
  });

  test('Back: with nothing changed it closes at once; with a change it asks in the bar first', async ({ page }) => {
    const frame = await openEditor(page, 'rotate-pdf', ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    await chooseFiles(frame, ['alpha.pdf']);
    await card(frame, 1).click();
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(labels(frame)).toHaveText(['Close', 'Keep editing']);
    await expect(slim(frame)).toHaveText('Changes you have not saved are lost. Your original files are not changed.');
    await opt(frame, 'keep').click();
    await expect(labels(frame)).toHaveText(['Left', 'Right', 'All left', 'All right', 'Undo', 'Arrange']);
    await expect(frame.locator('.pagecard__img').first()).toHaveAttribute('data-turn', '90');
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await opt(frame, 'close').click();
    await expect(frame.locator('.drop')).toBeVisible();
  });

  test('the menu: the file name, another PDF, and Start again; with a long file Save stays on top', async ({ page }) => {
    const frame = await openEditor(page, 'delete-pdf-pages', ['big.pdf']);
    await expect(frame.locator('.pp-card')).toHaveCount(80);
    // The pages scroll inside the editor: Save and the bar stay where they are.
    await frame.locator('.pp-card').last().scrollIntoViewIfNeeded();
    await expect(saveButton(frame)).toBeInViewport();
    await expect(frame.locator('.pp__bars')).toBeInViewport();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await frame.locator('.studio__menubtn').click();
    await expect(frame.getByRole('menuitem')).toHaveText(['File name', 'Use another PDF', 'Start again']);
    await page.keyboard.press('Escape');
    await expect(frame.getByRole('menu')).toBeHidden();
    await frame.locator('.studio__menubtn').click();
    await frame.getByRole('menuitem', { name: 'Use another PDF' }).click();
    await addFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.pp-card')).toHaveCount(3);
    await frame.locator('.studio__menubtn').click();
    await frame.getByRole('menuitem', { name: 'Start again' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
  });

  test('the bar is a toolbar: one stop for Tab, and the arrow keys, Home and End move along it', async ({ page }) => {
    const frame = await openEditor(page, 'organize-pdf', ['alpha.pdf']);
    await card(frame, 1).click();
    await opt(frame, 'turn').focus();
    await page.keyboard.press('ArrowRight');
    await expect(opt(frame, 'delete')).toBeFocused();
    await page.keyboard.press('End');
    await expect(opt(frame, 'all')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(opt(frame, 'turn')).toBeFocused();
    expect(await frame.locator('.pp .studio__opt[tabindex="0"]').count()).toBe(1);
  });

  test('the words under the icons, the name on top and Save fit in every language, in every tool', async ({ page }) => {
    test.setTimeout(240_000);
    const tools: [string, string[], string[]][] = [
      ['merge-pdf', ['alpha.pdf', 'bravo.pdf'], []],
      ['split-pdf', ['alpha.pdf'], ['make-every', 'arrange']],
      ['organize-pdf', ['alpha.pdf'], []],
      ['delete-pdf-pages', ['alpha.pdf'], ['ranges']],
      ['add-pages-to-pdf', ['alpha.pdf'], []],
      ['rotate-pdf', ['alpha.pdf'], []],
      ['pdf-to-jpg', ['alpha.pdf'], []],
      ['scan-to-pdf', ['page-1.png'], ['paper', 'paper-a4']],
      ['jpg-to-pdf', ['photo-wide.jpg'], []],
    ];
    for (const lang of ['', 'es/', 'fr/', 'hi/', 'ru/', 'ja/']) {
      for (const [id, files, taps] of tools) {
        const frame = await openTool(page, `${lang}${id}`);
        await chooseFiles(frame, files);
        await expect(frame.locator('.pp')).toBeVisible();
        for (const tap of [null, ...taps]) {
          if (tap) await opt(frame, tap).click();
          const what = `${lang || 'en/'}${id}${tap ? `, after ${tap}` : ''}`;
          const cut = await frame.locator('.pp .studio__optlabel, .pp .studio__slimlabel, .pp__name').evaluateAll((all) =>
            all.filter((l) => l.getClientRects().length && l.scrollWidth > (l.classList.contains('studio__optlabel') ? l.parentElement!.clientWidth : l.clientWidth) + 1).map((l) => l.textContent),
          );
          expect(cut, what).toEqual([]);
          // A word under an icon takes two lines at most.
          const tall = await frame.locator('.pp .studio__optlabel').evaluateAll((all) => all.filter((l) => l.getClientRects().length && l.getBoundingClientRect().height > parseFloat(getComputedStyle(l).lineHeight) * 2 + 1).map((l) => l.textContent));
          expect(tall, what).toEqual([]);
          const saveBox = (await saveButton(frame).boundingBox())!;
          expect(saveBox.x + saveBox.width, what).toBeLessThanOrEqual(page.viewportSize()!.width);
        }
      }
    }
  });
  // ----- what the computer's tests of these tools check, on a phone (they do not run there: the layout differs) -----

  test('Merge PDF: files it cannot use are named with the reason, and a damaged one is never taken silently', async ({ page }) => {
    const frame = await openEditor(page, 'merge-pdf', ['alpha.pdf', 'picture-named.pdf', 'empty.pdf', 'cut-short.pdf']);
    const notes = frame.locator('.pp__notes .notice');
    await expect(notes.filter({ hasText: 'picture-named.pdf' })).toContainText('not a PDF');
    await expect(notes.filter({ hasText: 'empty.pdf' })).toContainText('empty');
    // A damaged file is either refused with a reason or repaired and flagged.
    const warning = notes.filter({ hasText: 'cut-short.pdf' });
    await expect(warning).toHaveCount(1);
    if (await frame.locator('.filerow').filter({ hasText: 'cut-short.pdf' }).count()) await expect(warning).toContainText('damaged');
    await expect(frame.locator('.filerow').filter({ hasText: 'alpha.pdf' })).toHaveCount(1);
    await expect(frame.locator('.filerow').filter({ hasText: /picture-named|empty\.pdf/ })).toHaveCount(0);
  });

  test('Merge PDF and Scan to PDF keep working with the connection off, and one press still saves', async ({ page, context }) => {
    let frame = await openEditor(page, 'merge-pdf', ['charlie.pdf']);
    await engineArrived(page);
    await context.setOffline(true);
    await opt(frame, 'add').click();
    await addFiles(frame, ['alpha.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(2);
    const merged = inspectPdf((await save(page, frame)).path);
    expect(merged.pageCount).toBe(4);
    expect(merged.pages[0]).toMatchObject({ text: 'CHARLIE page 1', width: 842, height: 595 });
    await context.setOffline(false);

    frame = await openTool(page, 'scan-to-pdf');
    await engineArrived(page);
    await context.setOffline(true);
    await chooseFiles(frame, ['page-1.png', 'page-2.png']);
    await expect(frame.locator('.pp')).toBeVisible();
    const scan = await save(page, frame);
    expect(inspectPdf(scan.path).pageCount).toBe(2);
    expect(colourOnPage(scan.path, 0).count).toBe(0);
    await context.setOffline(false);
  });

  test('Scan to PDF: pages in another order and turned, on A4 paper, under a typed name; nothing is sent anywhere', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page, 'scan-to-pdf', ['page-3.png', 'page-1.png']);
    const network = watchNetwork(page);
    await opt(frame, 'paper').click();
    await opt(frame, 'paper-a4').click();
    await opt(frame, 'back').click();
    await card(frame, 2).click();
    await opt(frame, 'move').click();
    await frame.getByRole('button', { name: 'Move them here, before picture 1', exact: true }).click();
    await clearPicked(frame);
    await card(frame, 2).click();
    await opt(frame, 'turn').click();
    await frame.locator('.studio__menubtn').click();
    await frame.getByRole('menuitem', { name: 'File name' }).click();
    await frame.getByLabel('File name').fill('contract');
    const file = await save(page, frame);
    expect(file.name).toBe('contract.pdf');
    // The first page stands upright on A4. The second was turned, and its paper lies on its side to suit it.
    expect(inspectPdf(file.path).pages.map((p) => [p.width, p.height])).toEqual([[595, 842], [842, 595]]);
    const [first, second] = [colourOnPage(file.path, 0), colourOnPage(file.path, 1)];
    // Page 1 (3 lines) now comes before page 3 (9 lines), and both are grey.
    expect(second.tones.dark).toBeGreaterThan(first.tones.dark * 2);
    expect(first.count + second.count).toBe(0);
    expect(network.requests, 'making and saving the scan must not use the network').toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('Scan to PDF: a photo stored on its side comes out the same way up in every look, and where it was taken is not in a grey PDF', async ({ page }) => {
    // photo-phone.jpg is stored as 480 by 640 with the note to turn it, and names a camera and a place.
    const frame = await openEditor(page, 'scan-to-pdf', ['photo-phone.jpg']);
    await opt(frame, 'look-photo').click();
    const untouched = await save(page, frame);
    const asIs = inspectPdf(untouched.path).pages[0];
    expect([asIs.width, asIs.height]).toEqual([480, 360]);
    expect(readFileSync(untouched.path).toString('latin1')).toContain('Acme');
    await frame.getByRole('button', { name: 'Back to pictures' }).click();
    await opt(frame, 'look-grey').click();
    const file = await save(page, frame);
    const grey = inspectPdf(file.path).pages[0];
    expect([grey.width, grey.height]).toEqual([480, 360]);
    const text = readFileSync(file.path).toString('latin1');
    for (const secret of ['Acme', 'Exif', 'GPS']) expect(text, secret).not.toContain(secret);
  });

  test('Scan to PDF: a file that is no picture is left out by name, and a picture can be removed again', async ({ page }) => {
    const frame = await openEditor(page, 'scan-to-pdf', ['notes.txt', 'page-1.png', 'page-2.png']);
    await expect(frame.locator('.pp__notes .notice')).toContainText('"notes.txt" is not a JPG, PNG or WebP picture, so it was left out.');
    await expect(pageLabels(frame)).toHaveText(['1', '2']);
    await card(frame, 1).click();
    await opt(frame, 'delete').click();
    await expect(pageLabels(frame)).toHaveText(['1']);
    const file = await save(page, frame);
    expect(file.name).toBe('page-2.pdf');
    expect(inspectPdf(file.path).pageCount).toBe(1);
  });

  test('Split PDF: a page moved in Arrange keeps its new place, and a page that is not picked stays out of the files', async ({ page }, testInfo) => {
    const frame = await openEditor(page, 'split-pdf', ['alpha.pdf']);
    await opt(frame, 'arrange').click();
    await expect(labels(frame)).toHaveText(['Done', 'Turn', 'Move', 'All']);
    await card(frame, 3).click();
    await opt(frame, 'move').click();
    await frame.getByRole('button', { name: 'Move them here, before page 1', exact: true }).click();
    await opt(frame, 'done').click();
    await expect(pageLabels(frame)).toHaveText(['3', '1', '2']);
    await opt(frame, 'make-each').click();
    // A tap picks a page: only the picked ones become files. Page 2 is left out.
    await card(frame, 1).click();
    await card(frame, 2).click();
    await expect(slim(frame)).toContainText('2 pages picked');
    const entries = readZip((await save(page, frame)).path);
    expect(entries.map((e) => texts(unpack(testInfo, e)))).toEqual([['ALPHA page 3'], ['ALPHA page 1']]);
    await expect(frame.getByText('Your 2 PDFs are ready')).toBeVisible();
  });

  for (const id of ['rotate-pdf', 'delete-pdf-pages']) {
    test(`moving a page alone is enough to save, in /${id}/`, async ({ page }) => {
      const frame = await openEditor(page, id, ['alpha.pdf']);
      // Nothing is changed yet: Save says what to do, and saves nothing.
      let downloads = 0;
      page.on('download', () => downloads++);
      await saveButton(frame).click();
      await expect(slim(frame)).toBeVisible();
      expect(downloads).toBe(0);
      await opt(frame, 'arrange').click();
      await card(frame, 3).click();
      await opt(frame, 'move').click();
      await frame.getByRole('button', { name: 'Move them here, before page 1', exact: true }).click();
      await opt(frame, 'done').click();
      expect(texts((await save(page, frame)).path)).toEqual(['ALPHA page 3', 'ALPHA page 1', 'ALPHA page 2']);
    });
  }

  test('with the keyboard alone: a page is picked, moved and the file saved, without one tap', async ({ page }) => {
    const frame = await openEditor(page, 'organize-pdf', ['alpha.pdf']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    await card(frame, 3).focus();
    await page.keyboard.press('Enter');
    await expect(slim(frame)).toContainText('1 page picked');
    // The bar is one stop: the arrow keys reach Move from Turn.
    await opt(frame, 'turn').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(opt(frame, 'move')).toBeFocused();
    await page.keyboard.press('Enter');
    const place = frame.getByRole('button', { name: 'Move them here, before page 1', exact: true });
    await place.focus();
    await page.keyboard.press('Enter');
    await expect(pageLabels(frame)).toHaveText(['3', '1', '2']);
    // Escape closes the menu, and Enter on Save saves.
    await frame.locator('.studio__menubtn').focus();
    await page.keyboard.press('Enter');
    await expect(frame.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(frame.getByRole('menu')).toBeHidden();
    await expect(saveButton(frame)).toHaveAttribute('data-ready', 'true');
    await saveButton(frame).focus();
    const file = await saved(page, () => page.keyboard.press('Enter'));
    expect(texts(file.path)).toEqual(['ALPHA page 3', 'ALPHA page 1', 'ALPHA page 2']);
  });

  test('a long document: a page far down is removed, and the saved file is the rest in order', async ({ page }) => {
    const frame = await openEditor(page, 'delete-pdf-pages', ['big.pdf']);
    await expect(frame.locator('.pp-card')).toHaveCount(80);
    await card(frame, 2).click();
    await card(frame, 80).scrollIntoViewIfNeeded();
    await card(frame, 80).click();
    await expect(slim(frame)).toContainText('2 pages to remove');
    const result = inspectPdf((await save(page, frame)).path);
    expect(result.pageCount).toBe(78);
    expect(result.pages[1].text).toBe('BIG page 3');
    expect(result.pages[77].text).toBe('BIG page 79');
    // The result is on the screen, not below it.
    await expect(frame.getByText('Your PDF is saved')).toBeInViewport();
  });

  test('only pages near the screen get a preview drawn', async ({ page }) => {
    const frame = await openEditor(page, 'split-pdf', ['big.pdf']);
    await expect(frame.locator('.pp-card')).toHaveCount(80);
    await expect(frame.locator('.pagecard__img:not([hidden])').first()).toBeVisible();
    await page.waitForTimeout(1500);
    const drawn = await frame.locator('.pagecard__img:not([hidden])').count();
    expect(drawn, 'the pages at the top have previews').toBeGreaterThan(0);
    expect(drawn, 'pages far below are left until they are scrolled to').toBeLessThan(80);
    await frame.locator('.pp-card').last().scrollIntoViewIfNeeded();
    await expect(frame.locator('.pp-card').last().locator('.pagecard__img:not([hidden])')).toBeVisible();
  });
});

test('on a computer the PDF tools are as before: no phone editor', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The computer layout.');
  const frame = await openTool(page, 'organize-pdf');
  await chooseFiles(frame, ['alpha.pdf']);
  await expect(frame.locator('.pdfbar')).toBeVisible();
  await expect(frame.locator('.pp')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/is-editing/);
  await expect(frame.getByRole('button', { name: 'Turn page 1', exact: true })).toBeVisible();
});
