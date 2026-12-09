// SPDX-License-Identifier: AGPL-3.0-or-later
// Compares PDF engines on the same awkward, synthetic files (docs/ARCHITECTURE.md#the-pdf-engine).
// Every output is checked by a third reader, pdf.js, which neither engine wrote.
//
//   cd experiments/pdf-engines && pnpm install --ignore-workspace && node run.mjs

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, PDFHexString, StandardFonts, degrees } from '@cantoo/pdf-lib';
import * as mupdf from 'mupdf';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, 'out');
await mkdir(out, { recursive: true });

// ---------------- synthetic fixtures ----------------
async function textPdf(label, pages, size = [595, 842], extra) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const page = doc.addPage(size);
    page.drawText(`${label} page ${i}`, { x: 50, y: size[1] - 80, size: 24, font });
  }
  if (extra) await extra(doc, font);
  return doc.save();
}
function noiseJpeg(seed, w = 900, h = 1270) {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false);
  const px = pix.getPixels();
  let s = seed * 2654435761 >>> 0;
  for (let i = 0; i < px.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; px[i] = 150 + (s >>> 26); }
  return pix.asJPEG(55);
}
const fx = {};
fx.plain = await textPdf('PLAIN', 3);
fx.landscape = await textPdf('LANDSCAPE', 2, [792, 612]);
fx.form = await textPdf('FORM', 1, [595, 842], async (doc) => {
  const field = doc.getForm().createTextField('fullname');
  field.setText('Ada Lovelace');
  field.addToPage(doc.getPage(0), { x: 50, y: 600, width: 220, height: 24 });
});
fx.bookmarks = await textPdf('BOOKMARK', 4, [595, 842], async (doc) => {
  const ctx = doc.context;
  const outline = ctx.nextRef();
  const item = ctx.nextRef();
  ctx.assign(item, ctx.obj({ Title: PDFHexString.fromText('Chapter One'), Parent: outline, Dest: [doc.getPage(1).ref, PDFName.of('Fit')] }));
  ctx.assign(outline, ctx.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 }));
  doc.catalog.set(PDFName.of('Outlines'), outline);
});
fx.rotated = await textPdf('ROTATED', 1, [595, 842], async (doc) => doc.getPage(0).setRotation(degrees(90)));
{
  const src = new mupdf.PDFDocument(fx.plain);
  fx.encryptedUser = src.saveToBuffer('encrypt=aes-256,user-password=secret,owner-password=owner').asUint8Array().slice();
  fx.encryptedOwner = new mupdf.PDFDocument(fx.plain).saveToBuffer('encrypt=aes-256,owner-password=owner').asUint8Array().slice();
}
fx.truncated = fx.plain.slice(0, fx.plain.length - 600);
fx.garbage = (() => { const b = fx.plain.slice(); for (let i = 300; i < 520; i++) b[i] = 0x58; return b; })();
fx.zero = new Uint8Array(0);
fx.notPdf = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
fx.scan = await (async () => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < 120; i++) {
    const img = await doc.embedJpg(noiseJpeg(i + 1));
    doc.addPage([595, 842]).drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
  }
  return doc.save();
})();
fx.manyPages = await textPdf('MANY', 1500);
for (const [k, v] of Object.entries(fx)) await writeFile(resolve(out, `fixture-${k}.pdf`), v);

// ---------------- independent reader ----------------
async function inspect(bytes, password) {
  const task = getDocument({ data: bytes.slice(), password, verbosity: VerbosityLevel.ERRORS, useSystemFonts: false });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const text = (await page.getTextContent()).items.map((t) => t.str).join(' ').trim();
    const [x0, y0, x1, y1] = page.view;
    pages.push({ text, w: Math.round(x1 - x0), h: Math.round(y1 - y0), rotate: page.rotate });
  }
  const outline = await doc.getOutline();
  const fields = await doc.getFieldObjects();
  await task.destroy();
  return { count: pages.length, pages, outline: outline ? outline.map((o) => o.title) : [], fields: fields ? Object.keys(fields) : [] };
}

