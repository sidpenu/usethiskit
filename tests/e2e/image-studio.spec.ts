// SPDX-License-Identifier: AGPL-3.0-or-later
// Image Studio (docs/ARCHITECTURE.md#the-two-studios): open, crop, turn, flip, adjust, hide, undo and redo, save one picture and
// several. Each saved file is opened again by a separate program and its dots are checked.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { chooseFiles, fixture, inspectImage, openTool, readPixels, readZip, saved, unpack, watchNetwork, watchProblems } from './helpers';

/**
 * Opens a tool's panel. On a phone the panel starts closed and a second tap on a tool closes it, so a tool that is
 * already open is left as it is; Save is the button at the top right there (docs/DESIGN.md).
 */
async function tool(frame: FrameLocator, id: string) {
  const button = frame.locator(`.studio__tool[data-tool="${id}"]`);
  if (id === 'save' && !(await button.isVisible())) {
    if ((await frame.locator('.studio__panel #studio-title').textContent()) !== 'Save' || !(await frame.locator('.studio__panel').isVisible())) await frame.locator('.studio__savetop').click();
    return;
  }
  if ((await button.getAttribute('aria-pressed')) === 'true') return;
  await button.click();
}

/** Opens the Save panel as PNG, waits until the file is made, and downloads it. */
async function savePng(page: Page, frame: FrameLocator) {
  await tool(frame, 'save');
  await frame.getByRole('button', { name: 'PNG', exact: true }).click();
  await expect(frame.locator('.studio__saveinfo')).toContainText('.png');
  await expect(frame.getByRole('button', { name: 'Download' })).toBeEnabled();
  return saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
}

/** Opens one of several pictures: from the strip on a computer, from "Your pictures" behind the counter on a phone. */
async function pick(frame: FrameLocator, name: string) {
  const button = frame.getByRole('button', { name: `Edit ${name}` });
  if (!(await button.isVisible())) await frame.locator('.studio__count').click();
  await button.click();
}

/** The colour of one dot of a saved picture, as "r,g,b". */
const at = (p: ReturnType<typeof readPixels>, x: number, y: number) => [...p.data.subarray((y * p.width + x) * p.n, (y * p.width + x) * p.n + 3)].join();

/** Drags a corner of the crop frame, as a finger does. Events are made inside the page (Firefox cannot drag in the frame). */
async function dragHandle(frame: FrameLocator, corner: string, toX: number, toY: number) {
  await frame.locator(`.cropbox__handle--${corner}`).evaluate((handle, [fx, fy]) => {
    const layer = handle.closest('.cropbox')!;
    const rect = layer.getBoundingClientRect();
    // Pressed exactly on the frame's corner, so the corner follows the finger to the very dot.
    const box = handle.closest('.cropbox__frame')!.getBoundingClientRect();
    const fire = (target: Element, type: string, x: number, y: number) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: 0, clientX: x, clientY: y }));
    const corner = (handle as HTMLElement).dataset.corner!;
    fire(handle, 'pointerdown', corner.endsWith('e') ? box.right : box.left, corner.startsWith('s') ? box.bottom : box.top);
    fire(layer, 'pointermove', rect.left + rect.width * fx, rect.top + rect.height * fy);
    fire(layer, 'pointerup', rect.left + rect.width * fx, rect.top + rect.height * fy);
  }, [toX, toY]);
}

