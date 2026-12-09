// SPDX-License-Identifier: AGPL-3.0-or-later
// Full screen for tool pages (docs/ARCHITECTURE.md#full-screen): a layout mode of the page, remembered on this device only.
// The tool takes the whole window with one slim bar on top: Back, the tool's name, Exit full screen.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { chooseFiles, inspectPdf, openTool, saved, TOOLS, watchNetwork, watchProblems } from './helpers';

const KEY = 'usethiskit-full';
const isFull = (page: Page) => page.evaluate(() => document.documentElement.classList.contains('is-full'));
const enter = (page: Page) => page.getByRole('button', { name: 'Full screen', exact: true });
const exit = (page: Page) => page.getByRole('button', { name: 'Exit full screen' });
/** Full screen as chosen before on this device. The tool's sealed frame may not use storage, so it is skipped there. */
const chosen = (page: Page) => page.addInitScript((key) => { try { localStorage.setItem(key, '1'); } catch { /* the sealed frame */ } }, KEY);

/** The parts of the site that full screen puts away, and must bring back. */
async function siteShown(page: Page, shown: boolean) {
  const parts = ['.a-top', '.a-tool__crumbs', '.a-foot', '.a-tool__body'];
  for (const part of parts) {
    if (shown) await expect(page.locator(part)).toBeVisible();
    else await expect(page.locator(part)).toBeHidden();
  }
  if (shown) await expect(page.locator('h1')).toBeInViewport();
  // The tab bar is a phone's. In full screen it is never there.
  if (!shown) await expect(page.locator('.tabbar')).toBeHidden();
}

