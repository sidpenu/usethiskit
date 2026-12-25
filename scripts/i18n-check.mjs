// SPDX-License-Identifier: AGPL-3.0-or-later
// Lists what is missing or out of date in each language (docs/ARCHITECTURE.md#languages).
//
//   node scripts/i18n-check.mjs              a count per language and per file
//   node scripts/i18n-check.mjs --list       every missing and stale string
//   node scripts/i18n-check.mjs --todo es    the missing strings of one language, as JSON to fill in
//   node scripts/i18n-check.mjs --strict     fails when a built language has anything missing
//
// Every string is keyed by its English text, so a changed English sentence shows up twice:
// once as missing (the new text) and once as stale (the old translation, no longer used).
// What it reads:
//   t('…') and msg('…')        a string, in .ts and .astro files
//   plural(n, 'page', …)       a plural, keyed by the English singular
//   tools/<id>/manifest.ts     the six page fields of each finished tool
//   tools/<id>/content.md      the page text; a translation records its fingerprint as `source:`

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { languages } = await import(pathToFileURL(join(root, 'apps/web/src/languages.ts')).href);
const PAGE_FIELDS = ['name', 'blurb', 'title', 'description', 'heading', 'lead'];

const args = process.argv.slice(2);
const list = args.includes('--list');
const strict = args.includes('--strict');
const todo = args.includes('--todo') ? args[args.indexOf('--todo') + 1] : null;

function filesIn(dir, test) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === 'node_modules' || name === 'generated') continue;
    if (statSync(path).isDirectory()) out.push(...filesIn(path, test));
    else if (test(name)) out.push(path);
  }
  return out;
}

/** Reads a quoted literal starting at `at`. Returns its text and where it ends, or null. */
function literal(src, at) {
  const quote = src[at];
  if (quote !== "'" && quote !== '"') return null;
  let text = '';
  for (let i = at + 1; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') {
      const next = src[i + 1];
      const hex = next === 'u' ? /^[0-9a-fA-F]{4}/.exec(src.slice(i + 2, i + 6)) : null;
      if (hex) {
        text += String.fromCharCode(parseInt(hex[0], 16));
        i += 5;
        continue;
      }
      text += next === 'n' ? '\n' : next;
      i++;
    } else if (c === quote) return { text, end: i + 1 };
    else text += c;
  }
  return null;
}

/** The text of a call's arguments, from the opening parenthesis to its partner. */
function callBody(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') {
      const close = src.indexOf(c, i + 1);
      i = close < 0 ? src.length : close;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return src.slice(open + 1, i);
  }
  return '';
}

/** Splits a call's arguments at the commas that are not inside brackets or quotes. */
function topLevel(body) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "'" || c === '"' || c === '`') {
      const close = body.indexOf(c, i + 1);
      i = close < 0 ? body.length : close;
    } else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ',' && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts;
}

