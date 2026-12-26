// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF Studio on a phone (docs/DESIGN.md): once a PDF is open, the editor fills the screen, dark, with a bar on top (Back,
// Undo, Redo, a menu, Export), the pages or the page being edited, at most one slim line, the open tool's options in a
// second bar, and the row of tools at the bottom: Pages, Edit, Sign, Compress, Lock, Clean. pdf-studio.spec.ts runs the shared
// jobs on both layouts; this file tests what only the phone has.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, colourOnPage, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

const PASSWORD = 'four words in a row';
const tool = (frame: FrameLocator, id: string) => frame.locator(`.st-ptool[data-tool="${id}"]`);
const opts = (frame: FrameLocator) => frame.locator('.studio__opts');
const slim = (frame: FrameLocator) => frame.locator('.studio__slim');
const opt = (frame: FrameLocator, id: string) => frame.locator(`.studio__opt[data-opt="${id}"]`);
const card = (frame: FrameLocator, n: number) => frame.locator('.st-card .pagecard__main').nth(n - 1);
const texts = (path: string, password?: string) => inspectPdf(path, password).pages.map((p) => p.text);

async function openEditor(page: Page, files = ['alpha.pdf'], path = 'pdf-studio') {
  const frame = await openTool(page, path);
  await chooseFiles(frame, files);
  await expect(frame.locator('.st-ptools')).toBeVisible();
  await expect(card(frame, 1)).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/is-editing/);
  // The editor takes the height the page gives it a moment after the page has made room.
  await page.waitForTimeout(500);
  return frame;
}
/** Exports with one press on Export, and downloads the result. */
async function exportFile(page: Page, frame: FrameLocator) {
  return saved(page, async () => {
    await frame.locator('.st-pexport').click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    await frame.getByRole('button', { name: 'Download' }).click();
  });
}
/** Fingers on the page being edited, as fractions of it: each finger is a list of points. Events are made inside the page. */
async function fingers(frame: FrameLocator, paths: [number, number][][]) {
  await frame.locator('.st-stage').evaluate((stage, all) => {
    const r = stage.getBoundingClientRect();
    const at = ([fx, fy]: [number, number]) => ({ x: r.left + r.width * fx, y: r.top + r.height * fy });
    const fire = (type: string, id: number, p: { x: number; y: number }) => {
      const target = document.elementFromPoint(p.x, p.y) ?? stage;
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 60 + id, pointerType: 'touch', isPrimary: id === 0, button: 0, clientX: p.x, clientY: p.y }));
    };
    fire('pointerdown', 0, at(all[0][0]));
    fire('pointermove', 0, at(all[0][1]));
    for (let id = 1; id < all.length; id++) fire('pointerdown', id, at(all[id][0]));
    for (let step = 1; step < all[0].length; step++) all.forEach((path, id) => fire('pointermove', id, at(path[Math.min(step, path.length - 1)])));
    all.forEach((path, id) => fire('pointerup', id, at(path[path.length - 1])));
  }, paths);
}

/** Draws on the signature pad with one finger: up, across and down. Points are fractions of the pad. */
async function draw(frame: FrameLocator) {
  await frame.locator('.signpad__canvas').evaluate((pad) => {
    const rect = pad.getBoundingClientRect();
    const fire = (type: string, [x, y]: number[]) => pad.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width * x, clientY: rect.top + rect.height * y }));
    const list = [[0.1, 0.7], [0.1, 0.5], [0.1, 0.3], [0.5, 0.3], [0.9, 0.3], [0.9, 0.5], [0.9, 0.7]];
    fire('pointerdown', list[0]);
    for (const point of list.slice(1)) fire('pointermove', point);
    fire('pointerup', list[list.length - 1]);
  });
}