test.describe('Full screen for tool pages', () => {
  test('every tool page has the Full screen button beside the Pin, and a first-time visitor sees the normal page', async ({ page }) => {
    for (const id of TOOLS) {
      await page.goto(`/${id}/`);
      await expect(enter(page), id).toBeVisible();
      // In the same place on every tool: on the tool's name line, right after the Pin.
      expect(await enter(page).evaluate((b) => b.previousElementSibling?.matches('[data-pin]')), id).toBe(true);
      expect(await isFull(page), id).toBe(false);
    }
    await siteShown(page, true);
  });

  test('a page fetched without the setting has the normal layout and all its words', async ({ request }) => {
    const html = await (await request.get('/merge-pdf/')).text();
    expect(html).not.toMatch(/<html[^>]*class="[^"]*is-full/);
    // The words for search engines and readers are in the page itself.
    expect(html).toContain('class="a-top"');
    expect(html).toContain('<h1');
    expect(html).toContain('Questions');
    // The one inline script is allowed by its hash, and the policy allows nothing inline otherwise.
    const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1];
    expect(policy).not.toContain('unsafe-inline');
    const script = /<script>(try\{[^<]+)<\/script>/.exec(html)![1];
    const hash = await new Promise<string>((done) => import('node:crypto').then(({ createHash }) => done(createHash('sha256').update(script).digest('base64'))));
    expect(policy).toContain(`'sha256-${hash}'`);
  });

  test('Full screen gives the tool the whole window, is remembered for the next tool, and Exit puts it all back', async ({ page }) => {
    const problems = watchProblems(page);
    await openTool(page, 'merge-pdf');
    await page.waitForLoadState('networkidle');
    const network = watchNetwork(page);

    await enter(page).click();
    expect(await isFull(page)).toBe(true);
    await siteShown(page, false);
    // The keyboard lands on Exit, and screen readers hear the change.
    await expect(exit(page)).toBeFocused();
    await expect(page.locator('[data-full-status]')).toHaveText('Full screen. Press Escape to leave it.');
    // The bar: Back on the left, the tool's name, Exit on the right. Taps of 44 px at least.
    const bar = page.locator('.fsbar');
    await expect(bar).toContainText('Merge PDF');
    for (const control of [page.locator('[data-full-back]'), exit(page)]) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // The tool spans the window: a small margin at the sides, right under the bar, and at least the window's height.
    const width = page.viewportSize()!.width;
    const height = page.viewportSize()!.height;
    const frame = (await page.locator('iframe.toolframe__frame').boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    expect(frame.x).toBeLessThanOrEqual(17);
    expect(frame.x + frame.width).toBeGreaterThanOrEqual(width - 17);
    expect(frame.y).toBeLessThan(barBox.y + barBox.height + 20);
    expect(frame.y + frame.height).toBeGreaterThanOrEqual(height - 20);
    // The tool's own start button is on the first screen.
    const start = page.frameLocator('iframe.toolframe__frame').locator('.drop .btn-primary').first();
    expect((await start.boundingBox())!.y + 40).toBeLessThan(height);
    // Switching it talked to nobody.
    expect(network.requests).toEqual([]);
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe('1');

    // The next tool opens in full screen, already before anything is drawn.
    await page.goto('/split-pdf/', { waitUntil: 'commit' });
    await page.waitForSelector('body');
    expect(await isFull(page)).toBe(true);
    await expect(page.locator('.toolframe.is-ready')).toBeVisible();
    await siteShown(page, false);

    // Exit: the normal page again, and the next tool opens normally.
    await exit(page).click();
    expect(await isFull(page)).toBe(false);
    await siteShown(page, true);
    await expect(enter(page)).toBeFocused();
    await expect(page.locator('[data-full-status]')).toHaveText('Full screen is off.');
    await page.goto('/blur-image/');
    expect(await isFull(page)).toBe(false);
    await siteShown(page, true);
    expect(problems.list).toEqual([]);
  });

  test('Escape leaves full screen', async ({ page, isMobile }) => {
    test.skip(isMobile, 'A phone has no Escape key.');
    await openTool(page, 'rotate-pdf');
    await enter(page).click();
    expect(await isFull(page)).toBe(true);
    await page.keyboard.press('Escape');
    expect(await isFull(page)).toBe(false);
    await siteShown(page, true);
  });

  test('Back returns to where the person came from, or to All tools', async ({ page, browserName }) => {
    await chosen(page);
    // From the tool shelf: Back goes back to it. In Firefox, as the test tool drives it, going back from any tool
    // page closes the tab, the browser's own Back included and without full screen (seen 8 December 2026). There
    // only the way to All tools is checked.
    if (browserName !== 'firefox') {
      await page.goto('/apps/');
      await page.locator('.shelf a[href="/compress-pdf/"]').click();
      await expect(page).toHaveURL(/\/compress-pdf\/$/);
      expect(await isFull(page)).toBe(true);
      await page.locator('[data-full-back]').click();
      await expect(page).toHaveURL(/\/apps\/$/);
    }
    // Opened straight from outside the site: Back goes to All tools.
    const fresh = await page.context().newPage();
    await chosen(fresh);
    await fresh.goto('/compress-pdf/');
    expect(await isFull(fresh)).toBe(true);
    await fresh.locator('[data-full-back]').click();
    await expect(fresh).toHaveURL(/\/tools\/$/);
    // All tools is not a tool page, and stays as it is.
    expect(await isFull(fresh)).toBe(false);
    await expect(fresh.locator('.a-top')).toBeVisible();
  });

  test('two PDFs are merged end to end in full screen', async ({ page }) => {
    const problems = watchProblems(page);
    await chosen(page);
    const frame = await openTool(page, 'merge-pdf');
    expect(await isFull(page)).toBe(true);
    await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
    await expect(frame.locator('.filerow')).toHaveCount(2);
    const network = watchNetwork(page);
    await frame.getByRole('button', { name: 'Merge 2 files' }).click();
    await expect(frame.getByText('Your PDF is ready')).toBeVisible();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3', 'BRAVO page 1', 'BRAVO page 2']);
    expect(network.requests).toEqual([]);
    // Still in full screen after the work: the frame's height reports still apply.
    expect(await isFull(page)).toBe(true);
    expect(problems.list).toEqual([]);
  });

  test.describe('accessibility in full screen', () => {
    // In Firefox the scanner now and then closes the test tab while it reads the sealed frame (accessibility.spec.ts).
    test.describe.configure({ retries: 2 });
    for (const id of ['pdf-studio', 'merge-pdf', 'resize-image']) {
      test(`${id} in full screen`, async ({ page }) => {
        await chosen(page);
        await openTool(page, id);
        expect(await isFull(page)).toBe(true);
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.help} e.g. ${v.nodes[0].target.join(' ')}`)).toEqual([]);
        // The page still has its heading, for screen readers, though it is not drawn.
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      });
    }
  });
});