/** The strings and plurals a source file asks to have translated. */
export function extract(src) {
  const strings = new Set();
  const plurals = new Set();
  for (const match of src.matchAll(/(?<![\w.$])(t|msg)\(\s*/g)) {
    const found = literal(src, match.index + match[0].length);
    if (found && found.text) strings.add(found.text);
  }
  for (const match of src.matchAll(/(?<![\w.$])plural\(/g)) {
    const second = topLevel(callBody(src, match.index + match[0].length - 1))[1] ?? '';
    for (const word of second.matchAll(/'([^']+)'|"([^"]+)"/g)) plurals.add(word[1] ?? word[2]);
  }
  return { strings, plurals };
}

const read = (file) => readFileSync(file, 'utf8');
const readJson = (file) => (existsSync(file) ? JSON.parse(read(file)) : {});
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const tags = (text) => [...text.matchAll(/<\/?([a-z]+)/g)].map((m) => m[0]).sort().join(',');
export const fingerprint = (text) => createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf8').digest('hex').slice(0, 12);

/** One dictionary file and the code it serves. */
async function areas() {
  const out = [];
  const isCode = (name) => /\.(ts|astro)$/.test(name) && !name.endsWith('.test.ts') && !name.endsWith('.d.ts');
  const collect = (files) => {
    const strings = new Set();
    const plurals = new Set();
    for (const file of files) {
      const found = extract(read(file));
      found.strings.forEach((s) => strings.add(s));
      found.plurals.forEach((p) => plurals.add(p));
    }
    return { strings, plurals };
  };
  out.push({ name: 'site', dir: join(root, 'apps/web/src/i18n'), ...collect(filesIn(join(root, 'apps/web/src'), isCode)) });
  out.push({ name: 'tool-sdk', dir: join(root, 'packages/tool-sdk/i18n'), ...collect(filesIn(join(root, 'packages/tool-sdk/src'), isCode)) });
  out.push({ name: 'pdf-engine', dir: join(root, 'packages/pdf-engine/i18n'), ...collect(filesIn(join(root, 'packages/pdf-engine/src'), isCode)) });
  out.push({ name: 'face-finder', dir: join(root, 'packages/face-finder/i18n'), ...collect(filesIn(join(root, 'packages/face-finder/src'), isCode)) });
  out.push({ name: 'heic-decoder', dir: join(root, 'packages/heic-decoder/i18n'), ...collect(filesIn(join(root, 'packages/heic-decoder/src'), isCode)) });
  for (const id of readdirSync(join(root, 'tools')).sort()) {
    const dir = join(root, 'tools', id);
    if (!existsSync(join(dir, 'manifest.ts'))) continue;
    const found = collect(filesIn(dir, (name) => isCode(name) && name !== 'manifest.ts'));
    const { default: manifest } = await import(pathToFileURL(join(dir, 'manifest.ts')).href);
    if (manifest.status !== 'ready') continue;
    for (const field of PAGE_FIELDS) found.strings.add(manifest[field]);
    out.push({ name: `tools/${id}`, dir: join(dir, 'i18n'), content: join(dir, 'content.md'), ...found });
  }
  return out;
}

const report = [];
const everywhere = new Set();
const everywherePlural = new Set();
let failed = false;
const all = await areas();
for (const area of all) {
  if (area.name === 'site') continue;
  for (const s of area.strings) everywhere.add(s);
  for (const p of area.plurals) everywherePlural.add(p);
}
for (const language of languages.filter((l) => l.code !== 'en')) {
  const lines = [];
  let missing = 0;
  let stale = 0;
  let wrong = 0;
  const todoOut = {};
  for (const area of all) {
    const file = join(area.dir, `${language.code}.json`);
    const dict = readJson(file);
    const strings = dict.strings ?? {};
    const plurals = dict.plurals ?? {};
    // A tool's frame also gets the shared screens' words, and the PDF engine's frame gets the tool SDK's
    // (packages/tool-sdk/src/build.mjs). A string translated there counts as translated here.
    const shared = area.name.startsWith('tools/') ? ['tool-sdk', 'pdf-engine', 'face-finder', 'heic-decoder'] : area.name === 'pdf-engine' ? ['tool-sdk'] : [];
    const inherited = { strings: {}, plurals: {} };
    for (const name of shared) {
      const d = readJson(join(all.find((a) => a.name === name).dir, `${language.code}.json`));
      Object.assign(inherited.strings, d.strings ?? {});
      Object.assign(inherited.plurals, d.plurals ?? {});
    }
    const from = (key) => (typeof strings[key] === 'string' && strings[key]) || inherited.strings?.[key];
    const fromPlural = (key) => plurals[key]?.other || inherited.plurals?.[key]?.other;
    const lost = [...area.strings].filter((s) => !from(s));
    const lostPlurals = [...area.plurals].filter((p) => !fromPlural(p));
    // The tool SDK's file may also hold phrases many tools share; the build gives them to every tool.
    const old = Object.keys(strings).filter((s) => !area.strings.has(s) && !(area.name === 'tool-sdk' && everywhere.has(s)));
    const oldPlurals = Object.keys(plurals).filter((p) => !area.plurals.has(p) && !(area.name === 'tool-sdk' && everywherePlural.has(p)));
    const bad = Object.entries(strings).filter(([en, tr]) => area.strings.has(en) && tr && (placeholders(en) !== placeholders(tr) || tags(en) !== tags(tr)));
    let page = '';
    if (area.content) {
      const own = join(dirname(area.content), `content.${language.code}.md`);
      if (existsSync(own)) {
        const source = /^source:\s*([0-9a-f]+)\s*$/m.exec(read(own))?.[1];
        if (source !== fingerprint(read(area.content))) {
          page = `page text made from an older English page (now source: ${fingerprint(read(area.content))})`;
          stale++;
        }
      } else if (existsSync(file)) {
        page = `no page text (source: ${fingerprint(read(area.content))})`;
        missing++;
      }
    }
    // A tool nobody has started on is one line, not every string it has.
    const started = !area.content || existsSync(file) || existsSync(join(dirname(area.content), `content.${language.code}.md`));
    missing += lost.length + lostPlurals.length;
    stale += old.length + oldPlurals.length;
    wrong += bad.length;
    if (lost.length || lostPlurals.length) todoOut[relative(root, file).split('\\').join('/')] = { strings: Object.fromEntries(lost.map((s) => [s, ''])), plurals: Object.fromEntries(lostPlurals.map((p) => [p, { one: '', other: '' }])) };
    if (!(lost.length || lostPlurals.length || old.length || oldPlurals.length || bad.length || page)) continue;
    const parts = [];
    if (lost.length + lostPlurals.length) parts.push(`${lost.length + lostPlurals.length} missing`);
    if (old.length + oldPlurals.length) parts.push(`${old.length + oldPlurals.length} stale`);
    if (bad.length) parts.push(`${bad.length} with different {places} or markup`);
    if (page) parts.push(page);
    lines.push(`    ${area.name.padEnd(30)} ${started ? parts.join(', ') : 'not started'}`);
    if (list && started) {
      for (const s of lost) lines.push(`        missing: ${s}`);
      for (const p of lostPlurals) lines.push(`        missing plural: ${p}`);
      for (const s of [...old, ...oldPlurals]) lines.push(`        stale:   ${s}`);
      for (const [en] of bad) lines.push(`        check:   ${en}`);
    }
  }
  if (todo === language.code) console.log(JSON.stringify(todoOut, null, 2));
  report.push(`  ${language.code} ${language.english.padEnd(9)} ${language.built ? 'built' : 'not built'}${language.checked ? ', checked' : ''}: ${missing} missing, ${stale} stale, ${wrong} to check`);
  // A language that is not built yet gets its one line; its details would only repeat what is missing.
  if (language.built) report.push(...lines);
  if (strict && language.built && (missing || wrong)) failed = true;
}
if (!todo) {
  console.log('Translations (docs/ARCHITECTURE.md#languages). What is missing is shown in English.');
  console.log(report.join('\n'));
}
if (failed) process.exit(1);
