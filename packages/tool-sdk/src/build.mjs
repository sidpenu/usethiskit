// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds every tool into one sealed frame document.
//
//   tools/<id>/manifest.ts   what the tool is
//   tools/<id>/core.ts       processing, bundled into a worker script
//   tools/<id>/ui.ts         the screen, bundled into the frame's one inline script
//
// Output:
//   apps/web/public/_tool/<id>.<hash>.html    the frame document, in English
//   apps/web/public/_tool/<lang>/<id>.<hash>.html   the same frame in another language (docs/ARCHITECTURE.md#languages)
//   apps/web/public/_engine/<name>.<hash>.*   large engine files, fetched with the tool's page
//   apps/web/public/_ondemand/<name>.<hash>.* engine files fetched only when the tool asks (docs/ARCHITECTURE.md#finding-faces)
//   apps/web/public/_headers                  site-wide headers for the host
//   apps/web/src/generated/tools.json         what the site needs to embed each tool
//
// Run from the repo root:  node packages/tool-sdk/src/build.mjs
// Add --with-test-tools (or set USETHISKIT_TEST=1) to also build the test-only tools in tools-test/.
// They are for the browser tests. A normal build never contains them.

import { build, transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OFFLINE_WORKER_HEADERS, OFFLINE_WORKER_PATH, SITE_HEADERS, escapeInlineScript, escapeInlineStyle, framePolicy } from './policy.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const publicDir = join(root, 'apps/web/public');
const generatedDir = join(root, 'apps/web/src/generated');
const uiDir = join(root, 'packages/ui/src');
const withTestTools = process.env.USETHISKIT_TEST === '1' || process.argv.includes('--with-test-tools');
const { otherLanguages } = await import(pathToFileURL(join(root, 'apps/web/src/languages.ts')).href);

// ---------- words in other languages (docs/ARCHITECTURE.md#languages) ----------
/** The six manifest fields a tool's page needs in a language before that page is made. */
export const PAGE_FIELDS = ['name', 'blurb', 'title', 'description', 'heading', 'lead'];

async function readJson(file) {
  if (!existsSync(file)) return {};
  return JSON.parse(await readFile(file, 'utf8'));
}

/** Every dictionary a tool's frame can use in one language: the shared screens first, the tool's own last. */
async function dictionaryFor(dir, lang) {
  const parts = await Promise.all([join(root, 'packages/tool-sdk/i18n', `${lang}.json`), join(root, 'packages/pdf-engine/i18n', `${lang}.json`), join(root, 'packages/face-finder/i18n', `${lang}.json`), join(root, 'packages/heic-decoder/i18n', `${lang}.json`), join(dir, 'i18n', `${lang}.json`)].map(readJson));
  const out = { strings: {}, plurals: {} };
  for (const part of parts) {
    Object.assign(out.strings, part.strings ?? {});
    Object.assign(out.plurals, part.plurals ?? {});
  }
  return out;
}