// ---------------- engines ----------------
const engines = {
  'pdf-lib (@cantoo)': {
    async merge(files, passwords = {}) {
      const dst = await PDFDocument.create();
      for (const [i, bytes] of files.entries()) {
        const src = await PDFDocument.load(bytes, { password: passwords[i] });
        for (const p of await dst.copyPages(src, src.getPageIndices())) dst.addPage(p);
      }
      return dst.save();
    },
    async pick(bytes, order, rotations = {}) {
      const src = await PDFDocument.load(bytes);
      const dst = await PDFDocument.create();
      const copied = await dst.copyPages(src, order);
      copied.forEach((p, i) => { if (rotations[i]) p.setRotation(degrees((p.getRotation().angle + rotations[i]) % 360)); dst.addPage(p); });
      return dst.save();
    },
  },
  mupdf: {
    async merge(files, passwords = {}) {
      const dst = new mupdf.PDFDocument();
      for (const [i, bytes] of files.entries()) {
        const src = new mupdf.PDFDocument(bytes);
        if (src.needsPassword()) {
          if (passwords[i] === undefined) throw new Error('password required');
          if (!src.authenticatePassword(passwords[i])) throw new Error('wrong password');
        }
        const n = src.countPages();
        for (let p = 0; p < n; p++) dst.graftPage(-1, src, p);
        src.destroy();
      }
      const buf = dst.saveToBuffer('compress').asUint8Array().slice();
      dst.destroy();
      return buf;
    },
    async pick(bytes, order, rotations = {}) {
      const src = new mupdf.PDFDocument(bytes);
      const dst = new mupdf.PDFDocument();
      order.forEach((p, i) => {
        dst.graftPage(-1, src, p);
        if (rotations[i]) {
          const obj = dst.findPage(i);
          const cur = obj.get('Rotate').asNumber ? obj.get('Rotate').asNumber() : 0;
          obj.put('Rotate', ((cur || 0) + rotations[i]) % 360);
        }
      });
      const buf = dst.saveToBuffer('compress').asUint8Array().slice();
      src.destroy();
      dst.destroy();
      return buf;
    },
  },
};

// ---------------- tasks ----------------
const short = (e) => String((e && e.message) || e).split('\n')[0].slice(0, 110);
async function timed(fn) {
  if (global.gc) global.gc();
  const before = process.memoryUsage().rss;
  let peak = before;
  const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 20);
  const t0 = performance.now();
  try {
    const value = await fn();
    return { ok: true, value, ms: Math.round(performance.now() - t0), mb: Math.round((Math.max(peak, process.memoryUsage().rss) - before) / 1048576) };
  } catch (e) {
    return { ok: false, error: short(e), ms: Math.round(performance.now() - t0) };
  } finally {
    clearInterval(timer);
  }
}

const rows = [];
const add = (task, engine, result, detail = '') => { rows.push({ task, engine, result, detail }); console.log(`${engine.padEnd(18)} ${task.padEnd(46)} ${result}  ${detail}`); };

