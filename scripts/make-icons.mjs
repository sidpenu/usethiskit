// SPDX-License-Identifier: AGPL-3.0-or-later
// Draws everything that carries the UseThisKit mark, from the one drawing in
// packages/ui/src/brand.ts:
//
//   apps/web/public   the favicon, the app icons and the share picture
//   docs/brand        the logo files, for use outside the site
//
// Run it again when the mark, the name or the font changes:
//   pnpm icons
//
// A real browser draws the pictures, so the letters are the site's own font.
// For the logo files the browser prints the logo to a PDF, and the PDF engine
// turns that page into plain outlines. Those files therefore need no font.
import { chromium } from '@playwright/test';
import { loadEngine } from '@usethiskit/pdf-engine';
import { BRAND, appIconSvg, markSvg } from '@usethiskit/ui/brand';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, 'apps/web/public');
const kit = join(root, 'docs/brand');
mkdirSync(kit, { recursive: true });

const requireUi = createRequire(join(root, 'packages/ui/package.json'));
const fontFile = join(dirname(requireUi.resolve('@fontsource-variable/plus-jakarta-sans/wght.css')), 'files/plus-jakarta-sans-latin-wght-normal.woff2');
const font = readFileSync(fontFile).toString('base64');
const fontFace = `@font-face{font-family:J;font-weight:200 800;src:url(data:font/woff2;base64,${font}) format('woff2-variations')}`;

const browser = await chromium.launch();
const engine = await loadEngine();
const written = [];
const note = (folder, name, detail) => written.push(`  ${folder === site ? 'apps/web/public' : 'docs/brand'}/${name}  ${detail}`);