test.describe('PDF Studio on a phone', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
  });

  test('a PDF opens the editor over the whole screen: the bar on top, the pages, the row of tools at the bottom', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page);
    const screen = page.viewportSize()!;
    for (const part of ['.a-top', '.tabbar', '.a-tool__body']) await expect(page.locator(part).first()).toBeHidden();
    const frameBox = (await page.locator('iframe.toolframe__frame').boundingBox())!;
    expect(frameBox.y).toBeLessThanOrEqual(1);
    expect(Math.abs(frameBox.height - screen.height)).toBeLessThanOrEqual(4);
    const top = (await frame.locator('.st-ptop').boundingBox())!;
    const row = (await frame.locator('.st-ptools').boundingBox())!;
    expect(top.y).toBeLessThanOrEqual(4);
    // The frame reports its content 4 px taller than it is (frame.ts), and the tool has 2 px of padding: the row ends that close to the edge.
    expect(row.y + row.height).toBeGreaterThanOrEqual(screen.height - 8);
    expect(row.y + row.height).toBeLessThanOrEqual(screen.height + 1);
    await expect(frame.getByRole('button', { name: 'Close the editor' })).toBeVisible();
    await expect(frame.getByRole('button', { name: 'Export PDF' })).toBeVisible();
    // Pages is open, with its bar: Add, Blank, Select, Sort. No slim line, no heading, no paragraph.
    await expect(tool(frame, 'pages')).toHaveAttribute('aria-pressed', 'true');
    await expect(opts(frame).locator('.studio__optlabel')).toHaveText(['Add', 'Blank', 'Select', 'Sort']);
    await expect(slim(frame)).toBeHidden();
    await expect(frame.locator('.st-ptools .st-ptool span')).toHaveText(['Pages', 'Edit', 'Sign', 'Compress', 'Lock', 'Clean']);
    for (const old of ['.st-top', '.st-rail', '.st-side', '.st-toolbar', '.st-hint']) await expect(frame.locator(old).first()).toBeHidden();
    // Three pages across, and the page under the editor does not scroll.
    const [a, b, c] = await Promise.all([1, 2, 3].map(async (n) => (await card(frame, n).boundingBox())!));
    expect(Math.abs(a.y - c.y)).toBeLessThanOrEqual(1);
    expect(b.x).toBeGreaterThan(a.x);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(problems.list).toEqual([]);
  });

  test('a second tap on the open tool hides its bar and line, a third shows them again', async ({ page }) => {
    const frame = await openEditor(page);
    await tool(frame, 'pages').click();
    await expect(opts(frame)).toBeHidden();
    await expect(tool(frame, 'pages')).toHaveAttribute('aria-pressed', 'false');
    await tool(frame, 'pages').click();
    await expect(opts(frame)).toBeVisible();
    await tool(frame, 'shrink').click();
    await expect(slim(frame)).toBeVisible();
    await tool(frame, 'shrink').click();
    await expect(slim(frame)).toBeHidden();
  });

  test('picked pages: the slim line counts them, the bar turns, copies, deletes, and the cross clears them', async ({ page }) => {
    const frame = await openEditor(page);
    const network = watchNetwork(page);
    await card(frame, 1).click();
    await card(frame, 3).click();
    await expect(slim(frame)).toContainText('2 pages picked');
    await expect(opts(frame).locator('.studio__optlabel')).toHaveText(['Turn', 'Copy', 'Delete', 'Move', 'Extract', 'Split']);
    await opt(frame, 'turn').click();
    await expect(card(frame, 1)).toHaveAttribute('aria-label', /turned 90 degrees/);
    await opt(frame, 'copy').click();
    await expect(frame.locator('.st-card')).toHaveCount(5);
    await opt(frame, 'delete').click();
    await expect(frame.locator('.st-card')).toHaveCount(3);
    await card(frame, 2).click();
    await slim(frame).getByRole('button', { name: 'Clear the selection' }).click();
    await expect(slim(frame)).toBeHidden();
    await expect(opt(frame, 'sort')).toBeVisible();
    // Undo on top takes back the last page change.
    await frame.getByRole('button', { name: 'Undo the last page change' }).click();
    await expect(frame.locator('.st-card')).toHaveCount(5);
    await frame.getByRole('button', { name: 'Redo the page change' }).click();
    const file = await exportFile(page, frame);
    expect(inspectPdf(file.path).pages.map((p) => [p.text, p.turn])).toEqual([['ALPHA page 1', 90], ['ALPHA page 2', 0], ['ALPHA page 3', 90]]);
    expect(network.requests).toEqual([]);
  });

  test('Sort: a tap picks a page up, the arrow puts it down, and Done ends it', async ({ page }) => {
    const frame = await openEditor(page);
    await opt(frame, 'sort').click();
    await expect(slim(frame)).toContainText('Tap a page, then the arrow where it goes.');
    await expect(opts(frame).locator('.studio__optlabel')).toHaveText(['Done']);
    await card(frame, 1).click();
    await expect(slim(frame)).toContainText('Moving 1 page');
    await frame.getByRole('button', { name: 'Move to the end' }).click();
    // Still sorting: the next page can be picked up at once.
    await expect(slim(frame)).toContainText('Tap a page, then the arrow where it goes.');
    await card(frame, 1).click();
    await frame.getByRole('button', { name: 'Move them here, before page 3' }).click();
    await opt(frame, 'sort-done').click();
    await expect(opt(frame, 'sort')).toBeVisible();
    const file = await exportFile(page, frame);
    expect(texts(file.path)).toEqual(['ALPHA page 3', 'ALPHA page 2', 'ALPHA page 1']);
  });

  test('Edit: one page fills the screen, the pager changes page, a text gets its size and colour in the slim line', async ({ page }) => {
    const frame = await openEditor(page);
    await tool(frame, 'edit').click();
    await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
    await expect(frame.locator('.st-pager__where')).toHaveText('Page 1 of 3');
    await frame.getByRole('button', { name: 'Next page' }).click();
    await expect(frame.locator('.st-pager__where')).toHaveText('Page 2 of 3');
    await expect(opts(frame).locator('.studio__optlabel')).toHaveText(['Text', 'Picture', 'White out', 'Black out', 'Add']);
    // The page is as large as the room between the bars allows.
    const view = (await frame.locator('.st-view').boundingBox())!;
    const pageBox = (await frame.locator('.st-stage').boundingBox())!;
    expect(Math.max(pageBox.width / view.width, pageBox.height / view.height)).toBeGreaterThan(0.85);
    await expect(slim(frame)).toBeHidden();
    await opt(frame, 'middle').click();
    await frame.getByLabel('Your text').fill('Checked by Asha');
    // While a text is chosen: its size and colour in the slim line, and Remove and Clear in the bar.
    await expect(slim(frame)).toBeVisible();
    await slim(frame).getByRole('button', { name: 'Red' }).click();
    await expect(slim(frame).getByRole('button', { name: 'Red' })).toHaveAttribute('aria-pressed', 'true');
    await expect(opt(frame, 'remove')).toBeVisible();
    await expect(opt(frame, 'clear')).toBeVisible();
    const file = await exportFile(page, frame);
    const words = texts(file.path);
    expect(words).toHaveLength(3);
    expect(words[0]).toBe('ALPHA page 1');
    expect(words[1]).toContain('Checked by Asha');
  });

  test('Edit: two fingers zoom into the page, and the button shows the whole page again', async ({ page }) => {
    const frame = await openEditor(page);
    await tool(frame, 'edit').click();
    await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
    await fingers(frame, [
      [[0.45, 0.45], [0.44, 0.44], [0.3, 0.3]],
      [[0.55, 0.55], [0.7, 0.7]],
    ]);
    const zoomButton = frame.locator('.st-edit .studio__zoomfit');
    await expect(zoomButton).toBeVisible();
    await expect(zoomButton).toHaveText(/^\d+%$/);
    // The pinch drew nothing on the page.
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    await zoomButton.click();
    await expect(zoomButton).toBeHidden();
  });

  test('Compress, Lock and Clean: each is one slim line, and the export is smaller, locked and cleaned', async ({ page }) => {
    const frame = await openEditor(page, ['details.pdf', 'scan.pdf']);
    await tool(frame, 'shrink').click();
    await expect(opts(frame)).toBeHidden();
    await expect(slim(frame).locator('.st-pvalue')).toHaveText('Off');
    await frame.locator('#studio-m-level').fill('60');
    await expect(slim(frame).locator('.st-pvalue')).toHaveText(/^[\d.]+ (KB|MB)$/);
    await tool(frame, 'lock').click();
    await expect(opts(frame)).toBeHidden();
    // A word says what the field is. With one field and no second one to catch a typo, the password shows as it is typed;
    // the eye hides it.
    const password = slim(frame).getByLabel('Password', { exact: true });
    await expect(password).toHaveAttribute('id', 'studio-m-pw');
    await expect(password).toHaveAttribute('type', 'text');
    const eye = slim(frame).getByRole('button', { name: 'Show the password' });
    await expect(eye).toHaveAttribute('aria-pressed', 'true');
    await eye.click();
    await expect(password).toHaveAttribute('type', 'password');
    await eye.click();
    await expect(password).toHaveAttribute('type', 'text');
    await password.fill('one,two');
    await expect(slim(frame)).toContainText('A password cannot contain a comma here.');
    await password.fill(PASSWORD);
    await expect(slim(frame).locator('.st-pwproblem')).toBeEmpty();
    await tool(frame, 'clean').click();
    await expect(slim(frame)).toContainText('Author, dates, program names and attached files.');
    await frame.locator('#studio-m-clean').check();
    const file = await saved(page, async () => {
      await frame.locator('.st-pexport').click();
      await expect(frame.locator('.studiodone')).toContainText('Hidden details were removed');
      await expect(frame.locator('.studiodone')).toContainText('This copy is locked. Your original files are not changed.');
      await expect(frame.locator('.st-resultsize')).toBeVisible();
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(inspectPdf(file.path).needsPassword).toBe(true);
    expect(inspectPdf(file.path, PASSWORD).info.author).toBe('');
  });

  test('a comma in the password: Export opens Lock and says why', async ({ page }) => {
    const frame = await openEditor(page);
    await tool(frame, 'lock').click();
    await frame.locator('#studio-m-pw').fill('one,two');
    await tool(frame, 'pages').click();
    await frame.locator('.st-pexport').click();
    await expect(tool(frame, 'lock')).toHaveAttribute('aria-pressed', 'true');
    await expect(slim(frame)).toContainText('A password cannot contain a comma here.');
    await expect(frame.locator('#studio-m-pw')).toBeFocused();
  });

  test('Export makes the PDF in one press; the file name and the preview are in the menu, in the Export bar', async ({ page }) => {
    const frame = await openEditor(page, ['alpha.pdf', 'bravo.pdf']);
    await frame.getByRole('button', { name: 'More' }).click();
    await frame.getByRole('menuitem', { name: 'File name' }).click();
    await expect(opts(frame).locator('.studio__optlabel')).toHaveText(['Export PDF', 'Preview']);
    const name = frame.locator('#studio-m-name');
    await expect(name).toHaveValue('alpha-edited.pdf');
    await name.fill('signed lease');
    await opt(frame, 'preview').click();
    await expect(frame.locator('.studiopreview__where')).toHaveText('Page 1 of 5');
    await expect(frame.locator('.st-pages')).toBeHidden();
    await frame.getByRole('button', { name: 'Close the preview' }).click();
    await expect(frame.locator('.st-pages')).toBeVisible();
    const file = await saved(page, async () => {
      await opt(frame, 'export').click();
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(file.name).toBe('signed lease.pdf');
    expect(texts(file.path)).toHaveLength(5);
  });

  test('the menu behind the three dots: a blank page, and Start again; Escape closes it', async ({ page }) => {
    const frame = await openEditor(page);
    const menu = frame.getByRole('button', { name: 'More' });
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(frame.getByRole('menuitem')).toHaveText(['Preview', 'File name', 'Add files', 'Blank page', 'Split PDF', 'Start again']);
    await page.keyboard.press('Escape');
    await expect(frame.getByRole('menu')).toBeHidden();
    await menu.click();
    await frame.getByRole('menuitem', { name: 'Blank page' }).click();
    await expect(frame.locator('.st-card')).toHaveCount(4);
    await menu.click();
    await frame.getByRole('menuitem', { name: 'Start again' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
  });

  test('Back: with nothing changed it closes at once; with a change it asks in the second bar first', async ({ page }) => {
    let frame = await openEditor(page);
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(frame.locator('.drop')).toBeVisible();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    frame = await openEditor(page);
    await card(frame, 1).click();
    await opt(frame, 'turn').click();
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(slim(frame)).toContainText('Changes you have not exported are lost.');
    await opt(frame, 'keep').click();
    await expect(frame.locator('.st-card')).toHaveCount(3);
    await expect(opt(frame, 'turn')).toBeVisible();
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await opt(frame, 'close').click();
    await expect(frame.locator('.drop')).toBeVisible();
  });

  test('the bars are toolbars: one stop for Tab, and the arrow keys, Home and End move along them', async ({ page }) => {
    const frame = await openEditor(page);
    await opt(frame, 'add').focus();
    await page.keyboard.press('ArrowRight');
    await expect(opt(frame, 'blank')).toBeFocused();
    await page.keyboard.press('End');
    await expect(opt(frame, 'sort')).toBeFocused();
    await page.keyboard.press('Home');
    await expect(opt(frame, 'add')).toBeFocused();
    await expect(opts(frame).locator('[tabindex="0"]')).toHaveCount(1);
    await tool(frame, 'pages').focus();
    await page.keyboard.press('ArrowRight');
    await expect(tool(frame, 'edit')).toBeFocused();
    await page.keyboard.press('End');
    await expect(tool(frame, 'clean')).toBeFocused();
  });

  test('Sign: drawn in blue, Use puts it in the middle of the page, Every page puts it on all of them', async ({ page }) => {
    const frame = await openEditor(page);
    await tool(frame, 'sign').click();
    await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
    await expect(opts(frame).locator('.studio__optlabel')).toHaveText(['Draw', 'Type', 'Photo', 'Every page']);
    await expect(opt(frame, 'sign-every')).toBeDisabled();
    await opt(frame, 'sign-draw').click();
    // The pad is over the page; Use waits for a line.
    await expect(frame.locator('.signpad__canvas')).toBeVisible();
    await expect(frame.locator('.st-view')).toBeHidden();
    await expect(opt(frame, 'sign-use')).toBeDisabled();
    await opt(frame, 'ink-blue').click();
    await draw(frame);
    await opt(frame, 'sign-use').click();
    await expect(frame.locator('.st-view')).toBeVisible();
    await expect(frame.locator('.boxlayer__box.is-picture')).toHaveCount(1);
    await opt(frame, 'sign-every').click();
    await expect(slim(frame)).toContainText('Your signature is on 3 pages.');
    // The other pages show that they were changed.
    await tool(frame, 'pages').click();
    await expect(card(frame, 3)).toHaveAttribute('aria-label', /edited/);
    const file = await exportFile(page, frame);
    const report = inspectPdf(file.path);
    expect(report.pages.map((p) => p.pictures)).toEqual([1, 1, 1]);
    expect(report.pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
    // Blue ink, in the middle of the last page too.
    const ink = colourOnPage(file.path, 2);
    expect(ink.count).toBeGreaterThan(100);
    expect(Math.abs(ink.x + ink.w / 2 - 0.5)).toBeLessThan(0.05);
  });

  test('Sign: a typed name in the chosen letters is placed on the page; the name is a slim line', async ({ page }) => {
    const frame = await openEditor(page);
    await tool(frame, 'sign').click();
    await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
    await opt(frame, 'sign-type').click();
    await expect(opts(frame).locator('.studio__optlabel')).toHaveText(['Back', 'Handwriting', 'Slanted', 'Black', 'Blue', 'Use']);
    const name = slim(frame).getByLabel('Your name');
    await expect(name).toBeFocused();
    await name.fill('Asha Rao');
    await opt(frame, 'hand-italic').click();
    await expect(opt(frame, 'hand-italic')).toHaveAttribute('aria-pressed', 'true');
    await expect(frame.locator('.signpreview')).toBeVisible();
    await opt(frame, 'sign-use').click();
    await expect(frame.locator('.boxlayer__box.is-picture')).toHaveCount(1);
    await expect(slim(frame)).toBeHidden();
    // Back from the pad changes nothing.
    await opt(frame, 'sign-draw').click();
    await opt(frame, 'sign-back').click();
    await expect(frame.locator('.boxlayer__box.is-picture')).toHaveCount(1);
    const file = await exportFile(page, frame);
    expect(inspectPdf(file.path).pages.map((p) => p.pictures)).toEqual([1, 0, 0]);
  });

  test('every control takes a finger, no word is cut, and the editor passes the accessibility scan', async ({ page }) => {
    const frame = await openEditor(page);
    await card(frame, 2).click();
    const check = async (what: string) => {
      const small = await frame.locator('.st').evaluate((st) =>
        [...st.querySelectorAll<HTMLElement>('.st-ptop button, .st-pbars button, .st-pbars input, .st-pager button')]
          .filter((b) => b.getClientRects().length && getComputedStyle(b).visibility !== 'hidden')
          .map((b) => {
            const r = b.getBoundingClientRect();
            // A switch is drawn small and takes the tap on a larger area around it.
            const grow = b.matches('.st-switch') ? 18 : 0;
            return { name: b.getAttribute('aria-label') || b.textContent!.trim() || b.id, w: r.width + grow, h: r.height + grow };
          })
          .filter((b) => b.h < 43.5 || b.w < 36),
      );
      expect(small, what).toEqual([]);
      const cut = await frame.locator('.studio__optlabel, .st-ptool span').evaluateAll((labels) => labels.filter((l) => l.getClientRects().length && l.scrollWidth > l.parentElement!.clientWidth + 1).map((l) => l.textContent));
      expect(cut, what).toEqual([]);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(results.violations.map((v) => `${what}: ${v.id}: ${v.help} e.g. ${v.nodes[0].target.join(' ')}`)).toEqual([]);
    };
    await check('two picked');
    await tool(frame, 'edit').click();
    await opt(frame, 'middle').click();
    await frame.getByLabel('Your text').fill('Asha');
    await check('edit with a text');
    await tool(frame, 'sign').click();
    await check('sign');
    await opt(frame, 'sign-draw').click();
    await check('sign, drawing');
    await opt(frame, 'sign-back').click();
    await opt(frame, 'sign-type').click();
    await check('sign, typing');
    for (const id of ['shrink', 'lock', 'clean']) {
      await tool(frame, id).click();
      await check(id);
    }
    await frame.getByRole('button', { name: 'More' }).click();
    await frame.getByRole('menuitem', { name: 'File name' }).click();
    await check('export');
  });

  test('the words under the icons fit in every language', async ({ page }) => {
    test.setTimeout(120_000);
    for (const lang of ['', 'es/', 'fr/', 'hi/', 'ru/', 'ja/']) {
      const frame = await openEditor(page, ['alpha.pdf'], `${lang}pdf-studio`);
      const states: (() => Promise<unknown>)[] = [
        async () => {},
        () => card(frame, 1).click(),
        async () => {
          await tool(frame, 'edit').click();
          await opt(frame, 'middle').click();
        },
        () => tool(frame, 'sign').click(),
        () => opt(frame, 'sign-type').click(),
        async () => {
          await frame.locator('.studio__menubtn').click();
          await frame.locator('.studio__menuitem').nth(1).click();
        },
      ];
      for (const [n, state] of states.entries()) {
        await state();
        const cut = await frame.locator('.studio__optlabel, .st-ptool span, .studio__slimlabel').evaluateAll((labels) =>
          labels.filter((l) => l.getClientRects().length && l.scrollWidth > (l.classList.contains('studio__slimlabel') ? l.clientWidth : l.parentElement!.clientWidth) + 1).map((l) => l.textContent),
        );
        expect(cut, `${lang || 'en/'} state ${n}`).toEqual([]);
      }
    }
  });
});

test('on a computer PDF Studio is as before: no phone bars, and Ctrl and the wheel do not zoom the page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A computer.');
  const frame = await openTool(page, 'pdf-studio');
  await chooseFiles(frame, ['alpha.pdf']);
  await expect(frame.locator('.st-railitem').first()).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/is-editing/);
  for (const part of ['.st-ptop', '.st-pbars']) await expect(frame.locator(part)).toBeHidden();
  await frame.locator('.st-railitem', { hasText: 'Edit PDF' }).click();
  await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
  await frame.locator('.st-view').evaluate((el) => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  });
  await expect(frame.locator('.st-edit .studio__zoomfit')).toBeHidden();
  await expect(frame.locator('.st-stage')).not.toHaveAttribute('style', /scale/);
});
