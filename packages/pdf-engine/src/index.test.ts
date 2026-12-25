// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { assemble, closeAll, closePdf, imagesToPdf, jpegTurn, loadEngine, openPdf, pageBox, pagePart, pageText, PART_LIMIT, renderPage, thumbnail } from './index.ts';
import { passwordPdf, picture, textPdf, withJpegOrientation } from './fixtures.ts';
import { crc32, zipStore } from './zip.ts';

let n = 0;
const id = () => `t${++n}`;
/** Opens bytes under a fresh id and returns the id. */
const opened = (bytes: Uint8Array, password?: string) => {
  const key = id();
  const info = openPdf(key, bytes, password);
  return { key, info };
};
const texts = (key: string, pages: number) => Array.from({ length: pages }, (_, i) => pageText(key, i));
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { code?: string }).code ?? 'threw-without-code';
  }
  return 'did-not-throw';
};

before(async () => {
  await loadEngine();
});

test('opens a PDF and counts its pages', async () => {
  const { key, info } = opened(await textPdf('ALPHA', 3));
  assert.deepEqual(info, { pages: 3, needsPassword: false, repaired: false });
  assert.deepEqual(texts(key, 3), ['ALPHA page 1', 'ALPHA page 2', 'ALPHA page 3']);
  assert.deepEqual(pageBox(key, 0), { width: 595, height: 842 });
});

test('refuses things that are not PDFs, with a clear reason', () => {
  assert.equal(code(() => openPdf(id(), new Uint8Array(0))), 'not-a-pdf');
  assert.equal(code(() => openPdf(id(), new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]))), 'not-a-pdf');
  assert.equal(code(() => openPdf(id(), new TextEncoder().encode('hello, this is a text file, not a PDF at all'))), 'not-a-pdf');
});

test('asks for a password, refuses a wrong one, opens with the right one', async () => {
  const bytes = await passwordPdf('SECRET', 2, 'open-sesame');
  assert.deepEqual(opened(bytes).info, { pages: 0, needsPassword: true, repaired: false });
  assert.equal(code(() => openPdf(id(), bytes, 'wrong')), 'wrong-password');
  const { key, info } = opened(bytes, 'open-sesame');
  assert.equal(info.pages, 2);
  assert.deepEqual(texts(key, 2), ['SECRET page 1', 'SECRET page 2']);
});

test('a damaged file is either repaired and flagged, or refused. Never silently accepted', async () => {
  const good = await textPdf('WHOLE', 3);
  const truncated = good.slice(0, good.length - Math.floor(good.length / 3));
  let outcome: string;
  try {
    const { info } = opened(truncated);
    outcome = info.repaired ? 'repaired' : 'accepted-silently';
  } catch (e) {
    outcome = (e as { code?: string }).code ?? 'threw';
  }
  assert.ok(outcome === 'repaired' || outcome === 'not-a-pdf', `got ${outcome}`);
});

test('merges files in the given order and keeps each page', async () => {
  const a = opened(await textPdf('ALPHA', 2)).key;
  const b = opened(await textPdf('BRAVO', 3, { size: [792, 612] })).key;
  const merged = assemble([
    { doc: a, page: 0 },
    { doc: a, page: 1 },
    { doc: b, page: 0 },
    { doc: b, page: 1 },
    { doc: b, page: 2 },
  ]);
  const { key, info } = opened(merged);
  assert.equal(info.pages, 5);
  assert.deepEqual(texts(key, 5), ['ALPHA page 1', 'ALPHA page 2', 'BRAVO page 1', 'BRAVO page 2', 'BRAVO page 3']);
  assert.deepEqual(pageBox(key, 0), { width: 595, height: 842 });
  assert.deepEqual(pageBox(key, 2), { width: 792, height: 612 });
});

test('reorders, drops and repeats pages', async () => {
  const a = opened(await textPdf('ALPHA', 4)).key;
  const out = assemble([{ doc: a, page: 3 }, { doc: a, page: 0 }, { doc: a, page: 0 }]);
  const { key, info } = opened(out);
  assert.equal(info.pages, 3);
  assert.deepEqual(texts(key, 3), ['ALPHA page 4', 'ALPHA page 1', 'ALPHA page 1']);
});

