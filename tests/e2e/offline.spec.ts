// SPDX-License-Identifier: AGPL-3.0-or-later
// The offline copy (docs/SECURITY-MODEL.md#the-offline-copy). After one visit the site must open, and its
// tools must work, with no server to talk to at all. Each test here runs a
// server of its own, so it can switch it off, change what it serves, or serve
// a damaged file, without disturbing the other tests.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chooseFiles, edit, fixture, inspectPdf, makeAndSave, offlineCopy, offlineReady, openTool, PAGES, startSite } from './helpers';

/**
 * The PDF engine: the one large file, which must be downloaded once only. The same folder also holds
 * small data files (the Password Generator's word list); those are kept with the other small files.
 */
const isEngine = (path: string) => path.startsWith('/_engine/') && path.endsWith('.wasm');

/** The files the offline worker lists, each with its group: '' shared, 'en', or another language (docs/ARCHITECTURE.md#languages). */
const listedIn = (dist: string) =>
  [...readFileSync(join(dist, 'sw.js'), 'utf8').matchAll(/\["(\/[^"]*)",\s*"[0-9a-f]{64}",\s*[\d.e+]+,\s*"([a-z]*)"\]/g)].map((m) => ({ path: m[1], group: m[2] }));
/** The files the worker keeps only once a tool asks for them. The build writes some sizes short: 27000 becomes 27e3. */
const laterIn = (dist: string) => [...readFileSync(join(dist, 'sw.js'), 'utf8').matchAll(/\["(\/_ondemand\/[^"]*)",\s*"[0-9a-f]{64}",\s*[\d.e+]+\]/g)].map((m) => m[1]);
const keptPaths = async (page: Page) => (await offlineCopy(page)).map((line) => line.split(' ')[1]);
const version = (page: Page) => page.evaluate(() => document.documentElement.dataset.offlineVersion);
const copies = (page: Page) => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith('usethiskit-site-')));

