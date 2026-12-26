// SPDX-License-Identifier: AGPL-3.0-or-later
// The site in more than one language (docs/ARCHITECTURE.md#languages). English keeps its plain addresses; Spanish, French, Hindi,
// Russian and Japanese are under /es/, /fr/, /hi/, /ru/ and /ja/. No person has checked any of them yet, so their
// pages stay out of search engines.
import { expect, test, type Page } from '@playwright/test';
import { chooseFiles, fixture, inspectPdf, makeAndSave, watchNetwork, watchProblems } from './helpers';

/** What each language says in the places these tests look. Taken from its dictionaries. */
const LANGS = [
  { code: 'es', note: 'Traducido por un ordenador', merge: 'Unir PDF', mergeTwo: 'Unir 2 archivos', threePages: '3 páginas', ready: 'Tu PDF está listo', download: 'Descargar' },
  { code: 'fr', note: 'Traduit par un ordinateur', merge: 'Fusionner des PDF', mergeTwo: 'Fusionner 2 fichiers', threePages: '3 pages', ready: 'Votre PDF est prêt', download: 'Télécharger' },
  { code: 'hi', note: 'कंप्यूटर से अनुवाद किया गया', merge: 'PDF जोड़ें', mergeTwo: '2 फ़ाइलें जोड़ें', threePages: '3 पेज', ready: 'आपकी PDF तैयार है', download: 'डाउनलोड करें' },
  { code: 'ru', note: 'Переведено компьютером', merge: 'Объединить PDF', mergeTwo: 'Объединить файлы (2)', threePages: '3 страницы', ready: 'Ваш PDF готов', download: 'Скачать' },
  { code: 'ja', note: 'コンピューターによる翻訳です', merge: 'PDF 結合', mergeTwo: '2 個のファイルを結合', threePages: '3 ページ', ready: 'PDF ができました', download: 'ダウンロード' },
] as const;

/** The site's own pages and hubs, in English. Each language has all of them under its own prefix. */
const SITE_PAGES = ['/', '/tools/', '/apps/', '/pdf-tools/', '/image-tools/', '/data-tools/', '/privacy/', '/open-source/'];

/** Every finished tool's page, read from the English list of tools. */
async function toolPaths(page: Page): Promise<string[]> {
  await page.goto('/tools/');
  const hrefs = await page.locator('.shelf a.appicon').evaluateAll((links) => links.map((l) => l.getAttribute('href')!));
  return [...new Set(hrefs)].filter((href) => href !== '/hostile/');
}

const alternates = (page: Page) =>
  page.locator('link[rel="alternate"][hreflang]').evaluateAll((links) => links.map((l) => `${l.getAttribute('hreflang')} ${new URL(l.getAttribute('href')!).pathname}`));

async function openTool(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('.toolframe.is-ready')).toBeVisible();
  const frame = page.frameLocator('iframe.toolframe__frame');
  await expect(frame.locator('.work')).toBeVisible();
  return frame;
}

