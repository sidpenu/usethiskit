// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadEngine } from '@usethiskit/pdf-engine';
import { picture } from '@usethiskit/pdf-engine/fixtures';
import { cleanPhoto, inspectPhoto } from './core.ts';
import { withPhotoDetails } from './fixture.ts';

const PHONE = { latitude: 12.9716, longitude: 77.5946, make: 'Acme', model: 'Acme Phone 9', taken: '2026:11:03 18:22:10', software: 'CameraApp 4.2', orientation: 6, thumbnail: true, xmp: true, comment: 'made up for a test', trailing: 500 };

const plain = await picture(320, 200, 'jpeg', 7);
const phone = withPhotoDetails(plain, PHONE);

/** The position of the first block that belongs to the picture itself (a quantisation table). */
function pictureStart(b: Uint8Array): number {
  for (let i = 2; i < b.length - 1; i++) if (b[i] === 0xff && b[i + 1] === 0xdb) return i;
  throw new Error('no picture data found');
}

/** Decodes a JPEG with the PDF engine and returns its pixels. */
async function pixels(bytes: Uint8Array): Promise<{ width: number; height: number; data: Uint8Array }> {
  const m = await loadEngine();
  const image = new m.Image(bytes);
  const pix = image.toPixmap();
  try {
    return { width: pix.getWidth(), height: pix.getHeight(), data: pix.getPixels().slice() };
  } finally {
    pix.destroy();
    image.destroy();
  }
}

test('a plain picture has nothing to remove and comes back unchanged', () => {
  assert.deepEqual(inspectPhoto(plain).findings, []);
  const result = cleanPhoto(plain);
  assert.deepEqual(result.found, []);
  assert.deepEqual(result.left, []);
  assert.deepEqual(result.bytes, plain);
});

test('finds the place, the time, the phone and the other hidden blocks', () => {
  const report = inspectPhoto(phone);
  const by = (kind: string) => report.findings.filter((f) => f.kind === kind);
  assert.equal(by('location')[0].detail, '12.9716° N, 77.5946° E');
  assert.equal(by('time')[0].detail, '2026-11-03 18:22');
  assert.equal(by('camera')[0].detail, 'Acme Phone 9');
  assert.equal(by('software')[0].detail, 'CameraApp 4.2');
  assert.equal(by('thumbnail').length, 1);
  assert.equal(by('editing').length, 1);
  assert.equal(by('comment').length, 1);
  assert.equal(by('extra').length, 1);
  assert.equal(report.orientation, 6);
});

test('south and west are reported as such', () => {
  const report = inspectPhoto(withPhotoDetails(plain, { latitude: -33.8688, longitude: -70.6693 }));
  assert.equal(report.findings[0].detail, '33.8688° S, 70.6693° W');
});

test('after cleaning, a second look finds nothing', () => {
  const result = cleanPhoto(phone);
  assert.equal(result.found.length, 8);
  assert.deepEqual(result.left, []);
  assert.deepEqual(inspectPhoto(result.bytes).findings, []);
});

test('none of the hidden text is left anywhere in the file', () => {
  const cleaned = Buffer.from(cleanPhoto(phone).bytes).toString('latin1');
  for (const secret of ['Acme', 'CameraApp', '2026:11:03', 'GPSLatitude', 'made up for a test', 'xmpmeta']) assert.ok(!cleaned.includes(secret), `"${secret}" is still in the cleaned file`);
  assert.ok(Buffer.from(phone).toString('latin1').includes('Acme Phone 9'), 'the test photo did hold the text to begin with');
});

test('the picture data is copied byte for byte', () => {
  const cleaned = cleanPhoto(phone).bytes;
  assert.deepEqual(cleaned.subarray(pictureStart(cleaned)), plain.subarray(pictureStart(plain)));
});

test('the cleaned photo decodes to exactly the same pixels', async () => {
  const before = await pixels(plain);
  const after = await pixels(cleanPhoto(phone).bytes);
  assert.equal(after.width, before.width);
  assert.equal(after.height, before.height);
  assert.deepEqual(after.data, before.data);
});

test('the way the photo is turned is kept, and nothing else', () => {
  const cleaned = cleanPhoto(phone).bytes;
  assert.equal(inspectPhoto(cleaned).orientation, 6);
  assert.equal(cleaned.length, plain.length + 36, 'only the 36-byte turn note was added to the plain picture');
  const upright = cleanPhoto(withPhotoDetails(plain, { ...PHONE, orientation: 1 })).bytes;
  assert.deepEqual(upright, plain);
});

test('cleaning twice changes nothing more', () => {
  const once = cleanPhoto(phone).bytes;
  assert.deepEqual(cleanPhoto(once).bytes, once);
});

test('the colour profile stays, because colours depend on it', () => {
  const profile = new Uint8Array(4 + 14 + 8);
  profile.set([0xff, 0xe2, 0x00, 24]);
  profile.set(Buffer.from('ICC_PROFILE\0\x01\x01', 'latin1'), 4);
  const withProfile = new Uint8Array(phone.length + profile.length);
  withProfile.set(phone.subarray(0, 2));
  withProfile.set(profile, 2);
  withProfile.set(phone.subarray(2), 2 + profile.length);
  const result = cleanPhoto(withProfile);
  assert.deepEqual(result.left, []);
  assert.ok(Buffer.from(result.bytes).toString('latin1').includes('ICC_PROFILE'));
});

test('files that are not JPEG photos are refused in plain words', () => {
  assert.throws(() => cleanPhoto(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])), /not a JPG photo/);
  assert.throws(() => cleanPhoto(new Uint8Array(0)), /not a JPG photo/);
});

test('a photo cut short in the middle of a block is left alone', () => {
  assert.throws(() => cleanPhoto(phone.subarray(0, 40)), /damaged or cut short/);
});

test('a photo with no end mark is still cleaned', () => {
  const noEnd = phone.subarray(0, phone.length - 502);
  const result = cleanPhoto(noEnd);
  assert.deepEqual(result.left, []);
});

test('hostile sizes inside the hidden details do not crash or hang', () => {
  for (let i = 0; i < 400; i++) {
    const broken = phone.slice();
    // Overwrite a few bytes inside the Exif block with a pattern that changes each round.
    for (let k = 0; k < 6; k++) broken[12 + ((i * 37 + k * 11) % 180)] = (i * 53 + k * 29) & 0xff;
    try {
      const result = cleanPhoto(broken);
      assert.deepEqual(result.left, [], `round ${i}: something was left`);
    } catch (error) {
      assert.match(String((error as Error).message), /damaged or cut short|not a JPG photo|did not keep the way it is turned/, `round ${i}`);
    }
  }
});
