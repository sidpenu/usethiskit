// SPDX-License-Identifier: AGPL-3.0-or-later
// Every PDF tool that shows pages carries the same three buttons on each page: move, turn, remove.
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectImage, inspectPdf, openTool, pageLabels, readZip, saved, unpack } from './helpers';

const PAGE_TOOLS = ['organize-pdf', 'delete-pdf-pages', 'split-pdf', 'rotate-pdf', 'add-pages-to-pdf', 'pdf-to-jpg'];

test.describe('The page buttons', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('are on every page, in every tool that shows pages', async ({ page }) => {
    for (const id of PAGE_TOOLS) {
      const frame = await openTool(page, id);
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.getByRole('button', { name: 'Turn page 3', exact: true }), id).toBeVisible();
      for (const n of [1, 2, 3]) {
        // With a mouse the Move button is shown only to the keyboard, because the mouse drags instead. It is still there.
        await expect(frame.getByRole('button', { name: `Move page ${n}`, exact: true }), `${id}: move ${n}`).toBeAttached();
        await expect(frame.getByRole('button', { name: `Turn page ${n}`, exact: true }), `${id}: turn ${n}`).toBeVisible();
        await expect(frame.getByRole('button', { name: `Remove page ${n}`, exact: true }), `${id}: remove ${n}`).toBeVisible();
      }
    }
  });

  test('Delete PDF Pages: a moved and a turned page are saved that way, next to a page marked for removal', async ({ page }) => {
    const frame = await openTool(page, 'delete-pdf-pages');
    await chooseFiles(frame, ['long.pdf']);
    await frame.getByRole('button', { name: 'Move page 3', exact: true }).press('Enter');
    await frame.getByRole('button', { name: 'Move it here, before page 1', exact: true }).click();
    await expect(pageLabels(frame).first()).toHaveText('3');
    await frame.getByRole('button', { name: 'Turn page 1', exact: true }).click();
    await frame.getByRole('button', { name: 'Remove page 4', exact: true }).click();
    // Marking by tap still works as before.
    await frame.getByRole('button', { name: 'page 2', exact: true }).click();
    await frame.getByRole('button', { name: 'Remove 2 pages', exact: true }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const result = inspectPdf(file.path);
    expect(result.pages.slice(0, 4).map((p) => [p.text, p.turn])).toEqual([['LONG page 3', 0], ['LONG page 1', 90], ['LONG page 5', 0], ['LONG page 6', 0]]);
  });

  test('PDF to JPG: a turned page comes out as a turned picture', async ({ page }, testInfo) => {
    const frame = await openTool(page, 'pdf-to-jpg');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Turn page 2', exact: true }).click();
    await frame.getByRole('button', { name: 'Remove page 3', exact: true }).click();
    await frame.getByRole('button', { name: 'Convert 2 pages to JPG' }).click();
    const zip = await saved(page, () => frame.getByRole('button', { name: 'Download all 2 as ZIP' }).click());
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['alpha-page-1.jpg', 'alpha-page-2.jpg']);
    const upright = inspectImage(unpack(testInfo, entries[0]));
    const turned = inspectImage(unpack(testInfo, entries[1]));
    expect(upright.height).toBeGreaterThan(upright.width);
    expect([turned.width, turned.height]).toEqual([upright.height, upright.width]);
  });

  test('Split PDF and Rotate PDF: a removed page stays out, and a moved page keeps its new place', async ({ page }) => {
    let frame = await openTool(page, 'split-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Remove page 2', exact: true }).click();
    await frame.getByRole('button', { name: 'One PDF per page' }).click();
    await frame.getByRole('button', { name: 'Split into 2 files' }).click();
    await expect(frame.getByText('Your 2 PDFs are ready')).toBeVisible();

    frame = await openTool(page, 'rotate-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await frame.getByRole('button', { name: 'Move page 3', exact: true }).press('Enter');
    await frame.getByRole('button', { name: 'Move it here, before page 1', exact: true }).click();
    await frame.getByRole('button', { name: 'Turn page 3', exact: true }).click();
    await frame.getByRole('button', { name: /^Save/ }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).pages.map((p) => [p.text, p.turn])).toEqual([['ALPHA page 3', 90], ['ALPHA page 1', 0], ['ALPHA page 2', 0]]);
  });

  test('a page can be dragged to a new place by its move button, as a finger does it', async ({ page }) => {
    const frame = await openTool(page, 'organize-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    // The events are made inside the page: down on the handle of page 3, across to page 1, up.
    const drag = (from: number, to: number) =>
      frame.locator('.pagegrid').evaluate((grid, [a, b]) => {
        const cards = [...grid.querySelectorAll<HTMLElement>('.pagecard[data-key]')];
        const handle = cards[a].querySelector<HTMLElement>('[data-act="move"]')!;
        const start = handle.getBoundingClientRect();
        const end = cards[b].getBoundingClientRect();
        const fire = (type: string, x: number, y: number) => handle.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
        const sx = start.left + start.width / 2;
        const sy = start.top + start.height / 2;
        const ex = end.left + end.width / 2;
        const ey = end.top + end.height / 3;
        fire('pointerdown', sx, sy);
        fire('pointermove', (sx + ex) / 2, (sy + ey) / 2);
        fire('pointermove', ex, ey);
        const shown = !!document.querySelector('.pagecard__ghost') && cards[b].classList.contains('is-target');
        fire('pointerup', ex, ey);
        return shown;
      }, [from, to]);
    // While it is dragged, a copy of the page follows the finger and the target is marked.
    expect(await drag(2, 0)).toBe(true);
    await expect(pageLabels(frame)).toHaveText(['3', '1', '2']);
    await expect(frame.locator('.pagecard__ghost')).toHaveCount(0);
    // Dropped on a later page, it goes after it.
    expect(await drag(0, 2)).toBe(true);
    await expect(pageLabels(frame)).toHaveText(['1', '2', '3']);
    await frame.getByRole('button', { name: 'Save PDF' }).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
  });

  // One test per tool: in Firefox, as the test tool drives it, a key press made after a download in the same test is lost.
  for (const [id, label] of [['rotate-pdf', 'Save rotated PDF'], ['delete-pdf-pages', 'Save PDF']] as const) {
    test(`moving a page alone is enough to save, in /${id}/`, async ({ page }) => {
      const frame = await openTool(page, id);
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.getByRole('button', { name: id === 'rotate-pdf' ? label : 'Remove pages', exact: true })).toBeDisabled();
      await frame.getByRole('button', { name: 'Move page 3', exact: true }).press('Enter');
      await expect(frame.getByText('Moving this page')).toBeVisible();
      await frame.getByRole('button', { name: 'Move it here, before page 1', exact: true }).click();
      await frame.getByRole('button', { name: label, exact: true }).click();
      const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
      expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 3', 'ALPHA page 1', 'ALPHA page 2']);
    });
  }
});
