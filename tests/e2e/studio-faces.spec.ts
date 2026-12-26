// SPDX-License-Identifier: AGPL-3.0-or-later
// "Find faces" in Image Studio's Hide tool (docs/ARCHITECTURE.md#finding-faces, docs/ARCHITECTURE.md#the-two-studios): the same face finder as Blur Image
// (packages/face-finder/src/ui.ts), downloaded from this site the first time the button is pressed. The test
// pictures are made-up drawings (tests/faces-fixture.mjs): no photo of anyone is used. They show the tool works;
// they say nothing about real photos of real people.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { FACE_PICTURES } from '../faces-fixture.mjs';
import { chooseFiles, fixture, offlineCopy, offlineReady, openTool, readPixels, saved, startSite, watchProblems } from './helpers';

const isOnDemand = (path: string) => path.startsWith('/_ondemand/');
/** Finding takes a moment, longer the first time: the finder is downloaded and started. */
const FINDING = { timeout: 90_000 };
/**
 * Opens a tool's panel. On a phone the panel starts closed and a second tap on a tool closes it, so a tool that is
 * already open is left as it is; Save is the button at the top right there (docs/DESIGN.md).
 */
async function tool(frame: FrameLocator, id: string) {
  const button = frame.locator(`.studio__tool[data-tool="${id}"]`);
  if (id === 'save' && !(await button.isVisible())) {
    // On a phone one press on Save saves the file at once (and then shows the Save bar): that download is waited for,
    // so a later download in the test is the one it asks for.
    await expect(frame.locator('.studio__savetop')).toHaveAttribute('data-ready', 'true');
    const made = frame.owner().page().waitForEvent('download');
    await frame.locator('.studio__savetop').click();
    await made;
    return;
  }
  if ((await button.getAttribute('aria-pressed')) === 'true') return;
  await button.click();
}

/** Where each oval is, in dots of the picture, read from the box layer. */
async function ovals(frame: FrameLocator, width: number, height: number) {
  return frame.locator('.boxlayer__box').evaluateAll(
    (boxes, [w, h]) =>
      boxes.map((box) => {
        const s = (box as HTMLElement).style;
        const x = (parseFloat(s.left) / 100) * w;
        const y = (parseFloat(s.top) / 100) * h;
        const bw = (parseFloat(s.width) / 100) * w;
        const bh = (parseFloat(s.height) / 100) * h;
        return { cx: x + bw / 2, cy: y + bh / 2, w: bw, h: bh, oval: box.classList.contains('is-oval') };
      }),
    [width, height],
  );
}

/** Records every request the page makes from now on, except the page's own blob: and data: addresses. */
function requests(page: Page): string[] {
  const list: string[] = [];
  page.on('request', (r) => {
    if (!/^(blob|data):/.test(r.url())) list.push(r.url());
  });
  return list;
}

async function findFaces(frame: FrameLocator): Promise<string> {
  await frame.getByRole('button', { name: 'Find faces' }).click();
  // On a phone the answer is a few words, which open to the whole of it when tapped.
  const answer = frame.locator('.facefind__answer .notice, .facefind__answer .facefind__brief');
  await expect(answer).toBeVisible(FINDING);
  if ((await answer.getAttribute('aria-expanded')) === 'false') {
    await answer.click();
    await expect(answer).toHaveAttribute('aria-expanded', 'true');
  }
  return (await answer.textContent()) ?? '';
}

/** On a phone, the whole picture is inside the visible screen. */
async function pictureInView(page: Page, frame: FrameLocator, what: string) {
  const box = (await frame.locator('.studio__stage').boundingBox())!;
  expect(box.y, `${what}: top of the picture`).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `${what}: bottom of the picture`).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
}

