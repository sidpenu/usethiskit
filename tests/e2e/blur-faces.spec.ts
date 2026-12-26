// SPDX-License-Identifier: AGPL-3.0-or-later
// "Find faces" in Blur Image (docs/ARCHITECTURE.md#finding-faces). The face finder is downloaded from this site the first
// time the button is pressed, runs in a worker inside the sealed frame, and each face it finds becomes
// an oval the person can change. The test pictures are made-up drawings (tests/faces-fixture.mjs): no
// photo of anyone is used. They show the tool works; they say nothing about real photos of real people.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FACE_PICTURES } from '../faces-fixture.mjs';
import { chooseFiles, fixture, offlineCopy, offlineReady, openTool, readPixels, saved, startSite, watchProblems } from './helpers';

/** The main button: "Hide this part" on a computer; on a phone, Save in the phone editor's top bar (docs/DESIGN.md). */
const mainButton = (frame: FrameLocator, name: string) => frame.locator('.pe__save:visible').or(frame.getByRole('button', { name }));
/** Covers the parts: the main button, which on a phone makes the file and shows the Save bar with Download. */
const hideParts = (frame: FrameLocator, name: string) => mainButton(frame, name).click();

const isOnDemand = (path: string) => path.startsWith('/_ondemand/');
/** Finding takes a moment, longer the first time: the finder is downloaded and started. */
const FINDING = { timeout: 90_000 };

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

/** Every drawn face has exactly one oval over it, centred close to the face, and about the face's size. */
function expectOneOvalPerFace(found: Awaited<ReturnType<typeof ovals>>, name: keyof typeof FACE_PICTURES) {
  const picture = FACE_PICTURES[name];
  expect(found, 'one oval per face').toHaveLength(picture.faces.length);
  for (const [cx, cy, size] of picture.faces) {
    const near = found.filter((o) => Math.abs(o.cx - cx) < size * 0.25 && Math.abs(o.cy - cy) < size * 0.3);
    expect(near, `the face at ${cx},${cy}`).toHaveLength(1);
    expect(near[0].oval, `the face at ${cx},${cy} has an oval, not a rectangle`).toBe(true);
    // The drawn face is 0.8 × size wide and 1.04 × size tall. The oval must be larger, but not much more than twice.
    expect(near[0].w, `width of the oval at ${cx},${cy}`).toBeGreaterThan(size * 0.8);
    expect(near[0].w).toBeLessThan(size * 2);
    expect(near[0].h, `height of the oval at ${cx},${cy}`).toBeGreaterThan(size * 1.04);
    expect(near[0].h).toBeLessThan(size * 2.4);
  }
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
  // On a phone the answer is a few words in the phone editor's slim line, which open to the whole of it when tapped.
  const answer = frame.locator('.facefind__answer .notice, .facefind__answer .facefind__brief');
  await expect(answer).toBeVisible(FINDING);
  if ((await answer.getAttribute('aria-expanded')) === 'false') {
    await answer.click();
    await expect(answer).toHaveAttribute('aria-expanded', 'true');
  }
  return (await answer.textContent()) ?? '';
}