/** A page with the site's font and nothing else on it. */
async function sheet(html, { width, height, scale = 1 }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.setContent(`<!doctype html><style>${fontFace}html,body{margin:0;background:transparent}svg{display:block}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/** A picture of exactly `width` by `height`. */
async function picture(folder, name, width, height, html, { transparent = false, scale = 1 } = {}) {
  const page = await sheet(`<div style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;background:${transparent ? 'transparent' : '#fff'}">${html}</div>`, { width, height, scale });
  await page.screenshot({ path: join(folder, name), omitBackground: transparent, clip: { x: 0, y: 0, width, height } });
  await page.close();
  note(folder, name, `${width * scale} x ${height * scale}`);
}

const sized = (svg, px) => svg.replace('<svg ', `<svg width="${px}" height="${px}" `);
const save = (folder, name, text, detail) => {
  writeFileSync(join(folder, name), text.endsWith('\n') ? text : text + '\n');
  note(folder, name, detail);
};

// ---------- the logo: the mark and the name side by side ----------
const SCHEMES = {
  '': { body: BRAND.primary, rays: BRAND.rays, first: BRAND.ink, second: BRAND.primary },
  '-on-dark': { body: '#FFFFFF', rays: BRAND.raysOnDark, first: '#FFFFFF', second: BRAND.primaryOnDark },
  '-graphite': { body: BRAND.ink, rays: BRAND.ink, first: BRAND.ink, second: BRAND.ink },
  '-white': { body: '#FFFFFF', rays: '#FFFFFF', first: '#FFFFFF', second: '#FFFFFF' },
};
/** The name, in the weight and spacing the site's header uses. */
const word = (scheme, px) =>
  `<span style="font:800 ${px}px/1 J,sans-serif;letter-spacing:-0.03em;color:${scheme.first};white-space:nowrap">${BRAND.nameParts[0]}<span style="color:${scheme.second}">${BRAND.nameParts[1]}</span></span>`;
/** The mark sits a little above the middle of the letters: its rays reach up, and the box rests near the baseline. */
const lockup = (scheme, px = 96) =>
  `<span id="art" style="display:inline-flex;align-items:flex-start;gap:${px * 0.16}px;padding:${px * 0.25}px ${px * 0.3}px">` +
  `${sized(markSvg({ body: scheme.body, rays: scheme.rays }).replace(/ role="img".*?<\/title>/, ' aria-hidden="true">'), px * 1.56)}<span style="margin-top:${px * 0.55}px">${word(scheme, px)}</span></span>`;
const wordOnly = (scheme, px = 96) => `<span id="art" style="display:inline-flex;padding:${px * 0.22}px ${px * 0.3}px">${word(scheme, px)}</span>`;

/** Draws `html` and returns it as an SVG made only of outlines, with its size in CSS pixels. */
async function outlined(html) {
  const page = await sheet(`<div style="position:absolute;left:0;top:0">${html}</div>`, { width: 1600, height: 600 });
  const box = await page.locator('#art').boundingBox();
  const width = Math.ceil(box.width);
  const height = Math.ceil(box.height);
  const pdf = await page.pdf({ width: `${width}px`, height: `${height}px`, printBackground: true, pageRanges: '1' });
  await page.close();
  const doc = engine.Document.openDocument(pdf, 'application/pdf');
  const pdfPage = doc.loadPage(0);
  const buffer = new engine.Buffer();
  const writer = new engine.DocumentWriter(buffer, 'svg', 'text=path');
  pdfPage.run(writer.beginPage(pdfPage.getBounds()), engine.Matrix.identity);
  writer.endPage();
  writer.close();
  let svg = buffer.asString();
  if (/<text[\s>]/.test(svg)) throw new Error('The logo still contains text. It must be outlines only.');
  // Say what the picture is, and leave out the XML header so the file can also be pasted into a page.
  svg = svg.replace(/^<\?xml[^>]*\?>\s*/, '').replace(/<!DOCTYPE[^>]*>\s*/, '').replace(/<svg ([^>]*)>/, `<svg $1 role="img" aria-label="${BRAND.name}"><title>${BRAND.name}</title>`);
  return { svg, width, height };
}

for (const [suffix, scheme] of Object.entries(SCHEMES)) {
  const logo = await outlined(lockup(scheme));
  save(kit, `logo${suffix}.svg`, logo.svg, 'outlines, any size');
  if (suffix === '' || suffix === '-on-dark') {
    await picture(kit, `logo${suffix}.png`, logo.width, logo.height, `<div style="position:absolute;left:0;top:0">${lockup(scheme)}</div>`, { transparent: true, scale: 4 });
    const name = await outlined(wordOnly(scheme));
    save(kit, `wordmark${suffix}.svg`, name.svg, 'outlines, any size');
  }
}

// ---------- the mark on its own ----------
save(kit, 'symbol.svg', markSvg(), 'the mark');
save(kit, 'symbol-on-dark.svg', markSvg({ body: '#FFFFFF', rays: BRAND.raysOnDark }), 'the mark, for dark backgrounds');
save(kit, 'symbol-graphite.svg', markSvg({ body: BRAND.ink, rays: BRAND.ink }), 'the mark in one colour');
save(kit, 'symbol-white.svg', markSvg({ body: '#FFFFFF', rays: '#FFFFFF' }), 'the mark in white');
await picture(kit, 'symbol.png', 1024, 1024, sized(markSvg(), 1024), { transparent: true });

// ---------- app icons ----------
// On a computer the icon is shown as it is, so it has its own rounded corners.
const ROUNDED = { radius: 116, inset: 0.15 };
// A phone crops the icon itself: Android to a circle or a rounded square, an iPhone to a rounded square.
const FOR_ANDROID = { radius: 0, inset: 0.2 };
const FOR_IPHONE = { radius: 0, inset: 0.14 };

save(site, 'favicon.svg', appIconSvg({ radius: 116, inset: 0.11 }), 'browser tab');
await picture(site, 'icon-192.png', 192, 192, sized(appIconSvg(ROUNDED), 192), { transparent: true });
await picture(site, 'icon-512.png', 512, 512, sized(appIconSvg(ROUNDED), 512), { transparent: true });
await picture(site, 'icon-maskable-512.png', 512, 512, sized(appIconSvg(FOR_ANDROID), 512));
await picture(site, 'apple-touch-icon.png', 180, 180, sized(appIconSvg(FOR_IPHONE), 180));

save(kit, 'app-icon.svg', appIconSvg(ROUNDED), 'rounded square');
await picture(kit, 'app-icon.png', 1024, 1024, sized(appIconSvg(ROUNDED), 1024), { transparent: true });
// A square with no rounding, for places that crop a profile picture to a circle.
await picture(kit, 'profile.png', 800, 800, sized(appIconSvg(FOR_ANDROID), 800));

// ---------- the picture shown when a link to the site is shared ----------
await picture(
  site,
  'og.png',
  1200,
  630,
  `<div style="position:absolute;inset:0;background:radial-gradient(900px 520px at 88% -10%,#e5ecff 0,rgba(229,236,255,0) 70%),radial-gradient(700px 480px at -5% 110%,#e6f3ff 0,rgba(230,243,255,0) 70%),#fff"></div>
   <div style="position:absolute;inset:0;padding:64px 84px 72px;box-sizing:border-box;font-family:J,sans-serif;color:#0b1533;display:flex;flex-direction:column;justify-content:space-between">
     <div style="display:flex;align-items:center;gap:14px;margin-left:-6px">
       <span style="margin-top:-18px">${sized(markSvg(), 80)}</span>${word(SCHEMES[''], 52)}
     </div>
     <div>
       <div style="font-size:84px;line-height:1.04;font-weight:800;letter-spacing:-0.035em;max-width:940px">Private file tools, in your browser.</div>
       <div style="margin-top:30px;font-size:34px;line-height:1.35;font-weight:500;color:#3d4a6b;max-width:900px">Free forever. Your files never leave your device.</div>
     </div>
     <div style="display:flex;gap:14px;font-size:26px;font-weight:700">
       ${['Merge PDF', 'Split PDF', 'JPG to PDF', 'JSON Formatter'].map((t) => `<span style="padding:12px 24px;border-radius:999px;background:#fff;border:1.5px solid #dfe5f3">${t}</span>`).join('')}
     </div>
   </div>`,
);

await browser.close();
console.log(written.join('\n'));
