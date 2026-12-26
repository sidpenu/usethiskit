// SPDX-License-Identifier: AGPL-3.0-or-later
// "Getting this tool ready": while a tool's engine downloads for the first time, its file box shows a ring
// that fills with the real percent, then a green tick and "Tool ready", then the box as it was (ui.ts).
// The download is slowed by a server in front of the site (scripts/slow-engine.mjs), so the ring is seen
// filling for real in every browser.
import { expect, test, type FrameLocator, type Page } from '@playwright/test';
// @ts-ignore: a plain JavaScript module, shared with the screenshot script
import { startSlowServer } from '../../scripts/slow-engine.mjs';
import { chooseFiles } from './helpers';

interface Slow {
  origin: string;
  slowed: string[];
  release(): void;
  stop(): Promise<void>;
}

const PDF_TOOLS = ['pdf-studio', 'edit-pdf', 'sign-pdf', 'merge-pdf', 'split-pdf', 'organize-pdf', 'delete-pdf-pages', 'add-pages-to-pdf', 'rotate-pdf', 'jpg-to-pdf', 'scan-to-pdf', 'pdf-to-jpg', 'pdf-to-text', 'compress-pdf', 'redact-pdf', 'remove-pdf-metadata', 'protect-pdf', 'unlock-pdf', 'watermark-pdf'];
const NO_ENGINE = ['json-formatter', 'csv-to-json', 'resize-image', 'compress-image', 'blur-image', 'passport-photo', 'remove-photo-location', 'image-studio'];

async function open(page: Page, origin: string, id: string): Promise<FrameLocator> {
  await page.goto(`${origin}/${id}/`);
  await expect(page.locator('.toolframe.is-ready')).toBeVisible();
  return page.frameLocator('iframe.toolframe__frame');
}

