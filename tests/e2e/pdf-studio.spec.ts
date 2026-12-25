// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF Studio's workspace (docs/ARCHITECTURE.md#the-two-studios). The same tests run on a computer (rail, toolbar, right panel) and on a
// phone (the dark editor with its bars, docs/DESIGN.md): the helpers below press whichever of the two the screen shows.
// pdf-studio-phone.spec.ts tests what only the phone has.
import { expect, test, type FrameLocator } from '@playwright/test';
import { statSync } from 'node:fs';
import { chooseFiles, fixture, inspectPdf, openTool, saved, watchNetwork, watchProblems } from './helpers';

const PASSWORD = 'four words in a row';

/** A button the person can see, by its exact words. On a computer some actions show twice (toolbar and panel): the first is used. */
const press = (frame: FrameLocator, words: string) =>
  frame
    .locator('button:visible')
    .filter({ hasText: new RegExp(`^\\s*${words.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\s*$`) })
    .first()
    .click();
const card = (frame: FrameLocator, n: number) => frame.locator('.st-card .pagecard__main').nth(n - 1);
const selectPages = async (frame: FrameLocator, ...numbers: number[]) => {
  for (const n of numbers) await card(frame, n).click();
};
/** Waits until the studio has drawn one of its two layouts, then says which. Asked too early, an iPhone looked like a computer. */
const onPhone = async (frame: FrameLocator) => {
  await expect(frame.locator('.st-ptools:visible, .st-railitem:visible').first()).toBeVisible();
  return frame.locator('.st-ptools').isVisible();
};
/** On a phone: a tool in the row at the bottom, and an option in the bar above it. */
const phoneTool = (frame: FrameLocator, id: string) => frame.locator(`.st-ptool[data-tool="${id}"]`);
const option = (frame: FrameLocator, id: string) => frame.locator(`.studio__opt[data-opt="${id}"]`);
/** Something to do with the selected pages: the toolbar's words on a computer, the bar's option on a phone. */
const act = async (frame: FrameLocator, words: string, phoneOption: string) => {
  if (await onPhone(frame)) await option(frame, phoneOption).click();
  else await press(frame, words);
};
const openEdit = async (frame: FrameLocator) => {
  if (await onPhone(frame)) await phoneTool(frame, 'edit').click();
  else await frame.locator('.st-railitem', { hasText: 'Edit PDF' }).click();
  await expect(frame.locator('.st-edit__page[src]')).toBeVisible();
};
/** On a phone Turn goes right: three turns are a turn to the left. */
const turnLeft = async (frame: FrameLocator) => {
  if (await onPhone(frame)) for (let i = 0; i < 3; i++) await option(frame, 'turn').click();
  else await press(frame, 'Rotate Left');
};
/** Export: the bright button on top makes the PDF in one press, on a phone too. */
const exportPdf = async (frame: FrameLocator) => {
  if (await onPhone(frame)) await frame.locator('.st-pexport').click();
  else await press(frame, 'Export PDF');
};
const openLock = async (frame: FrameLocator) => {
  if (!(await frame.locator('#studio-lock').isVisible())) await frame.locator('.st-card__head', { hasText: 'Password Protect' }).click();
  await frame.locator('#studio-lock').check();
};
/** Draws a box on the page being edited. The corners are fractions of the page. */
const drawBox = (frame: FrameLocator, x0: number, y0: number, x1: number, y1: number) =>
  frame.locator('.boxlayer').evaluate((layer, [ax, ay, bx, by]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type: string, fx: number, fy: number) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy }));
    fire('pointerdown', ax, ay);
    fire('pointermove', bx, by);
    fire('pointerup', bx, by);
  }, [x0, y0, x1, y1]);
const tap = (frame: FrameLocator, x: number, y: number) =>
  frame.locator('.boxlayer').evaluate((layer, [fx, fy]) => {
    const rect = layer.getBoundingClientRect();
    const fire = (type: string) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 8, pointerType: 'mouse', isPrimary: true, button: 0, clientX: rect.left + rect.width * fx, clientY: rect.top + rect.height * fy }));
    fire('pointerdown');
    fire('pointerup');
  }, [x, y]);
const labels = (frame: FrameLocator) => frame.locator('.st-card .pagecard__label');

