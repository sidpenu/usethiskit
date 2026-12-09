// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeAll, loadEngine, openPdf, renderPage } from './index.ts';
import { textPdf } from './fixtures.ts';

const m = await loadEngine();

test('a page drawn with a turn comes out turned, clockwise', async () => {
  closeAll();
  openPdf('a', await textPdf('TURN', 1, { size: [400, 200] }));
  const options = { dpi: 72, format: 'png' as const, quality: 90 };
  const plain = renderPage('a', 0, options);
  assert.deepEqual([plain.width, plain.height], [400, 200]);
  const quarter = renderPage('a', 0, options, 90);
  assert.deepEqual([quarter.width, quarter.height], [200, 400]);
  const half = renderPage('a', 0, options, 180);
  assert.deepEqual([half.width, half.height], [400, 200]);
  // The words sit near the top left of the page. Turned a quarter clockwise they are near the top right.
  const dark = (bytes: Uint8Array, x0: number, y0: number, x1: number, y1: number) => {
    const pix = new m.Image(bytes).toPixmap();
    const px = pix.getPixels();
    const n = px.length / (pix.getWidth() * pix.getHeight());
    let count = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (px[(y * pix.getWidth() + x) * n] < 128) count++;
    return count;
  };
  assert.ok(dark(plain.bytes, 0, 0, 200, 100) > 50, 'the plain page has its words at the top left');
  assert.equal(dark(plain.bytes, 200, 100, 400, 200), 0);
  assert.ok(dark(quarter.bytes, 100, 0, 200, 200) > 50, 'turned clockwise, the words are at the top right');
  assert.equal(dark(quarter.bytes, 0, 200, 100, 400), 0);
  assert.ok(dark(half.bytes, 200, 100, 400, 200) > 50, 'turned upside down, the words are at the bottom right');
});