/** How a string may be written inside a bundle: as it is, or with its quotes and other letters escaped. */
function spellings(text) {
  const escaped = JSON.stringify(text).slice(1, -1).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return [text, escaped, escaped.replace(/\\"/g, '"'), escaped.replace(/\\"/g, '"').replace(/'/g, "\\'")];
}

/** Keeps only the strings the tool's own code uses, so a frame carries no words it never shows. */
function usedBy(dictionary, bundle) {
  const used = (key) => spellings(key).some((s) => bundle.includes(s));
  return {
    strings: Object.fromEntries(Object.entries(dictionary.strings).filter(([key]) => used(key))),
    plurals: Object.fromEntries(Object.entries(dictionary.plurals).filter(([key]) => used(key))),
  };
}

/** True when a tool has everything its page needs in a language: the six fields and the page text. */
function hasPageIn(dir, manifest, dictionary, lang) {
  return existsSync(join(dir, `content.${lang}.md`)) && PAGE_FIELDS.every((field) => typeof dictionary.strings[manifest[field]] === 'string' && dictionary.strings[manifest[field]]);
}

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('base64');
const shortHash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 10);
const kb = (n) => `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;

// ---------- the style sheet shared by every frame ----------
async function frameStyles(toolDir) {
  const requireUi = createRequire(join(root, 'packages/ui/package.json'));
  const fontCss = requireUi.resolve('@fontsource-variable/plus-jakarta-sans/wght.css');
  const font = await readFile(join(dirname(fontCss), 'files/plus-jakarta-sans-latin-wght-normal.woff2'));
  // A frame may not fetch anything, so its font travels inside the style sheet.
  const fontFace = `@font-face{font-family:'Plus Jakarta Sans Variable';font-style:normal;font-display:swap;font-weight:200 800;src:url(data:font/woff2;base64,${font.toString('base64')}) format('woff2-variations');}`;
  let css = fontFace;
  for (const name of ['tokens.css', 'theme.css', 'base.css', 'components.css', 'frame.css']) css += '\n' + (await readFile(join(uiDir, name), 'utf8'));
  const own = join(toolDir, 'ui.css');
  if (existsSync(own)) {
    // Bundled, so a tool's style sheet can @import one that several tools share.
    const bundled = await build({ entryPoints: [own], bundle: true, write: false, logLevel: 'warning', legalComments: 'none' });
    css += '\n' + bundled.outputFiles[0].text;
  }
  const { code } = await transform(css, { loader: 'css', minify: true, legalComments: 'none' });
  return escapeInlineStyle(code.trim());
}

const common = {
  bundle: true,
  minify: true,
  write: false,
  platform: 'browser',
  target: ['es2022', 'safari16'],
  // Licence headers of bundled engines (/*! ... */ and @license comments) are kept, at the end of each
  // script: MIT and similar licences ask for their notice to travel with every copy. Our own code has none.
  legalComments: 'eof',
  loader: { '.svg': 'text' },
  logLevel: 'warning',
  // Engines that also run in Node keep a few Node-only imports behind checks. They never run in a browser.
  external: ['module', 'node:fs', 'node:path', 'node:url', 'node:module', 'fs', 'path'],
};

/** The words of English, written into a script that has no other language (an on-demand engine's worker). */
const ENGLISH = { __LANG__: JSON.stringify('en'), __STRINGS__: JSON.stringify({ strings: {}, plurals: {} }) };

/**
 * Bundles a module whose `api` runs in a worker made from text, and returns the worker's source.
 * Used for each tool's own worker, and for a second worker a tool starts itself (an on-demand engine).
 * `words` is the language and its dictionary, written in when the worker is bundled (docs/ARCHITECTURE.md#languages).
 */
async function workerSource(label, resolveDir, apiModule, words = ENGLISH) {
  const worker = await build({
    ...common,
    format: 'esm',
    // Engines ask where they were loaded from, to find their own files. A worker made from text has no
    // address, so they get one that can never be reached (.invalid is reserved for this). Nothing is
    // fetched from it: the shell hands the engine file over, and the frame's policy allows no connection.
    define: { 'import.meta.url': JSON.stringify('https://engine.invalid/'), ...words },
    stdin: {
      contents: `import { api } from '${apiModule}';\nimport { expose } from '@usethiskit/tool-sdk/worker';\nexpose(api);\n`,
      resolveDir,
      sourcefile: 'worker-entry.ts',
      loader: 'ts',
    },
  });
  // The bundle is an ES module, because engines such as MuPDF use top-level await. A worker made from
  // a blob: address inside a sandboxed frame must be a classic script, so the module body is wrapped
  // in one async function. That is only valid because the bundle has no import or export statements.
  const moduleBody = worker.outputFiles[0].text;
  if (/^\s*(import|export)[\s{*]/m.test(moduleBody)) throw new Error(`${label}: the worker bundle still has import or export statements`);
  // First, before any engine code: take away what a content policy does not fully govern. A worker has
  // no WebRTC in today's browsers. This keeps it that way if one ever adds it.
  const harden = 'for(const n of["RTCPeerConnection","webkitRTCPeerConnection","RTCDataChannel","WebTransport"]){try{Object.defineProperty(self,n,{value:void 0,configurable:false,writable:false})}catch(e){}}';
  return `(async()=>{"use strict";${harden};${moduleBody}\n})();`;
}

/** Where an engine package's files are looked up: the engine packages in packages/. */
const ENGINE_PACKAGES = ['packages/pdf-engine', 'packages/face-finder', 'packages/heic-decoder'];
function packageDir(name) {
  for (const from of ENGINE_PACKAGES) {
    let entry;
    try {
      entry = createRequire(join(root, from, 'package.json')).resolve(name);
    } catch {
      continue;
    }
    let dir = dirname(entry);
    while (!existsSync(join(dir, 'package.json'))) dir = dirname(dir);
    return dir;
  }
  throw new Error(`The engine package "${name}" is not a dependency of ${ENGINE_PACKAGES.join(' or ')}.`);
}

/** The bytes of one engine file, and the ending its served name gets. Engine files are shared by every language. */
async function assetBytes(id, dir, asset) {
  if ('worker' in asset) return { bytes: Buffer.from(await workerSource(`${id}/${asset.name}`, dir, asset.worker), 'utf8'), ext: '.js' };
  const source = 'path' in asset ? join(root, asset.path) : join(packageDir(asset.package), asset.file);
  const from = 'path' in asset ? asset.path : asset.file;
  return { bytes: await readFile(source), ext: from.slice(from.lastIndexOf('.')) };
}

async function buildTool(dir, id) {
  const { default: manifest } = await import(pathToFileURL(join(dir, 'manifest.ts')).href);
  if (manifest.id !== id) throw new Error(`${id}: manifest.id is "${manifest.id}". It must match the folder name.`);

  const assets = [];
  for (const asset of manifest.needs.assets) {
    const { bytes, ext } = await assetBytes(id, dir, asset);
    const name = `${asset.name}.${shortHash(bytes)}${ext}`;
    // On-demand files sit in a folder of their own: the offline copy keeps them only once they are used.
    const folder = asset.onDemand ? '_ondemand' : '_engine';
    if (!existsSync(join(publicDir, folder, name))) await writeFile(join(publicDir, folder, name), bytes);
    const entry = { name: asset.name, url: `/${folder}/${name}`, bytes: bytes.length };
    // The shell checks an on-demand file against this fingerprint before it hands the file to the frame.
    if (asset.onDemand) Object.assign(entry, { onDemand: true, sha256: createHash('sha256').update(bytes).digest('hex') });
    assets.push(entry);
  }

  const english = await buildFrame(dir, id, manifest, 'en', { strings: {}, plurals: {} }, assets);
  // words: the tool's own translated words in every language that has some, page or not. Lists use its name and blurb.
  const out = { manifest, ...english.result, languages: {}, words: {} };
  const notes = [];

  // The same frame in each other language that has the tool's page words (docs/ARCHITECTURE.md#languages).
  for (const language of manifest.status === 'ready' ? otherLanguages : []) {
    const own = (await readJson(join(dir, 'i18n', `${language.code}.json`))).strings;
    if (own) out.words[language.code] = own;
    const dictionary = await dictionaryFor(dir, language.code);
    if (!hasPageIn(dir, manifest, dictionary, language.code)) continue;
    const frame = await buildFrame(dir, id, manifest, language.code, usedBy(dictionary, english.bundle), assets);
    out.languages[language.code] = frame.result;
    notes.push(`  ${''.padEnd(22)} ${language.code}    ${kb(frame.result.frameBytes).padStart(9)}`);
  }

  console.log(`  ${id.padEnd(22)} frame ${kb(english.result.frameBytes).padStart(9)}  (script ${kb(english.scriptBytes)}, worker ${kb(english.workerBytes)}, styles ${kb(english.styleBytes)})${assets.map((a) => `  + ${a.name} ${kb(a.bytes)}${a.onDemand ? ' on demand' : ''}`).join('')}`);
  for (const note of notes) console.log(note);
  return { ...out, assets };
}

/** Bundles one tool's screen and worker in one language, and writes its frame document. */
async function buildFrame(dir, id, manifest, lang, dictionary, assets) {
  // The language and its words are written into both scripts. A frame never asks for them (docs/ARCHITECTURE.md#languages).
  const words = { __LANG__: JSON.stringify(lang), __STRINGS__: JSON.stringify(dictionary) };
  const workerSourceText = await workerSource(lang === 'en' ? id : `${id} (${lang})`, dir, './core.ts', words);

  const frame = await build({
    ...common,
    format: 'iife',
    // Each engine file's size, so a tool can say how much a first use downloads before it starts.
    define: { __WORKER_SOURCE__: JSON.stringify(workerSourceText), __ASSET_BYTES__: JSON.stringify(Object.fromEntries(assets.map((a) => [a.name, a.bytes]))), ...words },
    stdin: {
      // The hardening import must stay first: it runs before any of the tool's own code.
      contents: `import '@usethiskit/tool-sdk/harden';\nimport { mount } from './ui.ts';\nimport { startFrame } from '@usethiskit/tool-sdk/frame';\nstartFrame(mount, __WORKER_SOURCE__);\n`,
      resolveDir: dir,
      sourcefile: 'frame-entry.ts',
      loader: 'ts',
    },
  });
  const script = escapeInlineScript(frame.outputFiles[0].text.trim());
  const style = await frameStyles(dir);
  const seal = { scriptHash: sha256(script), styleHash: sha256(style), wasm: manifest.needs.wasm };

  const title = lang === 'en' ? manifest.name : (dictionary.strings[manifest.name] ?? manifest.name);
  const html =
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${framePolicy(seal)}">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">` +
    `<title>${title.replace(/[<&]/g, '')}</title><style>${style}</style></head>` +
    `<body data-family="${manifest.family}"><div id="app"></div><script>${script}</script></body></html>`;

  const folder = lang === 'en' ? '_tool' : `_tool/${lang}`;
  await mkdir(join(publicDir, folder), { recursive: true });
  const file = `${id}.${shortHash(html)}.html`;
  await writeFile(join(publicDir, folder, file), html);
  return {
    result: { frame: `/${folder}/${file}`, frameBytes: html.length, seal },
    bundle: script + workerSourceText,
    scriptBytes: script.length,
    workerBytes: workerSourceText.length,
    styleBytes: style.length,
  };
}