test.describe('The offline copy', () => {
  test.describe.configure({ timeout: 150_000 });

  test('after one visit, every page opens and a tool does its whole job with the server switched off', async ({ page }) => {
    const site = await startSite();
    try {
      await page.goto(`${site.origin}/`);
      await offlineReady(page);
      // The copy is complete: every shared and English file on the worker's first list, and nothing else.
      // A visitor who never opened another language keeps none of its files (docs/ARCHITECTURE.md#languages). Files a tool
      // fetches only on demand (the face finder of Blur Image) are on a second list, kept only once used:
      // none is kept yet, and none was fetched in advance.
      const all = listedIn(site.dist);
      const listed = all.filter((f) => f.group === '' || f.group === 'en').map((f) => f.path);
      expect(listed.length, 'the worker lists the files of the site').toBeGreaterThan(30);
      expect(all.some((f) => f.group === 'es'), 'the worker also lists Spanish files').toBe(true);
      const onDemand = laterIn(site.dist);
      expect(onDemand.length, 'the worker lists the on-demand files too').toBeGreaterThan(0);
      const kept = await keptPaths(page);
      expect(kept).toEqual([...listed].sort());
      expect(kept.filter((path) => /^\/(_tool\/)?(es|fr|hi|ru|ja)\//.test(path)), 'no file of another language is kept').toEqual([]);
      expect(site.asked.filter((path) => onDemand.includes(path)), 'no on-demand file was fetched in advance').toEqual([]);

      await site.stop();

      // Every page, with its security policy still in place.
      for (const path of PAGES) {
        const response = await page.goto(site.origin + path);
        expect(response!.status(), path).toBe(200);
        await expect(page.locator('h1'), path).toHaveCount(1);
        expect(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'), path).toContain("default-src 'none'");
      }

      // A tool, start to finish: its frame, its engine, two files in, one file out.
      const frame = await openTool(page, 'merge-pdf', site.origin);
      await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
      await expect(frame.locator('.filerow')).toHaveCount(2);
      const file = await makeAndSave(page, frame, 'Merge 2 files');
      expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3', 'BRAVO page 1', 'BRAVO page 2']);

      // A file chosen on the homepage still reaches the tool that was picked.
      await page.goto(`${site.origin}/`);
      await page.locator('[data-drop-input]').setInputFiles([fixture('alpha.pdf')]);
      await page.locator('[data-drop-list] .choice', { hasText: 'Split PDF' }).click();
      await expect(page).toHaveURL(`${site.origin}/split-pdf/`);
      await expect(page.frameLocator('iframe.toolframe__frame').locator('.pagecard')).toHaveCount(3);

      // An address typed without its last slash is sent to the right place, as the host would do.
      await page.goto(`${site.origin}/merge-pdf`);
      await expect(page).toHaveURL(`${site.origin}/merge-pdf/`);
      await expect(page.locator('h1')).toHaveCount(1);

      // An address that does not exist gets the site's own "not found" page, not a browser error.
      const missing = await page.goto(`${site.origin}/no-such-tool/`);
      expect(missing!.status()).toBe(404);
      await expect(page.locator('a[href="/"]').first()).toBeVisible();

      // The note is still there, and nothing was asked of the server after it was switched off.
      await page.goto(`${site.origin}/tools/`);
      await offlineReady(page);
    } finally {
      await site.remove();
    }
  });

  test('a visitor who opens the Spanish site keeps the shared files and Spanish only, and it works with the server off', async ({ page }) => {
    const site = await startSite();
    try {
      await page.goto(`${site.origin}/es/`);
      await offlineReady(page);
      const all = listedIn(site.dist);
      const spanish = all.filter((f) => f.group === '' || f.group === 'es').map((f) => f.path);
      expect(await keptPaths(page)).toEqual([...spanish].sort());
      expect(spanish.filter((path) => path.startsWith('/es/')).length, 'Spanish pages are kept').toBeGreaterThan(5);

      await site.stop();
      for (const path of ['/es/', '/es/tools/', '/es/privacy/', '/es/blur-image/']) {
        const response = await page.goto(site.origin + path);
        expect(response!.status(), path).toBe(200);
        await expect(page.locator('html'), path).toHaveAttribute('lang', 'es');
      }
      await page.goto(`${site.origin}/es/merge-pdf/`);
      await expect(page.locator('.toolframe.is-ready')).toBeVisible();
      const frame = page.frameLocator('iframe.toolframe__frame');
      await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
      const file = await makeAndSave(page, frame, 'Unir 2 archivos', 'Descargar');
      expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3', 'BRAVO page 1', 'BRAVO page 2']);
    } finally {
      await site.remove();
    }
  });

  test('a visitor who opens English first and Spanish later keeps both, and the engine is fetched once', async ({ page }) => {
    const site = await startSite((dist) => edit(join(dist, '_headers'), (text) => text.replace(/\/_engine\/\*\n(  .*\n)+/, '')));
    try {
      await page.goto(`${site.origin}/`);
      await offlineReady(page);
      expect((await keptPaths(page)).some((path) => path.startsWith('/es/'))).toBe(false);
      await page.goto(`${site.origin}/es/`);
      await offlineReady(page);
      const both = listedIn(site.dist).filter((f) => ['', 'en', 'es'].includes(f.group)).map((f) => f.path);
      expect(await keptPaths(page)).toEqual([...both].sort());
      expect(await copies(page), 'still one copy').toHaveLength(1);
      expect(site.asked.filter(isEngine).length, 'the engine was not fetched again for Spanish').toBe(1);
    } finally {
      await site.remove();
    }
  });

  test('a new version of the site takes the place of the old copy when the next page opens', async ({ page }) => {
    // The engine is served here without long-term caching, so the server sees it if it is fetched again.
    const site = await startSite((dist) => edit(join(dist, '_headers'), (text) => text.replace(/\/_engine\/\*\n(  .*\n)+/, '')));
    try {
      await page.goto(`${site.origin}/`);
      await offlineReady(page);
      const first = await version(page);
      expect(await copies(page)).toEqual([`usethiskit-site-${first}`]);
      expect(site.asked.filter(isEngine).length, 'the engine was fetched once, for the copy').toBe(1);

      // A new build is published: one page has changed.
      edit(join(site.dist, 'privacy/index.html'), (text) => text.replace('<body', '<body data-build="two"'));
      site.rebuild();

      // The browser finds the new version. The page that is open goes on with the copy it started with.
      await page.evaluate(async () => {
        await (await navigator.serviceWorker.getRegistration())!.update();
      });
      await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.waiting)), { timeout: 60_000 }).toBe(true);
      expect(await page.evaluate(() => fetch('/privacy/').then((r) => r.text()))).not.toContain('data-build="two"');

      // The next page that opens switches to the new version, and is loaded from it.
      await page.goto(`${site.origin}/privacy/`);
      await expect(page.locator('body[data-build="two"]')).toBeAttached({ timeout: 30_000 });
      await offlineReady(page);
      const second = await version(page);
      expect(second).not.toBe(first);
      expect(await copies(page), 'the old copy is gone').toEqual([`usethiskit-site-${second}`]);
      expect(site.asked.filter(isEngine).length, 'the engine did not change, so it was not downloaded again').toBe(1);

      // The new copy is whole: it opens with the server off, engine included.
      await site.stop();
      const frame = await openTool(page, 'rotate-pdf', site.origin);
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.locator('.pagecard')).toHaveCount(3);
    } finally {
      await site.remove();
    }
  });

  test('a file that is not the one the site was built with stops the copy from being made, and the site still works', async ({ page }) => {
    // One page is changed after the build, the way a host that rewrites pages would change it.
    const site = await startSite((dist) => edit(join(dist, 'tools/index.html'), (text) => `${text}\n<!-- changed after the build -->\n`));
    try {
      await page.goto(`${site.origin}/`);
      // The worker asks for the changed page twice: once as usual, once past the browser's own cache. Then it gives up.
      await expect.poll(() => site.asked.filter((path) => path === '/tools/').length, { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
      await expect
        .poll(
          () =>
            page.evaluate(async () => {
              const registration = await navigator.serviceWorker.getRegistration();
              return !registration || (!registration.installing && !registration.waiting && !registration.active);
            }),
          { timeout: 30_000 },
        )
        .toBe(true);
      expect(await copies(page), 'no half-made copy is left behind').toEqual([]);
      await expect(page.locator('[data-offline-ready]')).toBeHidden();
      expect(site.asked.filter(isEngine), 'nothing large was fetched for a copy that could not be finished').toEqual([]);

      // The site itself is unharmed: it works from the server as it always did.
      const frame = await openTool(page, 'merge-pdf', site.origin);
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.locator('.filerow')).toHaveCount(1);
      await expect(page.locator('[data-offline-ready]')).toBeHidden();
    } finally {
      await site.remove();
    }
  });

  test('a first visit to a PDF tool downloads the engine once, not once for the page and once for the copy', async ({ page }) => {
    const site = await startSite();
    try {
      const frame = await openTool(page, 'merge-pdf', site.origin);
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.locator('.filerow')).toHaveCount(1);
      // On a phone the tool's editor fills the screen while a file is open: it is closed, so the page's note shows.
      if (await frame.locator('.pp').isVisible()) await frame.getByRole('button', { name: 'Close the editor' }).click();
      await offlineReady(page);
      expect(site.asked.filter(isEngine).length, 'the copy took the engine from the browser, which already had it').toBe(1);
    } finally {
      await site.remove();
    }
  });

  test('the engine is downloaded once even when the page has loaded before it starts fetching the engine', async ({ page }) => {
    // Before this was fixed, a tool page first looked whether this device already held its engine, and only
    // then began to fetch it. In Firefox that first look can take most of a second (0.86 s in one trace). When
    // the page finished loading meanwhile, the offline worker found no fetch to wait for, started, and fetched
    // the engine as well: two downloads at once. Here the look always ends after the page has loaded, and the
    // engine takes three seconds to arrive, so the two downloads would overlap every time. The engine is
    // served without long-term caching, so the server sees every fetch of it.
    const site = await startSite(
      (dist) => edit(join(dist, '_headers'), (text) => text.replace(/\/_engine\/\*\n(  .*\n)+/, '')),
      (path) => (isEngine(path) ? 3000 : 0),
    );
    try {
      await page.addInitScript(() => {
        if (window.top !== window || typeof CacheStorage === 'undefined') return;
        const loaded = new Promise<void>((done) => addEventListener('load', () => setTimeout(done, 100), { once: true }));
        const match = CacheStorage.prototype.match;
        CacheStorage.prototype.match = function (this: CacheStorage, ...args: Parameters<CacheStorage['match']>) {
          return loaded.then(() => match.apply(this, args));
        };
      });
      const frame = await openTool(page, 'merge-pdf', site.origin);
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.locator('.filerow')).toHaveCount(1);
      // On a phone the tool's editor fills the screen while a file is open: it is closed, so the page's note shows.
      if (await frame.locator('.pp').isVisible()) await frame.getByRole('button', { name: 'Close the editor' }).click();
      await offlineReady(page);
      expect(site.asked.filter(isEngine).length, 'the page fetched the engine, and the copy took it from the page').toBe(1);
    } finally {
      await site.remove();
    }
  });

  test('a page that stops receiving its engine half way harms nothing: the copy still gives the whole engine with the server off', async ({ page }) => {
    // Leaving a tool page while the copy is still passing it the engine cancels the transfer. Firefox then
    // reports "A ServiceWorker intercepted the request and encountered an unexpected error" although the
    // worker did nothing wrong: the same report follows however the worker answers (docs/SECURITY-MODEL.md#the-offline-copy).
    // What matters is that nothing is harmed, which is checked here.
    const site = await startSite();
    try {
      await page.goto(`${site.origin}/privacy/`);
      await offlineReady(page);
      const [, path, sha256] = readFileSync(join(site.dist, 'sw.js'), 'utf8').match(/\["(\/_engine\/[^"]*\.wasm)",\s*"([0-9a-f]{64})"/)!;
      await site.stop();
      const cancelled = await page.evaluate(async (address) => {
        const stop = new AbortController();
        const response = await fetch(address, { signal: stop.signal });
        const reader = response.body!.getReader();
        await reader.read();
        stop.abort();
        try {
          while (!(await reader.read()).done);
          return 'not cancelled';
        } catch {
          return 'cancelled';
        }
      }, path);
      // Chromium and Firefox stop the transfer. WebKit hands over the whole file regardless, so this is only noted.
      test.info().annotations.push({ type: 'transfer', description: cancelled });
      const again = await page.evaluate(async (address) => {
        const bytes = await (await fetch(address)).arrayBuffer();
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
      }, path);
      expect(again, 'the whole engine, exactly as built').toBe(sha256);
      const frame = await openTool(page, 'rotate-pdf', site.origin);
      await chooseFiles(frame, ['alpha.pdf']);
      await expect(frame.locator('.pagecard')).toHaveCount(3);
    } finally {
      await site.remove();
    }
  });

  test('the offline worker is always checked for a newer version, and may fetch from its own site only', async ({ request }) => {
    const response = await request.get('/sw.js');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('text/javascript');
    expect(response.headers()['cache-control']).toBe('no-cache');
    const policy = response.headers()['content-security-policy'];
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("connect-src 'self'");
    expect(policy).not.toMatch(/https?:|\*|unsafe/);

    const worker = await response.text();
    for (const path of PAGES) expect(worker, path).toContain(`"${path}"`);
    // What only a host or a search engine needs is not kept on a visitor's device.
    for (const path of ['/sw.js', '/_headers', '/robots.txt', '/sitemap.xml', '/og.png']) expect(worker, path).not.toContain(`"${path}"`);
    expect(worker, 'it names no other site').not.toMatch(/https?:\/\//);
    expect(worker, 'it loads no other script').not.toContain('importScripts');
  });
});
