// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNTRIES } from './countries.ts';
import { headGuide, MAX_COPIES, mmToDots, PAPER, photoDots, shapeOf, sheetLayout, withDpi } from './layout.ts';

const country = (id: string) => COUNTRIES.find((c) => c.id === id)!;
const in4x6 = PAPER;

test('every country has an official source, a date, a background and a size', () => {
  assert.ok(COUNTRIES.length >= 6);
  for (const c of COUNTRIES) {
    assert.match(c.source.url, /^https:\/\//, c.id);
    assert.equal(c.source.checked, '2026-12-07', c.id);
    assert.ok(c.background.length > 3, c.id);
    assert.ok(c.print || c.file, `${c.id} has a size`);
    if (c.head) assert.ok(c.head.min < c.head.max, `${c.id} head range`);
  }
  assert.deepEqual(new Set(COUNTRIES.map((c) => c.id)).size, COUNTRIES.length, 'ids are different');
});

test('a photo has the size in dots that its country asks for', () => {
  assert.equal(mmToDots(25.4), 600);
  assert.deepEqual(photoDots(country('uk')), { width: 827, height: 1063 });
  assert.deepEqual(photoDots(country('usa')), { width: 1200, height: 1200 });
  assert.deepEqual(photoDots(country('india')), { width: 630, height: 810 });
  assert.equal(shapeOf(country('japan')), 35 / 45);
  assert.equal(shapeOf(country('usa')), 1);
  assert.equal(shapeOf(country('india')), 630 / 810);
  // India's own booklet gives 4.5 by 3.5 cm printed, the same shape as its 630 by 810 dot file, so eight fit on a sheet.
  assert.deepEqual(country('india').print, { widthMm: 35, heightMm: 45 });
  assert.equal(35 / 45, 630 / 810);
  assert.equal(sheetLayout(PAPER, country('india').print!).copies.length, 8);
});

test('the head guide follows the head sizes the country gives', () => {
  const uk = headGuide(country('uk'))!;
  assert.ok(Math.abs((uk.chinMin - uk.top) * 45 - 29) < 1e-9);
  assert.ok(Math.abs((uk.chinMax - uk.top) * 45 - 34) < 1e-9);
  assert.ok(uk.top > 0 && uk.chinMax < 1);
  // Japan states the gap above the head: 4 mm.
  const japan = headGuide(country('japan'))!;
  assert.ok(Math.abs(japan.top * 45 - 4) < 1e-9);
  assert.ok(Math.abs(japan.chinMax * 45 - 40) < 1e-9);
  // India gives a share of the photo, not millimetres.
  const india = headGuide(country('india'))!;
  assert.ok(Math.abs(india.chinMin - india.top - 0.8) < 1e-9);
  assert.ok(india.chinMax <= 1);
  // Russia gives no head size, so there is no guide.
  assert.equal(headGuide(country('russia')), null);
  for (const c of COUNTRIES) {
    const g = headGuide(c);
    if (g) assert.ok(g.top >= 0 && g.chinMin < g.chinMax && g.chinMax <= 1, c.id);
  }
});

test('copies of a 35 by 45 mm photo fill a sheet of photo paper, turned when more fit', () => {
  const photo = { widthMm: 35, heightMm: 45 };
  const sheet = sheetLayout(in4x6, photo);
  // Upright, 2 across and 3 down make 6. On its side, 4 across and 2 down make 8.
  assert.equal(sheet.copies.length, 8);
  assert.deepEqual([sheet.widthMm, sheet.heightMm, sheet.columns, sheet.rows], [152.4, 101.6, 4, 2]);
  for (const c of sheet.copies) {
    assert.ok(c.x >= 2 - 1e-9 && c.y >= 2 - 1e-9, 'inside the margin');
    assert.ok(c.x + 35 <= 152.4 - 2 + 1e-9 && c.y + 45 <= 101.6 - 2 + 1e-9, 'inside the margin');
  }
  // Centred, with a 2 mm gap between neighbours.
  assert.ok(Math.abs(sheet.copies[0].x - 3.2) < 1e-9);
  assert.ok(Math.abs(sheet.copies[1].x - 40.2) < 1e-9);
  assert.ok(Math.abs(sheet.copies[0].y - 4.8) < 1e-9);
  assert.ok(Math.abs(sheet.copies[4].y - 51.8) < 1e-9);
});

test('2 by 2 inch photos fit six times on 4 by 6 inch paper only edge to edge, so they are laid that way', () => {
  const photo = { widthMm: 50.8, heightMm: 50.8 };
  // With a 2 mm gap and margin only one fits across, so only two would fit; edge to edge, two across and three down.
  const sheet = sheetLayout(in4x6, photo);
  assert.equal(sheet.copies.length, 6);
  assert.equal(sheet.edgeToEdge, true);
  assert.deepEqual([sheet.widthMm, sheet.heightMm, sheet.columns, sheet.rows], [101.6, 152.4, 2, 3]);
  assert.deepEqual(sheet.copies.map((c) => [c.x, Math.round(c.y * 10) / 10]), [[0, 0], [50.8, 0], [0, 50.8], [50.8, 50.8], [0, 101.6], [50.8, 101.6]]);
  // 35 by 45 mm photos fit eight with gaps, and no more edge to edge, so they keep their gaps.
  assert.equal(sheetLayout(in4x6, { widthMm: 35, heightMm: 45 }).edgeToEdge, false);
  assert.equal(sheetLayout(in4x6, { widthMm: 200, heightMm: 200 }).copies.length, 0, 'a photo larger than the paper does not fit');
});

test('the sheet is 4 by 6 inch paper and never holds more than eight copies', () => {
  assert.deepEqual([PAPER.widthMm, PAPER.heightMm], [101.6, 152.4]);
  assert.equal(MAX_COPIES, 8);
  // 20 by 25 mm photos would fit 6 across and 5 down on 4 by 6 inch paper: only eight are laid out, in whole rows, centred.
  const small = sheetLayout(in4x6, { widthMm: 20, heightMm: 25 });
  assert.equal(small.copies.length, 8);
  assert.deepEqual([small.columns, small.rows], [4, 2]);
  const left = small.copies[0].x;
  const right = small.widthMm - (small.copies[3].x + 20);
  assert.ok(Math.abs(left - right) < 1e-9, 'centred across');
  // A strip of tiny photos: one row of eight.
  assert.equal(sheetLayout(in4x6, { widthMm: 5, heightMm: 5 }).copies.length, 8);
});

test('the dots per inch are written into a JPG header', () => {
  const jfif = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9]);
  const out = withDpi(jfif, 600);
  assert.deepEqual([...out.subarray(13, 18)], [1, 0x02, 0x58, 0x02, 0x58]);
  assert.equal(jfif[13], 0, 'the original is not changed');
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
  assert.equal(withDpi(png, 600), png);
});
