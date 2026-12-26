// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, saved } from './helpers';

test.describe('Rotate PDF', () => {
  test.skip(({ isMobile }) => isMobile, 'The computer\'s layout. The phone editor of this tool is tested in pdf-tools-phone.spec.ts.');
  test('turns one page, then all of them, and saves the turns', async ({ page }) => {
    const frame = await openTool(page, 'rotate-pdf');
    await chooseFiles(frame, ['alpha.pdf']);
    const save = frame.getByRole('button', { name: 'Save rotated PDF' });
    await expect(save).toBeDisabled();

    await frame.locator('.pagecard__main').first().click();
    await expect(frame.locator('.pagecard__img').first()).toHaveAttribute('data-turn', '90');
    await expect(save).toBeEnabled();
    await frame.getByRole('button', { name: 'Turn all right' }).click();
    await expect(frame.locator('.pagecard__img').first()).toHaveAttribute('data-turn', '180');

    await save.click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('alpha-rotated.pdf');
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => p.turn)).toEqual([180, 90, 90]);
    expect(result.pages.map((p) => [p.width, p.height])).toEqual([[595, 842], [842, 595], [842, 595]]);
    expect(result.pages.map((p) => p.text.replace(/\s+/g, ' '))).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
  });

  test('turns can be undone, and nothing else in the file changes', async ({ page }) => {
    const frame = await openTool(page, 'rotate-pdf');
    await chooseFiles(frame, ['rich.pdf']);
    await frame.getByRole('button', { name: 'Turn all left' }).click();
    await frame.getByRole('button', { name: 'Undo turns' }).click();
    await expect(frame.getByRole('button', { name: 'Save rotated PDF' })).toBeDisabled();

    await frame.locator('.pagecard__main').nth(2).click();
    await frame.getByRole('button', { name: 'Save rotated PDF' }).click();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const result = inspectPdf(file.path);
    expect(result.pages.map((p) => p.turn)).toEqual([0, 0, 90]);
    expect(result.pages[0].notes).toEqual(['Highlight', 'Text']);
    expect(result.pages[0].links).toEqual(['https://example.com/', 'page 2']);
    expect(result.pages[1].fields).toBe(1);
    expect(result.bookmarks).toEqual(['Chapter One', 'Chapter Two']);
  });
});