test.describe('Blur Image: Find faces', () => {
  test.describe.configure({ timeout: 150_000 });

  test('finds the four drawn faces, puts an oval on each, and the saved picture has them covered', async ({ page, baseURL }) => {
    const problems = watchProblems(page);
    const frame = await openTool(page, 'blur-image');
    const asked = requests(page);
    await chooseFiles(frame, ['faces.png']);
    // Before anything is downloaded, the person is told it will be, and how much.
    await expect(frame.locator('.facefind__note')).toHaveText('Looks for faces on this device. The first time, the face finder is downloaded from this site, about 15 MB.');
    expect(asked.filter((url) => url.includes('/_ondemand/')), 'nothing of the finder is fetched before the button is pressed').toEqual([]);

    const words = await findFaces(frame);
    expect(words).toContain('Found 4 faces.');
    expect(words).toContain('Check the whole picture');
    expect(words).not.toMatch(/\ball\b|every/i);
    expectOneOvalPerFace(await ovals(frame, 1600, 1000), 'faces.png');
    await expect(frame.locator('.hidestatus')).toHaveText('4 parts covered.');
    await expect(frame.locator('.facefind__note')).toHaveText('Looks for faces on this device.');

    // Nothing left the device: the only requests were for the finder's three files, from this site.
    const origin = new URL(baseURL!).origin;
    expect(asked.every((url) => url.startsWith(`${origin}/_ondemand/`)), asked.join('\n')).toBe(true);
    expect(new Set(asked.map((url) => new URL(url).pathname.split('.')[0])).size, 'three files: worker, runtime, model').toBe(3);
    expect(asked).toHaveLength(3);

    await frame.getByRole('button', { name: 'Black out' }).click();
    // The saved picture: the middle of each face, its eyes and its mouth are black; the background far from any face is untouched.
    await hideParts(frame, 'Hide these 4 parts');
    const file = await saved(page, () => frame.getByRole('button', { name: 'Download' }).click());
    const before = readPixels(fixture('faces.png'));
    const after = readPixels(file.path);
    const at = (img: typeof after, x: number, y: number) => [...img.data.subarray((Math.round(y) * img.width + Math.round(x)) * img.n, (Math.round(y) * img.width + Math.round(x)) * img.n + 3)].join();
    for (const [cx, cy, s] of FACE_PICTURES['faces.png'].faces) {
      for (const [dx, dy] of [[0, 0], [-0.155, -0.07], [0.155, -0.07], [0, 0.27], [-0.3, 0.3], [0.3, -0.35]]) expect(at(after, cx + dx * s, cy + dy * s), `face at ${cx},${cy}, point ${dx},${dy}`).toBe('0,0,0');
    }
    for (const [x, y] of [[800, 60], [1500, 950], [20, 20]]) expect(at(after, x, y), `background at ${x},${y}`).toBe(at(before, x, y));
    expect(problems.list).toEqual([]);
  });

  test('a large photo, 4000 by 3000 dots: six small faces are found, two of them on the borders between the parts searched', async ({ page }) => {
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['faces-large.jpg']);
    const words = await findFaces(frame);
    expect(words).toContain('Found 6 faces.');
    expectOneOvalPerFace(await ovals(frame, 4000, 3000), 'faces-large.jpg');
  });

  test('a picture with no face says so plainly, and a tap then puts an oval where it was', async ({ page }) => {
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['secret-shot.png']);
    const words = await findFaces(frame);
    expect(words).toMatch(/^No faces were found\. That does not mean there are none\. (Tap|Click) each face in the picture to cover it with an oval\.$/);
    await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
    await expect(frame.getByRole('button', { name: 'Oval', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // A tap without a drag, made with events inside the page (the test tool cannot drag inside the sealed frame in Firefox).
    await frame.locator('.boxlayer').evaluate((layer) => {
      const rect = layer.getBoundingClientRect();
      const fire = (type: string) => layer.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }));
      fire('pointerdown');
      fire('pointerup');
    });
    await expect(frame.locator('.boxlayer__box.is-oval')).toHaveCount(1);
  });

  test('pressing it again covers no face twice', async ({ page }) => {
    const frame = await openTool(page, 'blur-image');
    await chooseFiles(frame, ['faces.png']);
    expect(await findFaces(frame)).toContain('Found 4 faces.');
    await frame.locator('.facefind__answer > *').evaluate((n) => n.remove());
    const again = await findFaces(frame);
    expect(again).toContain('Found 4 faces. They were already covered.');
    await expect(frame.locator('.boxlayer__box')).toHaveCount(4);
  });
});