async function toolFolders(base) {
  if (!existsSync(base)) return [];
  const out = [];
  for (const entry of await readdir(base, { withFileTypes: true })) {
    if (entry.isDirectory() && existsSync(join(base, entry.name, 'manifest.ts'))) out.push({ dir: join(base, entry.name), id: entry.name });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

// ---------- main ----------
await rm(join(publicDir, '_tool'), { recursive: true, force: true });
await rm(join(publicDir, '_engine'), { recursive: true, force: true });
await rm(join(publicDir, '_ondemand'), { recursive: true, force: true });
await mkdir(join(publicDir, '_tool'), { recursive: true });
await mkdir(join(publicDir, '_engine'), { recursive: true });
await mkdir(join(publicDir, '_ondemand'), { recursive: true });
await mkdir(generatedDir, { recursive: true });

const folders = [...(await toolFolders(join(root, 'tools'))), ...(withTestTools ? await toolFolders(join(root, 'tools-test')) : [])];
console.log(`Building ${folders.length} tool${folders.length === 1 ? '' : 's'}${withTestTools ? ' (including test tools)' : ''}:`);
const built = {};
for (const { dir, id } of folders) built[id] = await buildTool(dir, id);

await writeFile(join(generatedDir, 'tools.json'), JSON.stringify(built, null, 2) + '\n');

const headerLines = (headers) => Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`).join('\n');
const longCache = { 'Cache-Control': 'public, max-age=31536000, immutable' };
await writeFile(
  join(publicDir, '_headers'),
  [
    '# Generated by packages/tool-sdk/src/build.mjs. Do not edit by hand.',
    '# Each page also carries its own policy in a <meta> tag (docs/SECURITY-MODEL.md).',
    `/*\n${headerLines(SITE_HEADERS)}`,
    `/_tool/*\n${headerLines({ ...longCache, 'X-Robots-Tag': 'noindex' })}`,
    `/_engine/*\n${headerLines({ ...longCache, 'X-Robots-Tag': 'noindex' })}`,
    `/_ondemand/*\n${headerLines({ ...longCache, 'X-Robots-Tag': 'noindex' })}`,
    `/_astro/*\n${headerLines(longCache)}`,
    '# The licence texts (packages/tool-sdk/src/notices.mjs). They hold letters outside ASCII, such as ©.',
    `/licenses/*\n${headerLines({ 'Content-Type': 'text/plain; charset=utf-8' })}`,
    '# The offline worker (docs/SECURITY-MODEL.md#the-offline-copy). Where two rules set the same header, a host sends both values.',
    `${OFFLINE_WORKER_PATH}\n${headerLines(OFFLINE_WORKER_HEADERS)}`,
    '# The host\'s own free address stays out of search engines (docs/HOSTING.md). The real domain is not matched.',
    `https://:project.pages.dev/*\n${headerLines({ 'X-Robots-Tag': 'noindex' })}`,
    '',
  ].join('\n\n'),
);
console.log('Wrote apps/web/src/generated/tools.json and apps/web/public/_headers');