test.describe('getting a tool ready for the first time', () => {
  // Every test here opens pages through a slow server of its own, and waits on purpose.
  test.describe.configure({ timeout: 90_000 });

  // The offline worker fetches the engine for its copy in the background on every page. Here it would
  // only add a second download to count, so it is off, except in the test of a second visit.
  test.describe('without the offline worker', () => {
  test.use({ serviceWorkers: 'block' });

  test('the ring fills with the real percent, then says "Tool ready", then gets out of the way', async ({ page, baseURL }) => {
    // Slow enough that even Firefox, which reads the frame slowly, sees several steps.
    const slow: Slow = await startSlowServer(baseURL!, { pieces: 40, every: 150 });
    try {
      const frame = await open(page, slow.origin, 'merge-pdf');
      const ring = frame.locator('.drop .readyring');
      await expect(ring).toBeVisible();
      await expect(frame.locator('.drop .ready__lead')).toContainText(/Getting this tool ready… \d+\.\d of 10\.\d MB/);
      // Said only where it is true: this browser keeps the offline copy.
      await expect(frame.locator('.drop .ready__detail')).toHaveText('This happens once. After that it works without the internet, until you clear this site’s data in your browser.');
      // Screen readers hear it once, not at every percent.
      await expect(frame.locator('.drop [role=status]')).toHaveText(/^Getting this tool ready, 10\.\d MB\. This happens once\.$/);

      // The ring rises with the download: first under half, then over half, then the tick.
      const pct = frame.locator('.drop .readyring__pct');
      await expect(pct).toHaveText(/^[1-4]?\d%$/);
      await expect(pct).toHaveText(/^[5-9]\d%$/, { timeout: 60_000 });
      await expect(frame.locator('.drop .readyring[data-state="ready"]')).toBeVisible({ timeout: 60_000 });

      await expect(frame.locator('.drop .ready__lead')).toHaveText('Tool ready');
      await expect(frame.locator('.drop [role=status]')).toHaveText('Tool ready');
      // Then the box is as it was: the tool's picture and its own hint.
      await expect(ring).toHaveCount(0, { timeout: 5_000 });
      await expect(frame.locator('.drop > .tile-xl')).toBeVisible();
      await expect(frame.locator('.drop__hint')).not.toContainText('ready');
      expect(slow.slowed.filter((path) => path.startsWith('/_engine/')).length, 'the engine was fetched once').toBe(1);
    } finally {
      await slow.stop();
    }
  });

  });

  test('a second visit, with the engine kept on this device, shows no ring at all', async ({ page, baseURL }) => {
    const slow: Slow = await startSlowServer(baseURL!, { pieces: 20, every: 40 });
    try {
      const frame = await open(page, slow.origin, 'compress-pdf');
      await expect(frame.locator('.drop .readyring[data-state="ready"]')).toBeVisible({ timeout: 30_000 });
      // The offline copy takes the engine this page fetched, without fetching it again.
      await expect(page.locator('html[data-offline="ready"]')).toBeAttached({ timeout: 60_000 });
      const before = slow.slowed.length;

      const again = await open(page, slow.origin, 'merge-pdf');
      await expect(again.locator('.drop > .tile-xl')).toBeVisible();
      for (let i = 0; i < 20; i++) {
        expect(await again.locator('.readyring').count(), 'no ring on a second visit').toBe(0);
        await page.waitForTimeout(100);
      }
      expect(slow.slowed.length, 'the engine was not downloaded again').toBe(before);
    } finally {
      await slow.stop();
    }
  });

  test.describe('without the offline worker, more', () => {
  test.use({ serviceWorkers: 'block' });

  for (const id of NO_ENGINE) {
    test(`${id} has no engine and never shows the ring`, async ({ page, baseURL }) => {
      const slow: Slow = await startSlowServer(baseURL!);
      try {
        const frame = await open(page, slow.origin, id);
        await expect(frame.locator('.work')).toBeVisible();
        for (let i = 0; i < 15; i++) {
          expect(await frame.locator('.readyring').count()).toBe(0);
          await page.waitForTimeout(100);
        }
        expect(slow.slowed, 'nothing was downloaded for an engine').toEqual([]);
      } finally {
        await slow.stop();
      }
    });
  }

  test('on a phone, the ring keeps the button and the tags under it on the first screen, for every PDF tool', async ({ page, baseURL, isMobile }) => {
    test.skip(!isMobile, 'The first screen is short on a phone. On a computer there is room.');
    // Held at half way, so the ring and its words stay on screen while they are measured.
    const slow: Slow = await startSlowServer(baseURL!, { pieces: 20, every: 20, pauseAt: 0.5 });
    try {
      for (const id of PDF_TOOLS) {
        const frame = await open(page, slow.origin, id);
        await expect(frame.locator('.drop .readyring'), id).toBeVisible({ timeout: 20_000 });
        await page.evaluate(() => document.fonts.ready);
        const tabs = await page.locator('.tabbar').boundingBox();
        const bottom = tabs && tabs.height > 0 ? tabs.y : page.viewportSize()!.height;
        for (const [name, selector] of [['the button', '.drop .btn-primary'], ['the tags', '.drop .promisechips']] as const) {
          const box = (await frame.locator(selector).first().boundingBox())!;
          expect(box.y + box.height, `${id}: ${name} ends above the tab bar (${Math.round(box.y + box.height)} px, the tab bar starts at ${Math.round(bottom)})`).toBeLessThanOrEqual(bottom + 1);
        }
      }
    } finally {
      await slow.stop();
    }
  });

  test('Find faces shows the same ring while the face finder downloads, then "Face finder ready"', async ({ page, baseURL }) => {
    const slow: Slow = await startSlowServer(baseURL!, { pieces: 40, every: 60 });
    try {
      const frame = await open(page, slow.origin, 'blur-image');
      await chooseFiles(frame, ['faces.png']);
      await frame.getByRole('button', { name: 'Find faces' }).click();
      await expect(frame.locator('.facefind__ready .readyring')).toBeVisible({ timeout: 20_000 });
      await expect(frame.locator('.facefind__ready .ready__lead')).toContainText(/Getting the face finder ready… \d+\.\d of 15\.\d MB/);
      await expect(frame.locator('.facefind__ready .readyring[data-state="ready"]')).toBeVisible({ timeout: 60_000 });
      await expect(frame.locator('.facefind__ready .ready__lead')).toHaveText('Face finder ready');
      await expect(frame.locator('.facefind__answer .notice, .facefind__answer .facefind__brief')).toBeVisible({ timeout: 30_000 });
      await expect(frame.locator('.facefind__ready')).toBeHidden({ timeout: 5_000 });
    } finally {
      await slow.stop();
    }
  });
  });
});
