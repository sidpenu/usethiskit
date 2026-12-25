// SPDX-License-Identifier: AGPL-3.0-or-later
// Image Studio on a phone (docs/DESIGN.md): once a picture is open, the editor fills the screen, dark, with a bar on top,
// the picture, and one row of tools at the bottom whose panels open just above it.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, openTool, saved, watchNetwork, watchProblems } from './helpers';

const toolButton = (frame: FrameLocator, id: string) => frame.locator(`.studio__tool[data-tool="${id}"]`);
const panel = (frame: FrameLocator) => frame.locator('.studio__panel');

async function openEditor(page: Page, files = ['scene.png']) {
  const frame = await openTool(page, 'image-studio');
  await chooseFiles(frame, files);
  await expect(frame.locator('.studio__stage')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/is-editing/);
  // The editor takes the height the page gives it a moment after the page has made room.
  await page.waitForTimeout(700);
  return frame;
}

test.describe('Image Studio on a phone', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
  });

  test('a picture opens the editor over the whole screen: the bar on top, the row of tools at the bottom, nothing of the site', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openEditor(page);
    const screen = page.viewportSize()!;
    for (const part of ['.a-top', '.tabbar', '.a-tool__body', '.fsbar']) await expect(page.locator(part).first()).toBeHidden();
    const frameBox = (await page.locator('iframe.toolframe__frame').boundingBox())!;
    expect(frameBox.y).toBeLessThanOrEqual(1);
    expect(Math.abs(frameBox.height - screen.height)).toBeLessThanOrEqual(4);
    const bar = (await frame.locator('.studio__bar').boundingBox())!;
    const row = (await frame.locator('.studio__tools').boundingBox())!;
    expect(bar.y).toBeLessThanOrEqual(4);
    expect(row.y + row.height).toBeGreaterThanOrEqual(screen.height - 4);
    expect(row.y + row.height).toBeLessThanOrEqual(screen.height + 1);
    // Back and Save on top; the panel starts closed, so the picture has all the room.
    await expect(frame.getByRole('button', { name: 'Close the editor' })).toBeVisible();
    await expect(frame.locator('.studio__savetop')).toBeVisible();
    await expect(panel(frame)).toBeHidden();
    // The page under it does not scroll.
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect(problems.list).toEqual([]);
  });

  test('the row of tools scrolls sideways, a tap opens a panel above it, and a second tap or the grabber closes it', async ({ page }) => {
    const frame = await openEditor(page);
    const list = frame.locator('.studio__toollist');
    expect(await list.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await toolButton(frame, 'convert').scrollIntoViewIfNeeded();
    await expect(toolButton(frame, 'convert')).toBeInViewport();
    const stage = frame.locator('.studio__stage');
    const full = (await stage.boundingBox())!;

    await toolButton(frame, 'adjust').click();
    await expect(panel(frame)).toBeVisible();
    await expect(toolButton(frame, 'adjust')).toHaveAttribute('aria-pressed', 'true');
    await expect(toolButton(frame, 'adjust')).toHaveAttribute('aria-expanded', 'true');
    // The panel sits just above the row, and the whole picture is still above it.
    // Once it has slid up, the panel sits just above the row, and the whole picture is still above it.
    const row = (await frame.locator('.studio__tools').boundingBox())!;
    await expect.poll(async () => { const b = (await panel(frame).boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(row.y + 1);
    const p = (await panel(frame).boundingBox())!;
    const withPanel = (await stage.boundingBox())!;
    expect(withPanel.y + withPanel.height).toBeLessThanOrEqual(p.y + 1);
    await expect(frame.getByLabel('Brightness')).toBeVisible();

    await toolButton(frame, 'adjust').click();
    await expect(panel(frame)).toBeHidden();
    await expect(toolButton(frame, 'adjust')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await stage.boundingBox())!.height).toBeGreaterThanOrEqual(full.height - 1);

    await toolButton(frame, 'crop').click();
    await expect(panel(frame)).toBeVisible();
    await frame.getByRole('button', { name: 'Close the panel' }).click();
    await expect(panel(frame)).toBeHidden();
  });

  test('a tool with a change in the picture shows a dot', async ({ page }) => {
    const frame = await openEditor(page);
    const dot = (id: string) => toolButton(frame, id).locator('.studio__dot');
    await expect(dot('crop')).toBeHidden();
    await toolButton(frame, 'crop').click();
    await frame.getByRole('button', { name: 'Turn right' }).click();
    await expect(dot('crop')).toBeVisible();
    await expect(dot('adjust')).toBeHidden();
    await frame.getByRole('button', { name: 'Undo' }).click();
    await expect(dot('crop')).toBeHidden();
  });

  test('Back asks before losing changes; Close leaves the editor and the site comes back', async ({ page }) => {
    const frame = await openEditor(page);
    await toolButton(frame, 'crop').click();
    await frame.getByRole('button', { name: 'Turn right' }).click();
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(panel(frame)).toContainText('Changes you have not saved are lost.');
    await frame.getByRole('button', { name: 'Keep editing' }).click();
    await expect(panel(frame)).toBeHidden();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await frame.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    await expect(frame.getByRole('button', { name: 'Choose pictures' })).toBeVisible();
    await expect(page.locator('.a-top')).toBeVisible();
    // With nothing changed, Back closes at once.
    await chooseFiles(frame, ['scene.png']);
    await expect(page.locator('html')).toHaveClass(/is-editing/);
    await frame.getByRole('button', { name: 'Close the editor' }).click();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
  });

  test("the phone's own Back returns to the page, with the picture still open", async ({ page }) => {
    const frame = await openEditor(page);
    await page.goBack();
    await expect(page.locator('html')).not.toHaveClass(/is-editing/);
    await expect(page).toHaveURL(/\/image-studio\/$/);
    await expect(frame.locator('.studio__stage')).toBeVisible();
    await expect(page.locator('.a-top')).toBeVisible();
  });

  test('Save at the top right makes the file, and Download saves it', async ({ page }) => {
    const frame = await openEditor(page);
    const network = watchNetwork(page);
    await frame.locator('.studio__savetop').click();
    await expect(panel(frame)).toBeVisible();
    // Pressed again, Save leaves its panel open.
    await frame.locator('.studio__savetop').click();
    await expect(panel(frame)).toBeVisible();
    await frame.getByRole('button', { name: 'PNG', exact: true }).click();
    await expect(frame.getByRole('button', { name: 'Download' })).toBeEnabled();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(file.name).toBe('scene-edited.png');
    expect(network.requests).toEqual([]);
  });

  test('several pictures: a counter over the picture, the one before and after, and all of them behind the counter', async ({ page }) => {
    const frame = await openEditor(page, ['scene.png', 'photo-tall.png', 'photo-wide.jpg']);
    await expect(frame.locator('.studio__count')).toHaveText('1 of 3');
    await frame.getByRole('button', { name: 'The picture after' }).click();
    await expect(frame.locator('.studio__count')).toHaveText('2 of 3');
    await expect(frame.locator('.studio__size')).toHaveText('300 × 500 dots');
    await frame.getByRole('button', { name: 'The picture before' }).click();
    await expect(frame.locator('.studio__count')).toHaveText('1 of 3');
    await frame.locator('.studio__count').click();
    await expect(panel(frame)).toContainText('Your pictures');
    await frame.getByRole('button', { name: 'Edit photo-wide.jpg' }).click();
    await expect(frame.locator('.studio__count')).toHaveText('3 of 3');
    await expect(panel(frame)).toBeHidden();
  });

  test('every control takes a finger, and the editor passes the accessibility scan', async ({ page }) => {
    const frame = await openEditor(page, ['scene.png', 'photo-tall.png']);
    await toolButton(frame, 'adjust').click();
    const small = await frame.locator('.studio__editor').evaluate((editor) =>
      [...editor.querySelectorAll<HTMLElement>('button, input[type=range], select')]
        // The grabber and the small crosses on the pictures are drawn small and catch a larger area around them.
        .filter((b) => b.offsetParent && !b.matches('.studio__grabber, .studio__remove'))
        .map((b) => ({ name: b.getAttribute('aria-label') || b.textContent!.trim(), w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height }))
        .filter((b) => Math.min(b.w, b.h) < 43.5 && !(b.h >= 43.5 && b.w >= 30)),
    );
    expect(small).toEqual([]);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help} e.g. ${v.nodes[0].target.join(' ')}`)).toEqual([]);
  });
});

test('on a computer the editor stays in the page, beside the site', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A computer.');
  const frame = await openTool(page, 'image-studio');
  await chooseFiles(frame, ['scene.png']);
  await expect(frame.locator('.studio__stage')).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/is-editing/);
  await expect(page.locator('.a-top')).toBeVisible();
  await expect(frame.locator('.studio__savetop')).toBeHidden();
});