test('turns pages, adding to any turn the page already had', async () => {
  const plain = opened(await textPdf('PLAIN', 1)).key;
  const sideways = opened(await textPdf('SIDE', 1, { turn: 90 })).key;
  const out = assemble([
    { doc: plain, page: 0, turn: 90 },
    { doc: plain, page: 0, turn: 180 },
    { doc: sideways, page: 0, turn: 90 },
    { doc: sideways, page: 0, turn: 270 },
    { doc: plain, page: 0 },
  ]);
  const { key } = opened(out);
  // A page turned by 90 or 270 is seen as landscape.
  assert.deepEqual(pageBox(key, 0), { width: 842, height: 595 });
  assert.deepEqual(pageBox(key, 1), { width: 595, height: 842 });
  assert.deepEqual(pageBox(key, 2), { width: 595, height: 842 }); // 90 + 90 = 180
  assert.deepEqual(pageBox(key, 3), { width: 595, height: 842 }); // 90 + 270 = 360
  assert.deepEqual(pageBox(key, 4), { width: 595, height: 842 });
  assert.equal(pageText(key, 0), 'PLAIN page 1');
});

test('inserts blank pages', async () => {
  const a = opened(await textPdf('ALPHA', 1)).key;
  const out = assemble([{ doc: a, page: 0 }, { blank: true, width: 595, height: 842 }, { doc: a, page: 0 }]);
  const { key, info } = opened(out);
  assert.equal(info.pages, 3);
  assert.deepEqual(texts(key, 3), ['ALPHA page 1', '', 'ALPHA page 1']);
});

test('merging a password-protected file gives an unprotected result', async () => {
  const locked = opened(await passwordPdf('SECRET', 2, 'pw'), 'pw').key;
  const plain = opened(await textPdf('PLAIN', 1)).key;
  const out = assemble([{ doc: plain, page: 0 }, { doc: locked, page: 0 }, { doc: locked, page: 1 }]);
  const { key, info } = opened(out);
  assert.deepEqual(info, { pages: 3, needsPassword: false, repaired: false });
  assert.deepEqual(texts(key, 3), ['PLAIN page 1', 'SECRET page 1', 'SECRET page 2']);
});

test('does not copy a shared picture once per page', async () => {
  const m = await loadEngine();
  const jpeg = await picture(1200, 1600, 'jpeg', 7);
  const doc = new m.PDFDocument();
  const shared = doc.addObject({ XObject: { Im0: doc.addImage(new m.Image(jpeg)) } });
  for (let i = 0; i < 20; i++) doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, shared, 'q 595 0 0 842 0 0 cm /Im0 Do Q'));
  const source = doc.saveToBuffer('compress').asUint8Array().slice();
  doc.destroy();
  const key = opened(source).key;
  const out = assemble(Array.from({ length: 20 }, (_, page) => ({ doc: key, page })));
  assert.equal(opened(out).info.pages, 20);
  assert.ok(out.length < source.length * 1.5, `output ${out.length} bytes for a ${source.length}-byte source with one ${jpeg.length}-byte picture`);
});

test('refuses an empty selection and a page that does not exist', async () => {
  const a = opened(await textPdf('ALPHA', 1)).key;
  assert.equal(code(() => assemble([])), 'no-pages');
  assert.equal(code(() => assemble([{ doc: a, page: 5 }])), 'bad-page');
  assert.equal(code(() => assemble([{ doc: 'never-opened', page: 0 }])), 'missing-file');
});

test('draws a small JPEG preview of a page', async () => {
  const a = opened(await textPdf('ALPHA', 1)).key;
  const t = thumbnail(a, 0, 200);
  assert.deepEqual([t.bytes[0], t.bytes[1]], [0xff, 0xd8]);
  assert.ok(Math.abs(t.width - 200) <= 2, `width ${t.width}`);
  assert.ok(Math.abs(t.height - 283) <= 3, `height ${t.height}`);
});

test('draws one part of a page at a zoomed size, cut to the page and to a size phones can hold', async () => {
  const a = opened(await textPdf('ALPHA', 1)).key;
  // The page drawn 2000 dots wide: a 300 by 200 part from (100, 150).
  const part = pagePart(a, 0, 2000, 100, 150, 300, 200);
  assert.deepEqual([part.bytes[0], part.bytes[1]], [0xff, 0xd8]);
  assert.deepEqual([part.x, part.y, part.width, part.height], [100, 150, 300, 200]);
  // A part that reaches past the page's edge is cut at the edge.
  const edge = pagePart(a, 0, 2000, 1900, 2700, 500, 500);
  assert.equal(edge.x + edge.width, 2000);
  assert.ok(edge.y + edge.height <= 2831 && edge.y + edge.height >= 2829, `bottom ${edge.y + edge.height}`);
  // A huge part keeps its middle and stays within the limit.
  const huge = pagePart(a, 0, 6000, 0, 0, 6000, 8500);
  assert.ok(huge.width * huge.height <= PART_LIMIT, `${huge.width} x ${huge.height}`);
  assert.ok(huge.x > 0 && huge.y > 0);
});