test.describe('PDF Studio', () => {
  test('select several pages and turn them, duplicate, delete, undo and redo, then export', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'pdf-studio');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(card(frame, 3)).toBeVisible();
    await selectPages(frame, 1, 2);
    await expect(frame.locator('.st-count')).toHaveText('2 pages selected');
    await act(frame, 'Rotate Right', 'turn');
    await expect(card(frame, 1)).toHaveAttribute('aria-label', /turned 90 degrees/);
    await expect(card(frame, 2)).toHaveAttribute('aria-label', /turned 90 degrees/);
    await act(frame, 'Duplicate', 'copy');
    await expect(labels(frame)).toHaveCount(5);
    // The copies are selected now, right after their pages. Delete takes them away again.
    await act(frame, 'Delete', 'delete');
    await expect(labels(frame)).toHaveCount(3);
    await frame.getByRole('button', { name: 'Undo the last page change' }).click();
    await expect(labels(frame)).toHaveCount(5);
    await frame.getByRole('button', { name: 'Redo the page change' }).click();
    await expect(labels(frame)).toHaveCount(3);
    await frame.getByRole('button', { name: 'Undo the last page change' }).click();
    await frame.getByRole('button', { name: 'Undo the last page change' }).click();
    await frame.getByRole('button', { name: 'Undo the last page change' }).click();
    await expect(card(frame, 1)).not.toHaveAttribute('aria-label', /turned/);
    await selectPages(frame, 3);
    await turnLeft(frame);
    const file = await saved(page, async () => {
      await exportPdf(frame);
      await expect(frame.getByText('Your PDF is ready')).toBeVisible();
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(file.name).toBe('alpha-edited.pdf');
    const report = inspectPdf(file.path);
    expect(report.pages.map((p) => [p.text, p.turn])).toEqual([['ALPHA page 1', 0], ['ALPHA page 2', 0], ['ALPHA page 3', 270]]);
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('Duplicate and Extract: the copy is in the export, and Extract saves only the selected pages', async ({ page }) => {
    const frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['alpha.pdf']);
    await selectPages(frame, 2);
    await act(frame, 'Duplicate', 'copy');
    await expect(labels(frame)).toHaveCount(4);
    // The copy is selected after Duplicate. Page 1 is added to it.
    await selectPages(frame, 1);
    const extracted = await saved(page, async () => {
      await act(frame, 'Extract', 'extract');
      await expect(frame.getByText('Your PDF is ready')).toBeVisible();
      await expect(frame.locator('.studiodone')).toContainText('only the pages you selected: 2 pages');
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(extracted.name).toBe('alpha-pages.pdf');
    expect(inspectPdf(extracted.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2']);
    // Back in the studio, everything is as it was.
    await frame.getByRole('button', { name: 'Back to pages' }).click();
    await expect(labels(frame)).toHaveCount(4);
    const all = await saved(page, async () => {
      await exportPdf(frame);
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(inspectPdf(all.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 2', 'ALPHA page 3']);
  });

  test('Add files puts the new pages after the selected page, and a blank page can be added', async ({ page }) => {
    const frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['alpha.pdf']);
    await selectPages(frame, 1);
    await chooseFiles(frame, ['bravo.pdf'], '.st >');
    await expect(labels(frame)).toHaveCount(5);
    await expect(frame.locator('.st-title__name')).toHaveText('alpha.pdf and 1 other file');
    await selectPages(frame, 1);
    const file = await saved(page, async () => {
      await exportPdf(frame);
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'BRAVO page 1', 'BRAVO page 2', 'ALPHA page 2', 'ALPHA page 3']);
  });

  test('compress, remove details and lock: the size before saving, the password check, one export', async ({ page }) => {
    const frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['details.pdf', 'scan.pdf']);
    const size = frame.locator('#studio-size');
    await expect(size).toHaveText('');
    if (await onPhone(frame)) {
      // One slider with the new size at its right; a switch; one password field, which can be shown.
      await phoneTool(frame, 'shrink').click();
      await frame.locator('#studio-m-level').fill('50');
      await expect(size).toHaveText(/Estimated size:\s*[\d.]+ (KB|MB)\s*\d+% smaller/);
      await expect(frame.locator('.st-pvalue')).toHaveText(/^[\d.]+ (KB|MB)$/);
      await phoneTool(frame, 'clean').click();
      await frame.locator('#studio-m-clean').check();
      await phoneTool(frame, 'lock').click();
      await frame.locator('#studio-m-pw').fill(PASSWORD);
      await expect(frame.locator('.st-finishhint')).toHaveText('');
    } else {
      await frame.getByLabel('Compress how much').fill('50');
      await expect(size).toHaveText(/Estimated size:\s*[\d.]+ (KB|MB)\s*\d+% smaller/);
      await frame.locator('label[for="studio-clean"]').click();
      await openLock(frame);
      await frame.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await frame.getByLabel('Type the password again').fill('four');
      await expect(frame.locator('.st-finishhint')).toHaveText('The two passwords are not the same.');
      await frame.getByLabel('Type the password again').fill(PASSWORD);
      await expect(frame.locator('.st-finishhint')).toHaveText('');
    }
    const file = await saved(page, async () => {
      await exportPdf(frame);
      await expect(frame.getByText('Your PDF is ready')).toBeVisible();
      const note = frame.locator('.studiodone');
      await expect(note).toContainText('Hidden details were removed');
      // The new size is the large number on the result, with how much smaller.
      await expect(frame.locator('.st-resultsize')).toHaveText(/^[\d.]+ (KB|MB)\s*\d+% smaller$/);
      await expect(note).toContainText('Locked with your password');
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(inspectPdf(file.path).needsPassword).toBe(true);
    const report = inspectPdf(file.path, PASSWORD);
    expect(report.pageCount).toBe(3);
    expect(report.info).toEqual({ title: '', author: '', creator: '', producer: '', created: '' });
    expect(statSync(file.path).size).toBeLessThan(statSync(fixture('scan.pdf')).size);
  });

  test('a locked PDF opens with its password and is exported without it', async ({ page }) => {
    const frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['locked.pdf']);
    await frame.getByLabel('Password for locked.pdf').fill('open-sesame');
    await frame.getByRole('button', { name: 'Unlock' }).click();
    await expect(labels(frame)).toHaveCount(2);
    if (!(await onPhone(frame))) {
      if (!(await frame.locator('.st-lockednote').isVisible())) await frame.locator('.st-card__head', { hasText: 'Password Protect' }).click();
      await expect(frame.locator('.st-lockednote')).toContainText('locked.pdf had a password');
    }
    const file = await saved(page, async () => {
      await exportPdf(frame);
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(inspectPdf(file.path).needsPassword).toBe(false);
  });

  test('Edit: a black-out removes the words under it, and added text is on the page', async ({ page }) => {
    const frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['alpha.pdf']);
    await selectPages(frame, 2);
    await openEdit(frame);
    await expect(frame.locator('.st-pager__where')).toHaveText('Page 2 of 3');
    if (await onPhone(frame)) await option(frame, 'kind-black').click();
    else await frame.locator('.st-kind', { hasText: 'Black out' }).click();
    await drawBox(frame, 0.05, 0.05, 0.75, 0.13);
    if (await onPhone(frame)) await option(frame, 'kind-text').click();
    else await frame.locator('.st-kind', { hasText: 'Text' }).click();
    await tap(frame, 0.1, 0.5);
    await frame.getByLabel('Your text').fill('Checked by Asha');
    await expect(frame.locator('.st-edit__status')).toHaveText('2 items added on 1 page.');
    const file = await saved(page, async () => {
      await exportPdf(frame);
      await expect(frame.locator('.studiodone')).toContainText('1 part blacked out');
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'Checked by Asha', 'ALPHA page 3']);
  });

  test('on a phone, the bar changes for the selected pages and Move puts them in a new place', async ({ page }, info) => {
    test.skip(!['iphone', 'android'].includes(info.project.name), 'The second bar is the phone layout.');
    const frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(option(frame, 'move')).toBeHidden();
    await selectPages(frame, 1);
    const bar = frame.locator('.studio__opts');
    await expect(option(frame, 'move')).toBeVisible();
    for (const b of await bar.locator('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await option(frame, 'move').click();
    await frame.getByRole('button', { name: 'Move to the end' }).click();
    const file = await saved(page, async () => {
      await exportPdf(frame);
      await frame.getByRole('button', { name: 'Download' }).click();
    });
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 2', 'ALPHA page 3', 'ALPHA page 1']);
  });

  test('Preview shows the result page by page and closes when something changes', async ({ page }) => {
    const frame = await openTool(page, 'pdf-studio');
    await chooseFiles(frame, ['alpha.pdf', 'scan.pdf']);
    if (await onPhone(frame)) {
      // On a phone Export makes the PDF at once: Preview is in the menu.
      await frame.getByRole('button', { name: 'More' }).click();
      await frame.getByRole('menuitem', { name: 'Preview' }).click();
    } else {
      await frame.locator('.st-paneltab', { hasText: 'Document' }).click();
      await frame.getByRole('button', { name: 'Preview', exact: true }).click();
    }
    const box = frame.locator('.studiopreview');
    await expect(box.locator('.studiopreview__where')).toHaveText('Page 1 of 4');
    await frame.getByRole('button', { name: 'Next page of the preview' }).click();
    await expect(box.locator('.studiopreview__where')).toHaveText('Page 2 of 4');
    await frame.getByRole('button', { name: 'Close the preview' }).click();
    await expect(box).toBeHidden();
  });

  test('every PDF tool page links to the studio', async ({ page }) => {
    for (const id of ['merge-pdf', 'compress-pdf', 'redact-pdf', 'protect-pdf', 'organize-pdf']) {
      await page.goto(`/${id}/`);
      await expect(page.locator('a[href="/pdf-studio/"]').first(), id).toBeAttached();
    }
  });
});