for (const [name, engine] of Object.entries(engines)) {
  // 1. ordinary merge of five different files
  {
    const r = await timed(() => engine.merge([fx.plain, fx.landscape, fx.form, fx.bookmarks, fx.rotated]));
    if (!r.ok) add('merge five ordinary files', name, 'FAIL', r.error);
    else {
      const info = await inspect(r.value);
      const texts = info.pages.map((p) => p.text.split(' ')[0]).join(',');
      const want = 'PLAIN,PLAIN,PLAIN,LANDSCAPE,LANDSCAPE,FORM,BOOKMARK,BOOKMARK,BOOKMARK,BOOKMARK,ROTATED';
      const sizesOk = info.pages[3].w === 792 && info.pages[0].w === 595;
      add('merge five ordinary files', name, info.count === 11 && texts === want && sizesOk ? 'pass' : 'FAIL', `${info.count} pages, ${Math.round(r.value.length / 1024)} KB, ${r.ms} ms`);
      add('  keeps page rotation', name, info.pages[10].rotate === 90 ? 'yes' : 'no');
      add('  keeps form field', name, info.fields.includes('fullname') ? 'yes' : 'no');
      add('  keeps bookmarks', name, info.outline.length ? 'yes' : 'no');
    }
  }
  // 2. password to open, no password given
  {
    const r = await timed(() => engine.merge([fx.plain, fx.encryptedUser]));
    add('password-protected file, no password', name, r.ok ? 'UNSAFE: produced a file' : 'refuses', r.ok ? `${(await inspect(r.value).catch(() => ({ count: '?' }))).count} pages` : r.error);
  }
  // 3. password to open, password given
  {
    const r = await timed(() => engine.merge([fx.plain, fx.encryptedUser], { 1: 'secret' }));
    if (!r.ok) add('password-protected file, right password', name, 'FAIL', r.error);
    else {
      const info = await inspect(r.value).catch((e) => ({ count: 0, err: short(e), pages: [] }));
      add('password-protected file, right password', name, info.count === 6 && info.pages[5].text.startsWith('PLAIN') ? 'pass' : 'FAIL', info.err || `${info.count} pages`);
    }
  }
  // 4. owner password only (opens freely, but marked restricted)
  {
    const r = await timed(() => engine.merge([fx.encryptedOwner]));
    if (!r.ok) add('restricted file (owner password only)', name, 'refuses', r.error);
    else {
      const info = await inspect(r.value).catch((e) => ({ count: 0, err: short(e), pages: [] }));
      add('restricted file (owner password only)', name, info.count === 3 && info.pages[0].text.startsWith('PLAIN') ? 'pass' : 'FAIL', info.err || `${info.count} pages`);
    }
  }
  // 5-8. broken input
  for (const [label, key] of [['truncated file', 'truncated'], ['file with a damaged middle', 'garbage'], ['zero-byte file', 'zero'], ['a PNG renamed to .pdf', 'notPdf']]) {
    const r = await timed(() => engine.merge([fx.plain, fx[key]]));
    if (!r.ok) add(label, name, 'refuses', r.error);
    else {
      const info = await inspect(r.value).catch((e) => ({ count: 0, err: short(e), pages: [] }));
      const recovered = info.count === 6 && info.pages.every((p) => p.text.startsWith('PLAIN'));
      add(label, name, recovered ? 'repairs' : info.count === 3 ? 'SILENT: drops the file' : 'BAD OUTPUT', info.err || `${info.count} pages`);
    }
  }
  // 9. large scanned files
  {
    const r = await timed(() => engine.merge([fx.scan, fx.scan]));
    if (!r.ok) add(`two scans of 120 pages (${Math.round(fx.scan.length / 1048576)} MB each)`, name, 'FAIL', r.error);
    else add(`two scans of 120 pages (${Math.round(fx.scan.length / 1048576)} MB each)`, name, (await inspect(r.value)).count === 240 ? 'pass' : 'FAIL', `${r.ms} ms, about ${r.mb} MB extra memory, output ${Math.round(r.value.length / 1048576)} MB`);
  }
  // 10. many pages
  {
    const r = await timed(() => engine.merge([fx.manyPages, fx.manyPages]));
    if (!r.ok) add('two files of 1,500 pages', name, 'FAIL', r.error);
    else add('two files of 1,500 pages', name, (await inspect(r.value)).count === 3000 ? 'pass' : 'FAIL', `${r.ms} ms, about ${r.mb} MB extra memory`);
  }
  // 11. page work: keep pages 3 and 1 in that order, turn the first by 90 degrees
  {
    const r = await timed(() => engine.pick(fx.plain, [2, 0], { 0: 90 }));
    if (!r.ok) add('reorder, drop and rotate pages', name, 'FAIL', r.error);
    else {
      const info = await inspect(r.value);
      const ok = info.count === 2 && info.pages[0].text === 'PLAIN page 3' && info.pages[1].text === 'PLAIN page 1' && info.pages[0].rotate === 90 && info.pages[1].rotate === 0;
      add('reorder, drop and rotate pages', name, ok ? 'pass' : 'FAIL', JSON.stringify(info.pages.map((p) => [p.text, p.rotate])));
    }
  }
}

// ---------------- report ----------------
const tasks = [...new Set(rows.map((r) => r.task))];
const names = Object.keys(engines);
let md = `# PDF engine comparison\n\nGenerated by \`node run.mjs\` on ${new Date().toISOString().slice(0, 10)} with Node ${process.version}. Do not edit by hand.\n\nEvery fixture is synthetic and is written to \`out/\`. Every result was checked with pdf.js, a third reader.\n\n| Task | ${names.join(' | ')} |\n|---|${names.map(() => '---').join('|')}|\n`;
for (const t of tasks) md += `| ${t.trim().startsWith('keeps') ? '&nbsp;&nbsp;' + t.trim() : t} | ${names.map((n) => { const r = rows.find((x) => x.task === t && x.engine === n); return r ? `${r.result}${r.detail ? ` (${r.detail.replace(/\|/g, '/')})` : ''}` : '-'; }).join(' | ')} |\n`;
await writeFile(resolve(here, 'RESULTS.md'), md);
console.log('\nwrote RESULTS.md');