test.describe('Image Studio', () => {
  test('crop to 1:1 and save: exactly the square in the middle, with no request and no error', async ({ page }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'image-studio');
    const network = watchNetwork(page);
    await chooseFiles(frame, ['scene.png']);
    await expect(frame.locator('.studio__size')).toHaveText('1200 × 800 dots');
    await tool(frame, 'crop');
    await frame.getByRole('button', { name: '1:1' }).click();
    await expect(frame.locator('.studio__hint').first()).toContainText('800 × 800');
    await frame.getByRole('button', { name: 'Apply crop' }).click();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 800 dots');
    const file = await savePng(page, frame);
    expect(file.name).toBe('scene-edited.png');
    const after = readPixels(file.path);
    const before = readPixels(fixture('scene.png'));
    expect([after.width, after.height]).toEqual([800, 800]);
    // The square in the middle: its top left dot is the original's dot at (200, 0).
    for (const [x, y] of [[0, 0], [400, 300], [799, 799]]) expect(at(after, x, y), `${x},${y}`).toBe(at(before, x + 200, y));
    expect(network.requests).toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('leaving Crop keeps the frame: what is seen is what is saved', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    await tool(frame, 'crop');
    await frame.getByRole('button', { name: '16:9' }).click();
    // 1200 wide and 16:9 is 1200 by 675.
    await tool(frame, 'save');
    await expect(frame.locator('.studio__saveinfo')).toContainText('1200 × 675');
  });

  test('a corner dragged by a finger makes a free crop of that size', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    await tool(frame, 'crop');
    await expect(frame.locator('.cropbox__frame')).toBeVisible();
    // The bottom right corner to the middle of the picture: 600 by 400 from the top left.
    await dragHandle(frame, 'se', 0.5, 0.5);
    await expect(frame.locator('.studio__hint').first()).toContainText('600 × 400');
    const file = await savePng(page, frame);
    expect(inspectImage(file.path)).toMatchObject({ width: 600, height: 400, png: true });
  });

  test('turn right, then mirror: every quarter lands where it should', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['quadrants-200.png']);
    await tool(frame, 'crop');
    await frame.getByRole('button', { name: 'Turn right' }).click();
    await frame.getByRole('button', { name: 'Mirror' }).click();
    const p = readPixels((await savePng(page, frame)).path);
    expect([p.width, p.height]).toEqual([200, 200]);
    // Red top left, green top right, blue bottom left, yellow bottom right. Turned right: blue, red / yellow, green.
    // Then mirrored: red, blue / green, yellow.
    expect(at(p, 20, 20)).toBe('230,30,30');
    expect(at(p, 180, 20)).toBe('30,60,220');
    expect(at(p, 20, 180)).toBe('30,200,60');
    expect(at(p, 180, 180)).toBe('240,220,30');
  });

  test('adjusting changes the saved dots in the expected direction', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    await tool(frame, 'adjust');
    await frame.getByRole('button', { name: 'Black and white' }).click();
    await expect(frame.getByLabel('Colour')).toHaveValue('-100');
    const grey = readPixels((await savePng(page, frame)).path);
    for (const [x, y] of [[100, 100], [870, 220], [600, 700]]) {
      const [r, g, b] = at(grey, x, y).split(',').map(Number);
      expect(r === g && g === b, `${x},${y} is grey: ${r},${g},${b}`).toBe(true);
    }
    // Warmer: more red and less blue than the original, in the sky.
    await tool(frame, 'adjust');
    await frame.getByRole('button', { name: 'Warmer' }).click();
    const warm = readPixels((await savePng(page, frame)).path);
    const before = readPixels(fixture('scene.png'));
    const [r0, , b0] = at(before, 600, 50).split(',').map(Number);
    const [r1, , b1] = at(warm, 600, 50).split(',').map(Number);
    expect(r1).toBeGreaterThan(r0);
    expect(b1).toBeLessThan(b0);
  });

  test('a part hidden with Black out is black in the saved picture, and the rest is unchanged', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    await tool(frame, 'hide');
    await frame.getByRole('button', { name: 'Black out' }).click();
    await frame.getByRole('button', { name: 'Add a box' }).click();
    await expect(frame.locator('.boxlayer__box')).toHaveCount(1);
    const after = readPixels((await savePng(page, frame)).path);
    const before = readPixels(fixture('scene.png'));
    // "Add a box" puts a box in the middle of the picture. Its middle is black; the corners of the picture are not touched.
    expect(at(after, 600, 400)).toBe('0,0,0');
    expect(at(after, 5, 5)).toBe(at(before, 5, 5));
    expect(at(after, 1190, 790)).toBe(at(before, 1190, 790));
  });

  test('undo and redo step back and forth, and Start over can be undone', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    const undo = frame.getByRole('button', { name: 'Undo' });
    const redo = frame.getByRole('button', { name: 'Redo' });
    await expect(undo).toBeDisabled();
    await tool(frame, 'crop');
    await frame.getByRole('button', { name: 'Turn right' }).click();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    await undo.click();
    await expect(frame.locator('.studio__size')).toHaveText('1200 × 800 dots');
    await redo.click();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    await frame.getByRole('button', { name: 'Start over' }).click();
    await expect(frame.locator('.studio__size')).toHaveText('1200 × 800 dots');
    await undo.click();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    const file = await savePng(page, frame);
    expect(inspectImage(file.path)).toMatchObject({ width: 800, height: 1200 });
  });

  test('several pictures: each keeps its own changes, and Save all gives one ZIP', async ({ page }, testInfo) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png', 'photo-tall.png']);
    await expect(frame.locator('.studio__chip:not(.studio__chip--add)')).toHaveCount(2);
    // The first picture is turned. The second is left as it is.
    await tool(frame, 'crop');
    await frame.getByRole('button', { name: 'Turn right' }).click();
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    await pick(frame, 'photo-tall.png');
    await expect(frame.locator('.studio__size')).toHaveText('300 × 500 dots');
    await pick(frame, 'scene.png');
    await expect(frame.locator('.studio__size')).toHaveText('800 × 1200 dots');
    await tool(frame, 'save');
    await frame.getByRole('button', { name: 'PNG', exact: true }).click();
    const zip = await saved(page, () => frame.getByRole('button', { name: 'Save all as one ZIP' }).click());
    expect(zip.name).toBe('edited-pictures.zip');
    const entries = readZip(zip.path);
    expect(entries.map((e) => e.name)).toEqual(['scene-edited.png', 'photo-tall-edited.png']);
    expect(inspectImage(unpack(testInfo, entries[0]))).toMatchObject({ width: 800, height: 1200, png: true });
    expect(inspectImage(unpack(testInfo, entries[1]))).toMatchObject({ width: 300, height: 500, png: true });
  });

  test('Compress offers a JPG with a quality slider, and a lower quality makes a smaller file', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    await tool(frame, 'compress');
    await expect(frame.getByRole('button', { name: 'JPG', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(frame.locator('.studio__saveinfo')).toContainText('% smaller');
    const high = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const before = await frame.locator('.studio__saveinfo').textContent();
    await frame.getByLabel('Quality').fill('40');
    // The file is made again a moment after the slider stops. Wait for the new size.
    await expect(frame.locator('.studio__saveinfo')).not.toHaveText(before ?? '');
    await expect(frame.locator('.studio__saveinfo')).toContainText('% smaller');
    await expect(frame.getByRole('button', { name: 'Download' })).toBeEnabled();
    const low = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const { statSync } = await import('node:fs');
    expect(statSync(low.path).size).toBeLessThan(statSync(high.path).size);
    expect(inspectImage(low.path)).toMatchObject({ width: 1200, height: 800, jpeg: true });
  });

  test('a phone photo is saved upright, as a JPG, without its hidden details', async ({ page }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['photo-phone.jpg']);
    await tool(frame, 'save');
    await expect(frame.locator('.studio__saveinfo')).toContainText('photo-phone-edited.jpg');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    // Stored 480 by 640 with a note that it is turned. Upright, it is 640 by 480.
    expect(inspectImage(file.path)).toMatchObject({ width: 640, height: 480, jpeg: true });
    const bytes = new Uint8Array(await (await import('node:fs/promises')).readFile(file.path));
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.includes('Exif'), 'no Exif block').toBe(false);
    expect(text.includes('Acme'), 'no phone maker').toBe(false);
  });

  test('full screen: the picture takes the room the window gives, and Exit gives the usual size back', async ({ page, isMobile }) => {
    test.skip(isMobile, 'On a phone the editor fills the screen by itself once a picture is open: image-studio-phone.spec.ts.');
    const problems = watchProblems(page);
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    const stage = frame.locator('.studio__stage');
    await expect(stage).toBeVisible();
    // The size settles a moment after a change of width (the tool waits for the page to fit the frame).
    const settled = async () => { await page.waitForTimeout(700); return (await stage.boundingBox())!; };
    const before = await settled();

    await page.getByRole('button', { name: 'Full screen', exact: true }).click();
    await expect(page.locator('html')).toHaveClass(/is-full/);
    const full = await settled();
    // Nothing of the tool runs off its side, and the whole picture is on the screen's width.
    const sideways = await page.frames().find((f) => f !== page.mainFrame())!.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(sideways).toBeLessThanOrEqual(0);
    expect(full.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    // On a computer the picture is beside its tools and grows into the window's height. On a phone the tools are
    // under it, so the frame is longer than the window and the picture keeps its usual size.
    if (!isMobile) expect(full.height).toBeGreaterThan(before.height + 20);

    await page.getByRole('button', { name: 'Exit full screen' }).click();
    await expect(page.locator('html')).not.toHaveClass(/is-full/);
    const after = await settled();
    expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(2);
    expect(problems.list).toEqual([]);
  });
  test('on a phone the picture stays on the screen while each tool is used and a slider is dragged by a finger', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'The phone layout.');
    const problems = watchProblems(page);
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    const stage = frame.locator('.studio__stage');
    await expect(stage).toBeVisible();
    const screen = page.viewportSize()!;
    /** The whole picture, the open panel and the row of tools are inside the visible screen. */
    const allInView = async (what: string) => {
      for (const [name, part] of [['picture', stage], ['panel', frame.locator('.studio__panel')], ['tools', frame.locator('.studio__tools')]] as const) {
        const box = (await part.boundingBox())!;
        expect(box.y, `${what}: top of the ${name}`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `${what}: bottom of the ${name}`).toBeLessThanOrEqual(screen.height + 1);
      }
      // The picture is a real size, not squeezed away.
      expect((await stage.boundingBox())!.height, `${what}: height of the picture`).toBeGreaterThan(100);
    };
    for (const id of ['crop', 'adjust', 'hide', 'resize', 'compress', 'convert', 'save']) {
      await tool(frame, id);
      await page.waitForTimeout(600);
      await allInView(id);
    }

    // Adjust: drag the Warmth slider with a finger. The picture stays where it is, and changes.
    await tool(frame, 'adjust');
    await page.waitForTimeout(600);
    const slider = frame.locator('#studio-warmth');
    await slider.scrollIntoViewIfNeeded();
    const before = (await stage.boundingBox())!;
    const box = (await slider.boundingBox())!;
    await slider.evaluate((input, [x0, x1, y]) => {
      // A finger's drag, made inside the page: press in the middle, move to the right, lift.
      const fire = (type: string, x: number) => input.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 3, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y }));
      fire('pointerdown', x0);
      (input as HTMLInputElement).value = '60';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fire('pointermove', x1);
      fire('pointerup', x1);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, [box.width / 2, box.width * 0.8, box.height / 2]);
    await expect(frame.locator('.studio__sliderrow output[for="studio-warmth"]')).toHaveText('+60');
    const after = (await stage.boundingBox())!;
    expect(Math.abs(after.y - before.y), 'the picture did not move').toBeLessThanOrEqual(1);
    await allInView('after the drag');
    expect(problems.list).toEqual([]);
  });

  for (const width of [650, 900]) {
    test.describe(`${width} px wide`, () => {
      // Set when the browser starts: the installed Firefox hangs when a running test resizes the window.
      test.use({ viewport: { width, height: 900 } });
      test('in a window between a phone and a computer the controls keep their size and the picture has most of the room', async ({ page, isMobile }) => {
        test.skip(isMobile, 'Window widths of a computer.');
        const frame = await openTool(page, 'image-studio');
        // A picture taller than it is wide, as in the owner's report.
        await chooseFiles(frame, ['photo-tall.png']);
        await expect(frame.locator('.studio__stage')).toBeVisible();
        for (const id of ['crop', 'adjust', 'hide', 'resize', 'compress', 'convert', 'save']) {
          await tool(frame, id);
          // The size settles a moment after a change (the tool waits for the page to fit the frame).
          await page.waitForTimeout(500);
          const seen = await frame.locator('.studio__editor').evaluate((editor) => {
            const box = (el: Element) => el.getBoundingClientRect();
            const buttons = [...editor.querySelectorAll<HTMLElement>('.studio__right button')].filter((b) => b.offsetParent);
            const tallest = buttons.reduce((a, b) => (box(b).height > a.height ? { height: box(b).height, name: b.textContent!.trim() } : a), { height: 0, name: '' });
            const e = box(editor);
            const view = box(editor.querySelector('.studio__view')!);
            const stage = box(editor.querySelector('.studio__stage')!);
            // The picture's own room: the view, less the band for the size above it and the buttons over its corners below it.
            const pad = getComputedStyle(editor.querySelector('.studio__view')!);
            const roomW = view.width - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
            const roomH = view.height - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom);
            return { tallest, share: (view.width * view.height) / (e.width * e.height), fill: Math.max(stage.width / roomW, stage.height / roomH) };
          });
          expect(seen.tallest.height, `${width} px, ${id}: "${seen.tallest.name}" is no taller than a usual button`).toBeLessThanOrEqual(56);
          // With a tool's panel open above the row of tools, the picture still has the larger part of the screen.
          expect(seen.share, `${width} px, ${id}: the picture's box is at least two fifths of the tool`).toBeGreaterThanOrEqual(0.4);
          // No wide empty bands: the picture reaches its box's edges one way or the other.
          expect(seen.fill, `${width} px, ${id}: the picture fills its box one way`).toBeGreaterThanOrEqual(0.9);
        }
      });
    });
  }

  test('on a phone a real touch drag on a slider moves it, with the picture still on the screen', async ({ page, isMobile, browserName }) => {
    test.skip(!isMobile, 'The phone layout.');
    test.skip(browserName === 'webkit', 'The test tool cannot drag a range control by touch in WebKit; the event-made drag above covers it.');
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['scene.png']);
    await tool(frame, 'adjust');
    await page.waitForTimeout(600);
    const slider = frame.locator('#studio-brightness');
    const box = (await slider.boundingBox())!;
    const y = box.y + box.height / 2;
    // The test tool's mouse stands in for the finger: press on the middle of the slider and move right.
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, y, { steps: 6 });
    await page.mouse.up();
    await expect(frame.locator('output[for="studio-brightness"]')).not.toHaveText('0');
    const picture = (await frame.locator('.studio__stage').boundingBox())!;
    expect(picture.y).toBeGreaterThanOrEqual(0);
    expect(picture.y + picture.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  });
});