test.describe('Languages', () => {
  test('every page exists in every language, says which language it is, links to its English twin and stays out of search engines', async ({ page, request }) => {
    test.setTimeout(180_000);
    const tools = await toolPaths(page);
    expect(tools.length, 'the list of tools').toBeGreaterThanOrEqual(21);
    for (const { code, note } of LANGS) {
      // The site's pages are opened in the browser, to see how they are laid out.
      for (const english of SITE_PAGES) {
        const path = `/${code}${english}`;
        const response = await page.goto(path);
        expect(response!.status(), path).toBe(200);
        await expect(page.locator('html'), path).toHaveAttribute('lang', code);
        await expect(page.locator('h1'), path).toHaveCount(1);
        expect(await page.locator('link[rel="canonical"]').getAttribute('href'), path).toBe(`https://usethiskit.com${path}`);
        // Open to search engines since 10 December 2026; still marked as translated by a computer.
        // /apps/ repeats the list of tools in another shape, so it stays out of search engines in every language.
        if (english === '/apps/') await expect(page.locator('meta[name="robots"]'), path).toHaveAttribute('content', 'noindex');
        else expect(await page.locator('meta[name="robots"]').count(), path).toBe(0);
        expect(await alternates(page), path).toContain(`${code} ${path}`);
        expect(await alternates(page), path).toContain(`en ${english}`);
        expect(await alternates(page), path).toContain(`x-default ${english}`);
        await expect(page.locator('[data-langnote]'), path).toContainText(note);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${path} is not wider than the screen`).toBeLessThanOrEqual(1);
      }
      // Each tool page is read as it is served.
      for (const english of tools) {
        const path = `/${code}${english}`;
        const response = await request.get(path);
        expect(response.status(), path).toBe(200);
        const html = await response.text();
        expect(html, path).toContain(`<html lang="${code}"`);
        expect(html, path).not.toMatch(/<meta name="robots" content="noindex"/);
        expect(html, path).toContain(`<link rel="canonical" href="https://usethiskit.com${path}"`);
        expect(html, path).toContain(`hreflang="en" href="https://usethiskit.com${english}"`);
        expect(html, path).toContain(note);
      }
    }
    // English pages stay indexable, and point search engines at every language that has the page.
    await page.goto('/merge-pdf/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    expect(await page.locator('meta[name="robots"]').count()).toBe(0);
    expect(await alternates(page)).toEqual(expect.arrayContaining(['en /merge-pdf/', 'es /es/merge-pdf/', 'fr /fr/merge-pdf/', 'hi /hi/merge-pdf/', 'ru /ru/merge-pdf/', 'ja /ja/merge-pdf/', 'x-default /merge-pdf/']));
    await expect(page.locator('[data-langnote]')).toHaveCount(0);
    // The sitemap lists every language's pages, now that they are open to search engines.
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('https://usethiskit.com/merge-pdf/');
    for (const { code } of LANGS) expect(sitemap, code).toContain(`https://usethiskit.com/${code}/merge-pdf/`);
    // Lists in a language link to that language's pages.
    await page.goto('/ja/tools/');
    await expect(page.locator('.shelf a.appicon[href="/ja/merge-pdf/"]')).toContainText('PDF 結合');
    await expect(page.locator('a[href="/merge-pdf/"]:not(.a-foot a)')).toHaveCount(0);
  });

  test('the language choice keeps the visitor on the same page, and is remembered on this device only', async ({ page, request }) => {
    const problems = watchProblems(page);
    await page.goto('/merge-pdf/');
    await page.waitForLoadState('networkidle');
    const network = watchNetwork(page);
    const button = page.locator('.a-top summary.langpick__btn');
    await expect(button).toHaveText(/EN/);
    await button.click();
    // Every language is offered.
    for (const { code } of LANGS) await expect(page.locator(`.a-top .langpick__menu a[hreflang="${code}"]`)).toHaveAttribute('href', `/${code}/merge-pdf/`);
    const spanish = page.locator('.a-top .langpick__menu a[hreflang="es"]');
    await expect(spanish).toBeVisible();
    // Big enough for a finger.
    for (const target of [button, spanish]) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Choosing remembers the choice in this browser, and sends nothing anywhere.
    await spanish.evaluate((link) => link.addEventListener('click', (event) => event.preventDefault(), { once: true }));
    await spanish.click();
    expect(await page.evaluate(() => localStorage.getItem('usethiskit-lang'))).toBe('es');
    expect(network.requests).toEqual([]);
    await spanish.click();
    await expect(page).toHaveURL(/\/es\/merge-pdf\/$/);
    await expect(page.locator('h1')).toHaveText('Unir PDF');
    // Leaving a tool page while it still receives its engine cancels that transfer, and Firefox reports it as a
    // console error. A visitor may do that; the test waits, so that the check below sees only real problems.
    await expect(page.locator('.toolframe.is-ready')).toBeVisible();
    await page.waitForLoadState('networkidle');

    // And back.
    await page.locator('.a-top summary.langpick__btn').click();
    await page.locator('.a-top .langpick__menu a[hreflang="en"]').click();
    // Wait for the English page itself: the Spanish address also ends in /merge-pdf/.
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('h1')).toHaveText('Merge PDF');
    expect(new URL(page.url()).pathname).toBe('/merge-pdf/');
    expect(await page.evaluate(() => localStorage.getItem('usethiskit-lang'))).toBe('en');
    // Let the page finish loading, tool and all, before leaving it. Left while the tool is still receiving its
    // engine from the offline copy, Firefox reports the cancelled transfer as an error in the console.
    await expect(page.locator('.toolframe.is-ready')).toBeVisible();
    await page.waitForLoadState('networkidle');

    // A page that has no translation offers the homepage of each language instead. Every public page is now
    // translated, so the test-only tool, which never is, stands in for such a page.
    expect((await request.get('/es/hostile/')).status()).toBe(404);
    await page.goto('/hostile/');
    expect(await page.locator('.a-top .langpick__menu a[hreflang="es"]').getAttribute('href')).toBe('/es/');
    expect(await page.locator('.a-top .langpick__menu a[hreflang="ja"]').getAttribute('href')).toBe('/ja/');
    expect(problems.list).toEqual([]);
  });

  test('the hint offers the visitor their own language, moves nobody, and stays closed once closed', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'es-ES' });
    const page = await context.newPage();
    try {
      await page.goto('/merge-pdf/');
      const hint = page.locator('[data-langhint]');
      await expect(hint).toBeVisible();
      await expect(hint).toContainText('Esta página también está en tu idioma.');
      await expect(hint.locator('a')).toHaveAttribute('href', '/es/merge-pdf/');
      // It never redirects: the visitor is still on the English page.
      await page.waitForTimeout(500);
      expect(new URL(page.url()).pathname).toBe('/merge-pdf/');
      await hint.getByRole('button', { name: 'Cerrar' }).click();
      await expect(hint).toBeHidden();
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Merge PDF');
      await expect(hint).toBeHidden();
      // On the Spanish page itself there is nothing to offer.
      await page.goto('/es/merge-pdf/');
      await expect(page.locator('[data-langhint]')).toBeHidden();
    } finally {
      await context.close();
    }
    // The same for a browser set to Japanese, in Japanese.
    const japanese = await browser.newContext({ locale: 'ja-JP' });
    try {
      const page = await japanese.newPage();
      await page.goto('/privacy/');
      const hint = page.locator('[data-langhint]');
      await expect(hint).toContainText('このページはあなたの言語でも読めます。');
      await expect(hint.locator('a')).toHaveAttribute('href', '/ja/privacy/');
      await expect(hint.getByRole('button', { name: '閉じる' })).toBeVisible();
    } finally {
      await japanese.close();
    }
    // A visitor whose browser speaks English sees no hint on an English page, and one in English on a Spanish page.
    const english = await browser.newPage();
    try {
      await english.goto('/merge-pdf/');
      await expect(english.locator('h1')).toBeVisible();
      await expect(english.locator('[data-langhint]')).toBeHidden();
      await english.goto('/es/merge-pdf/');
      await expect(english.locator('[data-langhint]')).toContainText('This page is also in your language.');
      await expect(english.locator('[data-langhint] a')).toHaveAttribute('href', '/merge-pdf/');
    } finally {
      await english.close();
    }
  });

  for (const lang of LANGS) {
    test(`Merge PDF works in ${lang.code}: two files in, one file out, and nothing sent anywhere`, async ({ page }) => {
      const problems = watchProblems(page);
      const frame = await openTool(page, `/${lang.code}/merge-pdf/`);
      await expect(page.locator('h1')).toHaveText(lang.merge);
      await expect(frame.locator('html')).toHaveAttribute('lang', lang.code);
      // The engine is fetched by the page when it opens. From here on, nothing may be asked of any server.
      await page.waitForLoadState('networkidle');
      const network = watchNetwork(page);
      await chooseFiles(frame, ['alpha.pdf', 'bravo.pdf']);
      await expect(frame.locator('.filerow')).toHaveCount(2);
      await expect(frame.locator('.filerow__meta').first()).toContainText(lang.threePages);
      // On a phone one press on Save saves. On a computer: the main button, the result, then Download.
      const file = await makeAndSave(page, frame, lang.mergeTwo, lang.download);
      await expect(frame.locator('.result__title')).toBeVisible();
      expect(inspectPdf(file.path).pages.map((p) => p.text)).toEqual(['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3', 'BRAVO page 1', 'BRAVO page 2']);
      expect(network.requests).toEqual([]);
      expect(problems.list).toEqual([]);
    });
  }

  test('every tool opens in every language, with its screen in that language', async ({ page }, testInfo) => {
    // A hundred tool pages are opened, which takes a few minutes. Once is enough to show that each frame is built
    // in each language, so this runs in one browser only.
    test.skip(testInfo.project.name !== 'chromium', 'runs in Chromium only');
    test.setTimeout(600_000);
    const tools = await toolPaths(page);
    for (const { code } of LANGS) {
      for (const english of tools) {
        const path = `/${code}${english}`;
        const frame = await openTool(page, path);
        await expect(frame.locator('html'), path).toHaveAttribute('lang', code);
        await page.waitForLoadState('networkidle');
      }
    }
  });

  test('Compress Image and Blur Image open in Spanish', async ({ page }) => {
    let frame = await openTool(page, '/es/compress-image/');
    await expect(frame.getByRole('button', { name: 'Elegir imágenes' })).toBeVisible();
    await expect(frame.locator('.promisechips')).toContainText('Nunca se suben');
    frame = await openTool(page, '/es/blur-image/');
    await expect(frame.getByRole('button', { name: 'Elegir una imagen' })).toBeVisible();
    await expect(page.locator('h1')).toHaveText('Difuminar imagen');
  });

  test('a tool pinned in Spanish is pinned in English too, and the other way round', async ({ page }) => {
    await page.goto('/es/merge-pdf/');
    const pin = page.locator('.a-tool__head [data-pin]');
    await expect(pin).toHaveAccessibleName('Fijar Unir PDF al principio de mis herramientas');
    await pin.click();
    await expect(pin).toHaveAttribute('aria-pressed', 'true');
    await expect(pin).toContainText('Fijada');
    await expect(pin).toHaveAccessibleName('Fijada: Unir PDF');
    await page.goto('/');
    const names = page.locator('[data-shelf-list="pinned"] .appicon__name');
    const links = page.locator('[data-shelf-list="pinned"] .appicon');
    await expect(names).toHaveText(['PDF Studio', 'Image Studio', 'Merge PDF']);
    await page.goto('/blur-image/');
    await page.getByRole('button', { name: 'Pin Blur Image to the top of my tools' }).click();
    await page.goto('/es/');
    await expect(page.locator('#home-shelf-pinned')).toHaveText('Herramientas fijadas');
    await expect(names).toHaveText(['Estudio PDF', 'Estudio de imagen', 'Unir PDF', 'Difuminar imagen']);
    await expect(links.nth(2)).toHaveAttribute('href', '/es/merge-pdf/');
    await page.goto('/hi/');
    await expect(page.locator('#home-shelf-pinned')).toHaveText('पिन किए गए टूल');
    await expect(links.nth(2)).toHaveAttribute('href', '/hi/merge-pdf/');
  });

  test('the tool search finds tools by their name in the page language, and by the English word', async ({ page }) => {
    const found = page.locator('[data-toolsearch-results] li:not([hidden]) .toolsearch__name');
    await page.goto('/ja/');
    const box = page.getByRole('searchbox', { name: 'ツールを探す' });
    await box.fill('結合');
    await expect(found.first()).toHaveText('PDF 結合');
    await expect(page.locator('[data-toolsearch-status]')).toHaveText(/^見つかったツール：\d+$/);
    await box.fill('merge');
    await expect(found.first()).toHaveText('PDF 結合');
    await box.press('Enter');
    await expect(page).toHaveURL(/\/ja\/merge-pdf\/$/);
    await page.goto('/hi/tools/');
    await page.getByRole('searchbox', { name: 'टूल खोजें' }).fill('जोड़');
    await expect(found.first()).toHaveText('PDF जोड़ें');
  });

  test('a file chosen on the Spanish homepage opens the Spanish tool', async ({ page }) => {
    await page.goto('/es/');
    await page.locator('[data-drop-input]').setInputFiles([fixture('alpha.pdf')]);
    await expect(page.locator('[data-drop-question]')).toHaveText('¿Qué quieres hacer?');
    await page.locator('[data-drop-list] .choice', { hasText: 'Unir PDF' }).click();
    await expect(page).toHaveURL(/\/es\/merge-pdf\/$/);
    await expect(page.frameLocator('iframe.toolframe__frame').locator('.filerow')).toHaveCount(1);
  });
});
