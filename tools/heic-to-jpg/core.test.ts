// SPDX-License-Identifier: AGPL-3.0-or-later
// HEIC to JPG's work, checked in Node with the real decoder: two small HEIC photos made for the tests
// (fixture.ts) are opened, and their size, their turn and their colours are read.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { ToolError } from '@usethiskit/tool-sdk/protocol';
import { decoderStarted, startDecoder } from '@usethiskit/heic-decoder';
import { photoKind } from '@usethiskit/heic-decoder/heif';
import { api, openPhoto } from './core.ts';
import { QUARTERS, turnedHeic, uprightHeic } from './fixture.ts';

// The decoder's WebAssembly file, found the way the build finds it: from the decoder package.
const decoderFile = createRequire(import.meta.resolve('@usethiskit/heic-decoder')).resolve('libheif-js/libheif-wasm/libheif.wasm');

/** The colour of one dot, as red, green and blue. */
const dot = (photo: { width: number; rgba: Uint8ClampedArray }, x: number, y: number) => [...photo.rgba.subarray((y * photo.width + x) * 4, (y * photo.width + x) * 4 + 3)];
const near = (got: number[], want: readonly number[], what: string) => {
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(got[i] - want[i]) <= 12, `${what}: got ${got.join(',')}, wanted about ${want.join(',')}`);
};
/** The four quarters of an opened photo are where the fixture drew them. */
function quartersUpright(photo: { width: number; height: number; rgba: Uint8ClampedArray }) {
  const { width: w, height: h } = photo;
  near(dot(photo, 5, 5), QUARTERS[0], 'top left is red');
  near(dot(photo, w - 6, 5), QUARTERS[1], 'top right is green');
  near(dot(photo, 5, h - 6), QUARTERS[2], 'bottom left is blue');
  near(dot(photo, w - 6, h - 6), QUARTERS[3], 'bottom right is white');
}
const problem = async (run: () => Promise<unknown>): Promise<ToolError> => {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof ToolError, `a plain sentence for the person, not ${String(error)}`);
    return error;
  }
  throw new assert.AssertionError({ message: 'the file was opened, and should not have been' });
};

test('before the decoder has started, a photo is turned away with a plain sentence', async () => {
  assert.equal(decoderStarted(), false);
  assert.equal((await problem(() => openPhoto(uprightHeic()))).code, 'engine-not-ready');
});

test('the fixtures are HEIC photos that carry a camera name and a place', () => {
  for (const bytes of [uprightHeic(), turnedHeic()]) {
    assert.equal(photoKind(bytes), 'heic');
    const text = Buffer.from(bytes).toString('latin1');
    assert.ok(text.includes('Exif'), 'has hidden details');
    assert.ok(text.includes('UseThisKit test camera'), 'names a camera');
  }
});

test('the decoder starts from its bytes and names its version', () => {
  const started = api.start({ wasm: readFileSync(decoderFile).buffer }, { progress() {} }) as { version: string };
  assert.match(started.version, /^1\.\d+\.\d+$/);
  assert.equal(decoderStarted(), true);
});

test('a photo stored upright opens at its full size, with its colours in place', async () => {
  const photo = await openPhoto(uprightHeic());
  assert.deepEqual([photo.width, photo.height], [64, 48]);
  assert.equal(photo.rgba.length, 64 * 48 * 4);
  quartersUpright(photo);
  // Every dot is solid: a photo has no see-through parts.
  for (let i = 3; i < photo.rgba.length; i += 4) assert.equal(photo.rgba[i], 255);
});

test('a photo stored on its side, as a phone held upright stores it, comes out upright', async () => {
  const photo = await openPhoto(turnedHeic());
  assert.deepEqual([photo.width, photo.height], [48, 64], 'tall, not wide');
  quartersUpright(photo);
});

test('only the dots come out: nothing of the hidden details is in what is handed back', async () => {
  const photo = await openPhoto(turnedHeic());
  assert.deepEqual(Object.keys(photo).sort(), ['height', 'rgba', 'width']);
});

test('many photos in a row open, each one right', async () => {
  for (let i = 0; i < 40; i++) {
    const photo = await openPhoto(i % 2 ? turnedHeic() : uprightHeic());
    assert.equal(photo.width, i % 2 ? 48 : 64);
  }
});

test('a JPG, a PNG, an AVIF and a text file named as HEIC are each turned away in plain words', async () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1]);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0]);
  const avif = new Uint8Array(32);
  avif.set([0, 0, 0, 28]);
  avif.set(new TextEncoder().encode('ftypavif'), 4);
  avif.set(new TextEncoder().encode('avifmif1miaf'), 16);
  const words = new TextEncoder().encode('This is a note, not a photo. It is long enough to be looked at.');
  assert.match((await problem(() => openPhoto(jpeg))).message, /already a JPG/);
  assert.match((await problem(() => openPhoto(png))).message, /PNG/);
  assert.match((await problem(() => openPhoto(avif))).message, /AVIF/);
  const other = await problem(() => openPhoto(words));
  assert.equal(other.code, 'not-heic');
  assert.equal((await problem(() => openPhoto(new Uint8Array(0)))).code, 'not-heic');
});

test('a HEIC photo cut short or damaged is turned away, and the next photo still opens', async () => {
  // The picture's own data ends before byte 800 of this file; the hidden details follow it.
  const whole = uprightHeic();
  for (const cut of [40, 200, 500, 600, 700]) {
    const error = await problem(() => openPhoto(whole.slice(0, cut)));
    assert.equal(error.code, 'unreadable', `cut at ${cut}`);
  }
  // Noise where the picture's data sits: the file still says it is a HEIC photo.
  const noisy = uprightHeic();
  for (let i = 700; i < noisy.length; i++) noisy[i] = (i * 73) & 0xff;
  try {
    const photo = await openPhoto(noisy);
    assert.equal(photo.width * photo.height * 4, photo.rgba.length);
  } catch (error) {
    assert.ok(error instanceof ToolError);
  }
  const photo = await openPhoto(uprightHeic());
  quartersUpright(photo);
});
