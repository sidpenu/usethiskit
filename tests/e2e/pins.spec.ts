// SPDX-License-Identifier: AGPL-3.0-or-later
// Pinned tools: a person's most used tools come first. The list is kept on the device only.
import { expect, test } from '@playwright/test';
import { TOOLS, engineArrived, watchNetwork, watchProblems } from './helpers';

const shown = (page: import('@playwright/test').Page) => page.locator('.quick__item:visible');
const pinnedIcons = (page: import('@playwright/test').Page) => page.locator('[data-shelf-list="pinned"] .appicon__name');

test.describe('Pinned tools', () => {
  test('a tool pinned on its page becomes the first screen of the homepage, and stays after a reload', async ({ page }) => {
    const problems = watchProblems(page);
    await page.goto('/');
    // Nothing pinned: the six most used tools.
    await expect(shown(page)).toHaveCount(6);
    await expect(page.locator('.quick__title')).toBeHidden();

    await page.goto('/split-pdf/');
    // The page fetches its own icons a moment after it loads. Those are not pinning.
    await page.waitForLoadState('networkidle');
    const network = watchNetwork(page);
    const pin = page.getByRole('button', { name: 'Pin Split PDF to the top of my tools' });
    await expect(pin).toHaveAttribute('aria-pressed', 'false');
    await pin.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(pin).toContainText('Pinned');
    // Pinning talks to nobody.
    expect(network.requests).toEqual([]);

    await page.goto('/blur-image/');
    await page.getByRole('button', { name: 'Pin Blur Image to the top of my tools' }).click();

    await page.goto('/');
    await expect(page.locator('.quick__title')).toHaveText('Your pinned tools');
    await expect(shown(page)).toHaveText(['Split PDF', 'Blur Image']);
    await page.reload();
    await expect(shown(page)).toHaveText(['Split PDF', 'Blur Image']);

    // Unpinned on its page, it leaves the homepage again.
    await page.goto('/split-pdf/');
    await page.getByRole('button', { name: 'Pin Split PDF to the top of my tools' }).click();
    // Leaving before the engine has arrived would make Firefox report the cancelled transfer (see engineArrived).
    await engineArrived(page);
    await page.goto('/');
    await expect(shown(page)).toHaveText(['Blur Image']);
    expect(problems.list).toEqual([]);
  });

  test('tools can be chosen on the homepage itself, and with none chosen the usual six come back', async ({ page }) => {
    await page.goto('/');
    const open = page.getByRole('button', { name: 'Choose my tools' });
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await open.click();
    await expect(open).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('checkbox', { name: 'Rotate PDF' }).check();
    await page.getByRole('checkbox', { name: 'CSV to JSON' }).check();
    await expect(shown(page)).toHaveText(['Rotate PDF', 'CSV to JSON']);
    await page.getByRole('checkbox', { name: 'Rotate PDF' }).uncheck();
    await page.getByRole('checkbox', { name: 'CSV to JSON' }).uncheck();
    await expect(shown(page)).toHaveCount(6);
    // PDF Studio leads the usual six (the owner's choice, 8 December 2026).
    await expect(shown(page).first()).toHaveText('PDF Studio');
  });

  test('the page the installed site opens on shows every tool as an icon, in a box per kind of file, pinned ones on top', async ({ page, request }) => {
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    expect(manifest.start_url).toBe('/apps/');

    await page.goto('/apps/');
    // It repeats the list of all tools in another shape, so search engines are told to leave it out.
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    expect(await (await request.get('/sitemap.xml')).text()).not.toContain('/apps/');
    const icons = page.locator('.shelf .appicon');
    await expect(icons).toHaveCount(TOOLS.length);
    for (const id of TOOLS) await expect(page.locator(`.shelf a[href="/${id}/"]`)).toBeVisible();
    // A box per kind of file, each with its name in a coloured heading.
    await expect(page.locator('.shelf__group[data-shelf-group] .shelf__title')).toHaveText(['PDF', 'Images', 'Data']);
    await expect(pinnedIcons(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Choose my tools' }).click();
    await page.getByRole('checkbox', { name: 'PDF to JPG' }).check();
    await page.getByRole('checkbox', { name: 'Compress Image' }).check();
    await expect(pinnedIcons(page)).toHaveText(['PDF to JPG', 'Compress Image']);
    // A pinned tool shows only in Pinned: nothing appears twice, and every tool is still there.
    await expect(icons).toHaveCount(TOOLS.length);
    await expect(page.locator('[data-shelf-group] a[href="/pdf-to-jpg/"]')).toHaveCount(0);
    await pinnedIcons(page).nth(0).click();
    await expect(page).toHaveURL(/\/pdf-to-jpg\/$/);
    await expect(page.getByRole('button', { name: 'Pin PDF to JPG to the top of my tools' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('Arrange, as in the PDF page sorter: a pin adds a tool, a cross takes it off, the arrow keys move a pinned one', async ({ page }) => {
    await page.goto('/apps/');
    await page.waitForLoadState('networkidle');
    const network = watchNetwork(page);
    const arrange = page.getByRole('button', { name: 'Arrange' });
    // The pins and handles are not in the way until they are asked for.
    await expect(page.getByRole('button', { name: 'Pin Merge PDF to the top of my tools' })).toBeHidden();
    await arrange.focus();
    await page.keyboard.press('Enter');
    // While arranging, the button says Save, and keeps the keyboard's place.
    await expect(page.getByRole('button', { name: 'Save' })).toBeFocused();
    for (const name of ['Merge PDF', 'Blur Image', 'Rotate PDF']) {
      const pin = page.getByRole('button', { name: `Pin ${name} to the top of my tools` });
      await pin.focus();
      await page.keyboard.press('Enter');
      await expect(pin).toHaveAttribute('aria-pressed', 'true');
      // The button keeps the keyboard's place after its tool moves into Pinned.
      await expect(pin).toBeFocused();
    }
    await expect(pinnedIcons(page)).toHaveText(['Merge PDF', 'Blur Image', 'Rotate PDF']);
    await expect(page.locator('[data-shelf-status]')).toHaveText('Rotate PDF is pinned.');
    // A pinned icon is moved itself: the keys, or held and dragged. It tells screen readers how.
    const handle = page.locator('[data-shelf-list="pinned"] a[href="/rotate-pdf/"]');
    await expect(handle).toHaveAttribute('aria-describedby', 'shelf-tip-rotate-pdf shelf-arrangehint');
    await handle.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(pinnedIcons(page)).toHaveText(['Merge PDF', 'Rotate PDF', 'Blur Image']);
    await expect(page.locator('[data-shelf-status]')).toHaveText('Rotate PDF is now number 2 of your pinned tools.');
    await expect(handle).toBeFocused();
    await page.keyboard.press('Home');
    await expect(pinnedIcons(page)).toHaveText(['Rotate PDF', 'Merge PDF', 'Blur Image']);
    await page.keyboard.press('ArrowLeft');
    await expect(pinnedIcons(page)).toHaveText(['Rotate PDF', 'Merge PDF', 'Blur Image']);
    // While arranging, Enter on an icon does not open the tool.
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/apps\/$/);
    // None of it talked to anybody.
    expect(network.requests).toEqual([]);
    // The order is the same after a reload, and on the homepage.
    await page.reload();
    await expect(pinnedIcons(page)).toHaveText(['Rotate PDF', 'Merge PDF', 'Blur Image']);
    await page.goto('/');
    await expect(shown(page)).toHaveText(['Rotate PDF', 'Merge PDF', 'Blur Image']);
    await page.goto('/apps/');
    await page.getByRole('button', { name: 'Arrange' }).click();
    // The cross takes it off, and it goes back to its own place in its own box.
    const cross = page.getByRole('button', { name: 'Pin Blur Image to the top of my tools' });
    await cross.focus();
    await page.keyboard.press('Enter');
    await expect(pinnedIcons(page)).toHaveText(['Rotate PDF', 'Merge PDF']);
    // Its own place is right after Remove Photo Location, however many picture tools come before the two.
    await expect(page.locator('[data-shelf-list="image"] .appicon__name', { hasText: 'Blur Image' })).toHaveCount(1);
    const names = await page.locator('[data-shelf-list="image"] .appicon__name').allTextContents();
    expect(names.indexOf('Blur Image')).toBe(names.indexOf('Remove Photo Location') + 1);
  });

  test('on a phone, a pinned tool is moved by holding it and dragging it', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'A finger on a phone. A mouse is tested below.');
    await page.goto('/apps/');
    await page.evaluate(() => localStorage.setItem('usethiskit-pins', JSON.stringify(['edit-pdf', 'blur-image', 'merge-pdf'])));
    await page.reload();
    await page.getByRole('button', { name: 'Arrange' }).click();
    const handle = page.locator('[data-shelf-list="pinned"] a[href="/merge-pdf/"]');
    await handle.scrollIntoViewIfNeeded();
    const from = (await handle.boundingBox())!;
    const onto = (await page.locator('[data-shelf-list="pinned"] li[data-tool="edit-pdf"] .tile').boundingBox())!;
    // A finger: down on Merge PDF, along, and up over Edit PDF.
    await handle.evaluate((el, [x0, y0, x1, y1]) => {
      const fire = (type: string, x: number, y: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
      fire('pointerdown', x0, y0);
      for (let i = 1; i <= 6; i++) fire('pointermove', x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6);
      fire('pointerup', x1, y1);
    }, [from.x + from.width / 2, from.y + from.height / 2, onto.x + onto.width / 2, onto.y + onto.height / 2]);
    await expect(pinnedIcons(page)).toHaveText(['Merge PDF', 'Edit PDF', 'Blur Image']);
  });

  test('with a mouse, a tool is dragged into Pinned, to a place in it, and back out', async ({ page, browserName, isMobile }) => {
    test.skip(isMobile, 'Dragging is for a mouse. Phones use Arrange.');
    test.skip(browserName === 'firefox', 'The test tool cannot finish a mouse drag in Firefox (AGENTS.md).');
    // A window tall enough to hold both ends of the drag, as on a desktop.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/apps/');
    await page.evaluate(() => localStorage.setItem('usethiskit-pins', JSON.stringify(['edit-pdf', 'blur-image'])));
    await page.reload();
    await expect(pinnedIcons(page)).toHaveText(['Edit PDF', 'Blur Image']);
    // Dropped on the left half of Blur Image: it goes just before it.
    const target = page.locator('[data-shelf-list="pinned"] li[data-tool="blur-image"]');
    await page.locator('.shelf__item[data-tool="resize-image"] .appicon').dragTo(target, { targetPosition: { x: 6, y: 30 } });
    await expect(pinnedIcons(page)).toHaveText(['Edit PDF', 'Resize Image', 'Blur Image']);
    // Dragged out onto its own box, it is no longer pinned.
    await page.locator('[data-shelf-list="pinned"] li[data-tool="edit-pdf"] .appicon').dragTo(page.locator('[data-shelf-group][data-family="pdf"] .shelf__head'));
    await expect(pinnedIcons(page)).toHaveText(['Resize Image', 'Blur Image']);
    expect(await page.evaluate(() => localStorage.getItem('usethiskit-pins'))).toBe('["resize-image","blur-image"]');
  });

  test('each icon says what its tool does: on pointing, on keyboard focus, and to screen readers', async ({ page, isMobile }) => {
    await page.goto('/tools/');
    const link = page.locator('.shelf a[href="/merge-pdf/"]');
    const tip = page.locator('#shelf-tip-merge-pdf');
    // Real text in the page, tied to the link, so a screen reader reads it as the link's description.
    await expect(link).toHaveAttribute('aria-describedby', 'shelf-tip-merge-pdf');
    await expect(tip).toHaveText('Join several PDFs into one file, in the order you choose.');
    await expect(tip).toBeHidden();
    if (!isMobile) {
      await link.hover();
      await expect(tip).toBeVisible();
      await page.mouse.move(0, 0);
      await expect(tip).toBeHidden();
    }
    await link.focus();
    await expect(tip).toBeVisible();
    // It stays inside the window, even for an icon at the edge.
    const edge = page.locator('.shelf a[href="/protect-pdf/"]');
    await edge.focus();
    const box = (await page.locator('#shelf-tip-protect-pdf').boundingBox())!;
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(page.locator('#shelf-tip-protect-pdf')).toBeHidden();
    // A phone cannot point: a small "i" on each icon opens the description, and a tap elsewhere closes it.
    const info = page.getByRole('button', { name: 'What Merge PDF does' });
    if (!isMobile) {
      await expect(info).toBeHidden();
      return;
    }
    await info.tap();
    await expect(info).toHaveAttribute('aria-expanded', 'true');
    await expect(tip).toBeVisible();
    const other = page.getByRole('button', { name: 'What Split PDF does' });
    await other.tap();
    await expect(tip).toBeHidden();
    await expect(page.locator('#shelf-tip-split-pdf')).toBeVisible();
    await page.locator('h1').first().tap({ force: true });
    await expect(page.locator('#shelf-tip-split-pdf')).toBeHidden();
  });
});