test.describe('Image Studio: Find faces', () => {
  test.describe.configure({ timeout: 150_000 });

  test('finds the four drawn faces, puts an oval on each, and the saved picture has them covered', async ({ page, baseURL, isMobile }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'image-studio');
    const asked = requests(page);
    await chooseFiles(frame, ['faces.png']);
    await tool(frame, 'hide');
    // Before anything is downloaded, the person is told it will be, and how much.
    await expect(frame.locator('.facefind__note')).toHaveText('Looks for faces on this device. The first time, the face finder is downloaded from this site, about 15 MB.');
    expect(asked.filter((url) => url.includes('/_ondemand/')), 'nothing of the finder is fetched before the button is pressed').toEqual([]);

    await frame.getByRole('button', { name: 'Black out' }).click();
    const words = await findFaces(frame);
    expect(words).toContain('Found 4 faces.');
    expect(words).toContain('Check the whole picture');
    expect(words).not.toMatch(/\ball\b|every/i);
    const found = await ovals(frame, 1600, 1000);
    expect(found, 'one oval per face').toHaveLength(4);
    for (const [cx, cy, size] of FACE_PICTURES['faces.png'].faces) {
      const near = found.filter((o) => Math.abs(o.cx - cx) < size * 0.25 && Math.abs(o.cy - cy) < size * 0.3);
      expect(near, `the face at ${cx},${cy}`).toHaveLength(1);
      expect(near[0].oval, `the face at ${cx},${cy} has an oval`).toBe(true);
      expect(near[0].w).toBeGreaterThan(size * 0.8);
      expect(near[0].w).toBeLessThan(size * 2);
    }
    await expect(frame.getByRole('button', { name: 'Oval', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(frame.locator('.facefind__note')).toHaveText('Looks for faces on this device.');
    if (isMobile) await pictureInView(page, frame, 'after finding');

    // Nothing left the device: the only requests were for the finder's three files, from this site.
    const origin = new URL(baseURL!).origin;
    expect(asked.every((url) => url.startsWith(`${origin}/_ondemand/`)), asked.join('\n')).toBe(true);
    expect(asked).toHaveLength(3);

    // The saved picture: the middle of each face, its eyes and its mouth are black; the background far from any face is untouched.
    await tool(frame, 'save');
    await frame.getByRole('button', { name: 'PNG', exact: true }).click();
    await expect(frame.locator('.studio__saveinfo')).toContainText('.png');
    await expect(frame.getByRole('button', { name: 'Download' })).toBeEnabled();
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const before = readPixels(fixture('faces.png'));
    const after = readPixels(file.path);
    expect([after.width, after.height]).toEqual([1600, 1000]);
    const at = (img: typeof after, x: number, y: number) => [...img.data.subarray((Math.round(y) * img.width + Math.round(x)) * img.n, (Math.round(y) * img.width + Math.round(x)) * img.n + 3)].join();
    for (const [cx, cy, s] of FACE_PICTURES['faces.png'].faces) {
      for (const [dx, dy] of [[0, 0], [-0.155, -0.07], [0.155, -0.07], [0, 0.27]]) expect(at(after, cx + dx * s, cy + dy * s), `face at ${cx},${cy}, point ${dx},${dy}`).toBe('0,0,0');
    }
    for (const [x, y] of [[800, 60], [1500, 950], [20, 20]]) expect(at(after, x, y), `background at ${x},${y}`).toBe(at(before, x, y));
    expect(problems.list).toEqual([]);
  });

  test('faces are found in the picture as changed: after a mirror, the ovals are on the mirrored faces', async ({ page }) => {
    // A mirror keeps the faces upright. (A face lying on its side is not looked for: the finder looks for upright faces.)
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['faces.png']);
    await tool(frame, 'rotate');
    await frame.getByRole('button', { name: 'Mirror' }).click();
    await tool(frame, 'hide');
    expect(await findFaces(frame)).toContain('Found 4 faces.');
    // Mirrored, a face at (x, y) of the 1600 by 1000 picture is at (1600 - x, y).
    const found = await ovals(frame, 1600, 1000);
    for (const [cx, cy, size] of FACE_PICTURES['faces.png'].faces) {
      const near = found.filter((o) => Math.abs(o.cx - (1600 - cx)) < size * 0.25 && Math.abs(o.cy - cy) < size * 0.3);
      expect(near, `the mirrored face from ${cx},${cy}`).toHaveLength(1);
    }
  });

  test('a picture with no face says so plainly, and a tap then puts an oval where it was', async ({ page, isMobile }) => {
    const frame = await openTool(page, 'image-studio');
    await chooseFiles(frame, ['secret-shot.png']);
    await tool(frame, 'hide');
    const words = await findFaces(frame);
    expect(words).toMatch(/^No faces were found\. That does not mean there are none\. (Tap|Click) each face in the picture to cover it with an oval\.$/);
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    await expect(frame.getByRole('button', { name: 'Oval', exact: true })).toHaveAttribute('aria-pressed', 'true');
    if (isMobile) await pictureInView(page, frame, 'after the answer');
    // A tap without a drag, made with events inside the page (the test tool cannot drag inside the sealed frame in Firefox).
    await frame.locator('.boxlayer').evaluate((layer) => {
      const rect = layer.getBoundingClientRect();
      const fire = (type: string) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
      fire('pointerdown');
      fire('pointerup');
    });
    await expect(frame.locator('.boxlayer__box.is-oval')).toHaveCount(1);
  });
});

test.describe('Image Studio: Find faces and the offline copy', () => {
  test.describe.configure({ timeout: 180_000 });

  test('visitors who never press the button never download the finder; after one use it works with the server switched off', async ({ page }) => {
    const site = await startSite();
    try {
      const frame = await openTool(page, 'image-studio', site.origin);
      // The note is in the page's footer, which the editor covers on a phone once a picture is open.
      await offlineReady(page);
      await chooseFiles(frame, ['faces.png']);
      expect(site.asked.filter(isOnDemand), 'the offline copy did not fetch the finder in advance').toEqual([]);
      expect((await offlineCopy(page)).filter((line) => line.includes('/_ondemand/')), 'nor keep it').toEqual([]);

      await tool(frame, 'hide');
      expect(await findFaces(frame)).toContain('Found 4 faces.');
      expect(site.asked.filter(isOnDemand)).toHaveLength(3);
      await expect.poll(async () => (await offlineCopy(page)).filter((line) => line.includes('/_ondemand/')).length, { timeout: 30_000 }).toBe(3);

      // No server at all: the page opens again and the faces are found again.
      await site.stop();
      const again = await openTool(page, 'image-studio', site.origin);
      await chooseFiles(again, ['faces.png']);
      await tool(again, 'hide');
      expect(await findFaces(again)).toContain('Found 4 faces.');
      expect(site.asked.filter(isOnDemand), 'nothing was downloaded a second time').toHaveLength(3);
    } finally {
      await site.remove();
    }
  });
});
