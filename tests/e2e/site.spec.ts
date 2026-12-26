// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages around the tools: what a visitor and a search engine get.
import { expect, test } from '@playwright/test';
import { PAGES, TOOLS, fixture, inPhoneEditor, watchProblems } from './helpers';

test.describe('Site', () => {
  test('the homepage links to every finished tool and loads nothing from another site', async ({ page, baseURL }) => {
    const problems = watchProblems(page);
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    for (const id of TOOLS) await expect(page.locator(`a[href="/${id}/"]`).first()).toBeAttached();
    const elsewhere = requests.filter((url) => !url.startsWith(baseURL!) && !url.startsWith('data:') && !url.startsWith('blob:'));
    expect(elsewhere, 'no fonts, scripts or trackers from other hosts').toEqual([]);
    expect(problems.list).toEqual([]);
  });

  test('every page has one h1, a title, a description and its own address, and none sideways-scrolls', async ({ page }) => {
    const titles = new Set<string>();
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator('h1'), path).toHaveCount(1);
      const title = await page.title();
      expect(title.length, `${path} title`).toBeGreaterThan(10);
      expect(titles.has(title), `${path} has a title of its own`).toBe(false);
      titles.add(title);
      const description = await page.locator('meta[name="description"]').getAttribute('content');
      expect(description!.length, `${path} description`).toBeGreaterThan(50);
      expect(await page.locator('link[rel="canonical"]').getAttribute('href'), path).toBe(`https://usethiskit.com${path}`);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} is not wider than the screen`).toBeLessThanOrEqual(1);
    }
  });

  test('every page carries a strict security policy, and each tool sits in a sealed frame', async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
      expect(policy, path).toContain("default-src 'none'");
      expect(policy, path).toContain("frame-src 'none'");
      expect(policy, path).toContain("object-src 'none'");
      expect(policy, path).not.toContain('unsafe-inline');
      // 'wasm-unsafe-eval' only lets the PDF engine start. Plain 'unsafe-eval', which would let text run as code, is never allowed.
      expect(policy, path).not.toMatch(/(^|[s;])'unsafe-eval'/);
      expect(policy, path).not.toMatch(/https?:/);
    }
    for (const id of TOOLS) {
      await page.goto(`/${id}/`);
      const frame = page.locator('iframe.toolframe__frame');
      await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
      const inner = await page.frameLocator('iframe.toolframe__frame').locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
      expect(inner, id).toContain("default-src 'none'");
      expect(inner, id).toContain("connect-src 'none'");
      expect(inner, id).toContain("form-action 'none'");
    }
  });

  test('tool pages tell search engines what they are', async ({ page }) => {
    for (const id of TOOLS) {
      await page.goto(`/${id}/`);
      expect(await page.locator('meta[name="robots"][content*="noindex"]').count(), `${id} may be indexed`).toBe(0);
      const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
      const data = blocks.flatMap((text) => JSON.parse(text));
      const app = data.find((d: { '@type': string }) => d['@type'] === 'WebApplication');
      expect(app, id).toBeTruthy();
      expect(app.url, id).toBe(`https://usethiskit.com/${id}/`);
      expect(app.offers.price, id).toBe('0');
      expect(data.some((d: { '@type': string }) => d['@type'] === 'BreadcrumbList'), id).toBe(true);
      // The how-to, the questions and what was tested are in the page itself, not loaded later.
      // All of it is shown: no step is folded away behind a tap.
      const steps = page.locator('.steplist > li');
      expect(await steps.count(), id).toBeGreaterThanOrEqual(3);
      for (const step of await steps.all()) {
        await expect(step.locator('h3')).toBeVisible();
        await expect(step.locator('p')).toBeVisible();
      }
      await expect(page.locator('.safenote a')).toHaveAttribute('href', '/privacy/#check');
      expect(await page.locator('.faq details').count(), id).toBeGreaterThanOrEqual(3);
      await expect(page.locator('.tested')).toContainText('What we tested');
    }
  });

  test('a file chosen on the homepage is handed to the tool that was picked', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-drop-input]').setInputFiles([fixture('alpha.pdf')]);
    await expect(page.locator('[data-drop-choices]')).toBeVisible();
    await expect(page.locator('[data-drop-name]')).toHaveText('alpha.pdf');
    // Every PDF tool is offered. The JSON tool is not.
    await expect(page.locator('[data-drop-list] .choice')).toHaveCount(17);
    await page.locator('[data-drop-list] .choice', { hasText: 'Split PDF' }).click();
    await expect(page).toHaveURL(/\/split-pdf\/$/);
    const frame = page.frameLocator('iframe.toolframe__frame');
    // A computer names the file above its pages. A phone shows the pages in its editor.
    await expect(frame.locator('.pagecard')).toHaveCount(3);
    if (await inPhoneEditor(frame)) await expect(frame.locator('.pp__name')).toHaveText('Split');
    else await expect(frame.locator('.pdfbar__name')).toHaveText('alpha.pdf');
  });

  test('a JPG photo chosen on the homepage is offered every tool that takes it', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-drop-input]').setInputFiles([fixture('photo-phone.jpg')]);
    await expect(page.locator('[data-drop-list] .choice')).toHaveCount(10);
    await page.locator('[data-drop-list] .choice', { hasText: 'Remove Photo Location' }).click();
    await expect(page).toHaveURL(/\/remove-photo-location\/$/);
    await expect(page.frameLocator('iframe.toolframe__frame').locator('.photorow.is-done')).toHaveCount(1);
  });

  test('a file that only one tool takes goes straight to that tool', async ({ page }) => {
    await page.goto('/');
    await page.locator('[data-drop-input]').setInputFiles([fixture('people.csv')]);
    await expect(page).toHaveURL(/\/csv-to-json\/$/);
    await expect(page.frameLocator('iframe.toolframe__frame').getByLabel('Result')).toHaveValue(/"order id": "12345678901234567890"/);
  });

  test('only working tools are shown: nothing is listed as planned, and a planned tool would never be a link', async ({ page }) => {
    for (const path of ['/', '/tools/', '/image-tools/']) {
      await page.goto(path);
      await expect(page.getByText('Planned', { exact: true })).toHaveCount(0);
      expect(await page.locator('a.is-planned').count()).toBe(0);
    }
  });

  test('the sitemap lists the real pages only, and an unknown address gets a helpful 404', async ({ page, request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    for (const path of PAGES) expect(sitemap, path).toContain(`<loc>https://usethiskit.com${path}</loc>`);
    expect(sitemap).not.toContain('/_tool/');
    expect(sitemap).not.toContain('/_engine/');
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Sitemap: https://usethiskit.com/sitemap.xml');
    expect(robots).toContain('Disallow: /_tool/');

    const response = await page.goto('/no-such-tool/');
    expect(response!.status()).toBe(404);
    await expect(page.locator('a[href="/"]').first()).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('tool frames and engine files are served as files that must not be indexed', async ({ request, page }) => {
    await page.goto('/merge-pdf/');
    const spec = JSON.parse((await page.locator('[data-tool-spec]').getAttribute('data-tool-spec'))!);
    const frame = await request.get(spec.frame);
    expect(frame.headers()['x-robots-tag']).toContain('noindex');
    expect(frame.headers()['cache-control']).toContain('immutable');
    const engine = await request.get(spec.assets[0].url);
    expect(engine.status()).toBe(200);
    expect(engine.headers()['x-robots-tag']).toContain('noindex');
  });
});

test('after a file is chosen on the homepage, the choices replace the file box and none is cut off', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-drop-input]').setInputFiles([fixture('alpha.pdf')]);
  await expect(page.locator('[data-drop-choices]')).toBeVisible();
  await expect(page.locator('[data-drop-zone]')).toBeHidden();
  // Every choice is tall enough for its own words.
  const cut = await page.locator('[data-drop-list] .choice').evaluateAll((buttons) => buttons.filter((b) => b.scrollHeight > b.clientHeight + 1).length);
  expect(cut).toBe(0);
  await page.locator('[data-drop-reset]').click();
  await expect(page.locator('[data-drop-zone]')).toBeVisible();
  await expect(page.locator('[data-drop-choices]')).toBeHidden();
});
