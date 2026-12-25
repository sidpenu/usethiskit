// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads the first few bytes of a file to say what kind of picture it is, before the decoder is asked.
// Our own code, no library: a HEIC photo starts with a short "ftyp" box that names its kind.

export type PhotoKind = 'heic' | 'avif' | 'jpeg' | 'png' | 'unknown';

/** The names a HEIC or HEIF photo gives itself. "mif1" and "msf1" are the general HEIF names some cameras write. */
const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'msf1'];
const AVIF_BRANDS = ['avif', 'avis'];

const word = (bytes: Uint8Array, at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

/**
 * What a file is, read from its first bytes and never from its name: a photo renamed to ".heic" is still
 * what it was. An AVIF picture names "mif1" as well, so it is looked for first.
 */
export function photoKind(bytes: Uint8Array): PhotoKind {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 8 && bytes[0] === 0x89 && word(bytes, 1) === 'PNG\r') return 'png';
  if (bytes.length < 16 || word(bytes, 4) !== 'ftyp') return 'unknown';
  const size = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  const end = Math.min(bytes.length, Math.max(16, size), 512);
  // The main name, then (after four bytes of version) every other name the file answers to.
  const brands = [word(bytes, 8)];
  for (let at = 16; at + 4 <= end; at += 4) brands.push(word(bytes, at));
  if (brands.some((b) => AVIF_BRANDS.includes(b))) return 'avif';
  if (brands.some((b) => HEIC_BRANDS.includes(b))) return 'heic';
  return 'unknown';
}