test.describe('Blur Image: Find faces and the offline copy', () => {
  test.describe.configure({ timeout: 180_000 });

  test('visitors who never press the button never download the finder; after one use it works with the server switched off', async ({ page }) => {
    const site = await startSite();
    try {
      const frame = await openTool(page, 'blur-image', site.origin);
      // The offline copy is waited for first: on a phone the editor covers the page's note once a picture is open.
      await offlineReady(page);
      await chooseFiles(frame, ['faces.png']);
      expect(site.asked.filter(isOnDemand), 'the offline copy did not fetch the finder in advance').toEqual([]);
      expect((await offlineCopy(page)).filter((line) => line.includes('/_ondemand/')), 'nor keep it').toEqual([]);

      // The first use downloads the three files once, and the offline copy keeps them, checked.
      expect(await findFaces(frame)).toContain('Found 4 faces.');
      expect(site.asked.filter(isOnDemand)).toHaveLength(3);
      await expect.poll(async () => (await offlineCopy(page)).filter((line) => line.includes('/_ondemand/')).length, { timeout: 30_000 }).toBe(3);

      // No server at all: the page opens again and the faces are found again.
      await site.stop();
      const again = await openTool(page, 'blur-image', site.origin);
      await chooseFiles(again, ['faces.png']);
      expect(await findFaces(again)).toContain('Found 4 faces.');
      expect(site.asked.filter(isOnDemand), 'nothing was downloaded a second time').toHaveLength(3);
    } finally {
      await site.remove();
    }
  });

  test('a new version of the site keeps the finder that was already downloaded, without downloading it again', async ({ page }) => {
    // The finder's files are served here without long-term caching, so the server sees them if they are fetched again.
    const site = await startSite((dist) => {
      const file = join(dist, '_headers');
      writeFileSync(file, readFileSync(file, 'utf8').replace(/\/_ondemand\/\*\n(  .*\n)+/, ''));
    });
    try {
      const frame = await openTool(page, 'blur-image', site.origin);
      // The offline copy is waited for first: on a phone the editor covers the page's note once a picture is open.
      await offlineReady(page);
      await chooseFiles(frame, ['faces.png']);
      expect(await findFaces(frame)).toContain('Found 4 faces.');
      await expect.poll(async () => (await offlineCopy(page)).filter((line) => line.includes('/_ondemand/')).length, { timeout: 30_000 }).toBe(3);
      const first = await page.evaluate(() => document.documentElement.dataset.offlineVersion);

      // A new build is published: one page has changed. The finder has not.
      const privacy = join(site.dist, 'privacy/index.html');
      writeFileSync(privacy, readFileSync(privacy, 'utf8').replace('<body', '<body data-build="two"'));
      site.rebuild();
      await page.evaluate(async () => {
        await (await navigator.serviceWorker.getRegistration())!.update();
      });
      await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting)), { timeout: 60_000 }).toBe(true);
      await page.goto(`${site.origin}/privacy/`);
      await expect(page.locator('body[data-build="two"]')).toBeAttached({ timeout: 30_000 });
      await offlineReady(page);
      const second = await page.evaluate(() => document.documentElement.dataset.offlineVersion);
      expect(second).not.toBe(first);

      // The new copy holds the finder, carried over from the old one, and it was not downloaded again.
      const kept = await offlineCopy(page);
      expect(kept.filter((line) => line.includes('/_ondemand/')).map((line) => line.split(' ')[0])).toEqual([`usethiskit-site-${second}`, `usethiskit-site-${second}`, `usethiskit-site-${second}`]);
      expect(site.asked.filter(isOnDemand)).toHaveLength(3);
      await site.stop();
      const again = await openTool(page, 'blur-image', site.origin);
      await chooseFiles(again, ['faces.png']);
      expect(await findFaces(again)).toContain('Found 4 faces.');
    } finally {
      await site.remove();
    }
  });

  test('a finder file that is not the one the site was built with is refused, and nothing is kept', async ({ page }) => {
    // The model file is changed after the build, the way a damaged download or a meddling host would change it.
    const site = await startSite((dist) => {
      const name = readdirSync(join(dist, '_ondemand')).find((f) => f.startsWith('faces-model.'))!;
      const bytes = readFileSync(join(dist, '_ondemand', name));
      bytes[bytes.length - 10] ^= 0xff;
      writeFileSync(join(dist, '_ondemand', name), bytes);
    });
    try {
      const frame = await openTool(page, 'blur-image', site.origin);
      // The offline copy is waited for first: on a phone the editor covers the page's note once a picture is open.
      await offlineReady(page);
      await chooseFiles(frame, ['faces.png']);
      const words = await findFaces(frame);
      expect(words).toBe('This part of the tool did not arrive as it was built. Reload the page and try again.');
      await expect(frame.locator('.boxlayer__box')).toHaveCount(0);
      await expect(frame.getByRole('button', { name: 'Find faces' })).toBeEnabled();
      await page.waitForTimeout(1500);
      expect((await offlineCopy(page)).filter((line) => line.includes('faces-model')), 'the wrong file was not kept').toEqual([]);
    } finally {
      await site.remove();
    }
  });
});