test('draws a page as a picture at the asked resolution', async () => {
  const a = opened(await textPdf('ALPHA', 1, { size: [360, 720] })).key;
  const png = renderPage(a, 0, { dpi: 144, format: 'png', quality: 90 });
  assert.deepEqual([...png.bytes.subarray(1, 4)], [80, 78, 71]);
  assert.deepEqual([png.width, png.height], [720, 1440]);
  const jpg = renderPage(a, 0, { dpi: 72, format: 'jpeg', quality: 80 });
  assert.deepEqual([jpg.bytes[0], jpg.bytes[1], jpg.width, jpg.height], [0xff, 0xd8, 360, 720]);
});

test('turns pictures into a PDF, one per page', async () => {
  const out = imagesToPdf([await picture(600, 300, 'jpeg', 1), await picture(300, 600, 'png', 2)], { paper: 'image', margin: 0 });
  const { key, info } = opened(out);
  assert.equal(info.pages, 2);
  // The test pictures say they are 96 dots per inch, so 600 pixels is 450 points.
  assert.deepEqual(pageBox(key, 0), { width: 450, height: 225 });
  assert.deepEqual(pageBox(key, 1), { width: 225, height: 450 });
});

test('fits pictures on A4 paper, choosing portrait or landscape', async () => {
  const out = imagesToPdf([await picture(600, 300, 'jpeg', 3), await picture(300, 600, 'jpeg', 4)], { paper: 'a4', margin: 36 });
  const { key } = opened(out);
  assert.deepEqual(pageBox(key, 0), { width: 841.89, height: 595.28 });
  assert.deepEqual(pageBox(key, 1), { width: 595.28, height: 841.89 });
});

test('reads the turn a camera stored in a photo, and applies it', async () => {
  const plain = await picture(400, 200, 'jpeg', 5);
  assert.equal(jpegTurn(plain), 0);
  assert.equal(jpegTurn(withJpegOrientation(plain, 6)), 90);
  assert.equal(jpegTurn(withJpegOrientation(plain, 3)), 180);
  assert.equal(jpegTurn(withJpegOrientation(plain, 8)), 270);
  assert.equal(jpegTurn(await picture(10, 10, 'png')), 0);
  const { key } = opened(imagesToPdf([withJpegOrientation(plain, 6)], { paper: 'image', margin: 0 }));
  // 400 x 200 pixels at 96 dpi is 300 x 150 points. Turned by 90 degrees it is seen as 150 x 300.
  assert.deepEqual(pageBox(key, 0), { width: 150, height: 300 });
});

test('refuses a picture it cannot read', () => {
  assert.equal(code(() => imagesToPdf([new TextEncoder().encode('not a picture')], { paper: 'image', margin: 0 })), 'bad-image');
  assert.equal(code(() => imagesToPdf([], { paper: 'image', margin: 0 })), 'no-images');
});

test('frees files when asked', async () => {
  const a = opened(await textPdf('ALPHA', 1)).key;
  closePdf(a);
  assert.equal(code(() => thumbnail(a, 0, 100)), 'missing-file');
  closeAll();
});

test('writes a ZIP archive that lists every file with the right checksum', () => {
  const enc = new TextEncoder();
  const zip = zipStore([
    { name: 'one.txt', bytes: enc.encode('first file') },
    { name: 'తెలుగు.txt', bytes: enc.encode('second') },
    { name: 'one.txt', bytes: enc.encode('same name again') },
  ]);
  const view = new DataView(zip.buffer);
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), 3);
  let at = view.getUint32(end + 16, true);
  const names: string[] = [];
  for (let i = 0; i < 3; i++) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLength));
    names.push(name);
    assert.equal(view.getUint32(local, true), 0x04034b50);
    const data = zip.subarray(local + 30 + nameLength, local + 30 + nameLength + size);
    assert.equal(crc32(data), view.getUint32(at + 16, true), `checksum of ${name}`);
    at += 46 + nameLength;
  }
  assert.deepEqual(names, ['one.txt', 'తెలుగు.txt', 'one (2).txt']);
  assert.equal(crc32(enc.encode('123456789')), 0xcbf43926);
});
