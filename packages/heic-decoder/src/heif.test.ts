// SPDX-License-Identifier: AGPL-3.0-or-later
// What kind of picture a file is, read from its first bytes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { photoKind } from './heif.ts';

/** The start of a file whose "ftyp" box names these kinds: the main one first. */
function ftyp(main: string, ...others: string[]): Uint8Array {
  const size = 16 + others.length * 4;
  const out = new Uint8Array(size + 8);
  new DataView(out.buffer).setUint32(0, size);
  out.set(new TextEncoder().encode('ftyp' + main), 4);
  others.forEach((name, i) => out.set(new TextEncoder().encode(name), 16 + i * 4));
  return out;
}

test('a HEIC photo is known by any of the names phones and cameras write', () => {
  for (const main of ['heic', 'heix', 'hevc', 'heim', 'heis', 'hevm', 'hevs', 'hevx']) assert.equal(photoKind(ftyp(main, 'mif1')), 'heic', main);
  assert.equal(photoKind(ftyp('mif1', 'heic', 'miaf')), 'heic', 'the general name first, as some cameras write it');
  assert.equal(photoKind(ftyp('msf1', 'hevc')), 'heic');
  assert.equal(photoKind(ftyp('mif1')), 'heic', 'a HEIF picture that names no codec is given to the decoder to judge');
});

test('an AVIF picture is not taken for a HEIC photo, although it also says "mif1"', () => {
  assert.equal(photoKind(ftyp('avif', 'mif1', 'miaf')), 'avif');
  assert.equal(photoKind(ftyp('mif1', 'avif')), 'avif');
  assert.equal(photoKind(ftyp('avis', 'msf1')), 'avif');
});

test('a JPG and a PNG are known by their first bytes, whatever they are named', () => {
  assert.equal(photoKind(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, 0])), 'jpeg');
  assert.equal(photoKind(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'png');
});

test('anything else is unknown: a video, a text, an empty file, a file cut off inside its first box', () => {
  assert.equal(photoKind(ftyp('isom', 'mp42')), 'unknown');
  assert.equal(photoKind(ftyp('qt  ')), 'unknown');
  assert.equal(photoKind(new TextEncoder().encode('hello, this is a text file')), 'unknown');
  assert.equal(photoKind(new Uint8Array(0)), 'unknown');
  assert.equal(photoKind(ftyp('heic').slice(0, 11)), 'unknown');
});

test('names past the end of the first box are not read', () => {
  const bytes = new Uint8Array(40);
  bytes.set(ftyp('isom'), 0);
  bytes.set(new TextEncoder().encode('heic'), 24);
  assert.equal(photoKind(bytes), 'unknown');
});
