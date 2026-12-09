// SPDX-License-Identifier: AGPL-3.0-or-later
// Test help only: gives a JPEG the hidden details a phone would add. The values are made up.

export interface PhotoDetails {
  /** Degrees north and east. Negative for south and west. */
  latitude?: number;
  longitude?: number;
  make?: string;
  model?: string;
  taken?: string;
  software?: string;
  orientation?: number;
  /** Adds a small hidden copy of the picture. */
  thumbnail?: boolean;
  /** Adds an editing-history block. */
  xmp?: boolean;
  /** Adds a text comment. */
  comment?: string;
  /** Adds bytes after the end of the picture, as phones do for a short video. */
  trailing?: number;
}

type Value = { type: 2; text: string } | { type: 3; numbers: number[] } | { type: 4; numbers: number[] } | { type: 5; fractions: [number, number][] };
type Field = [tag: number, value: Value];

const sizeOf = (v: Value) => (v.type === 2 ? v.text.length + 1 : v.type === 3 ? v.numbers.length * 2 : v.type === 4 ? v.numbers.length * 4 : v.fractions.length * 8);
const countOf = (v: Value) => (v.type === 2 ? v.text.length + 1 : v.type === 3 || v.type === 4 ? v.numbers.length : v.fractions.length);
const even = (n: number) => n + (n % 2);
const directorySize = (fields: Field[]) => 2 + fields.length * 12 + 4 + fields.reduce((sum, [, v]) => sum + (sizeOf(v) > 4 ? even(sizeOf(v)) : 0), 0);

function valueBytes(v: Value): Uint8Array {
  const out = new Uint8Array(sizeOf(v));
  const view = new DataView(out.buffer);
  if (v.type === 2) for (let i = 0; i < v.text.length; i++) out[i] = v.text.charCodeAt(i);
  else if (v.type === 3) v.numbers.forEach((n, i) => view.setUint16(i * 2, n));
  else if (v.type === 4) v.numbers.forEach((n, i) => view.setUint32(i * 4, n));
  else v.fractions.forEach(([top, bottom], i) => { view.setUint32(i * 8, top); view.setUint32(i * 8 + 4, bottom); });
  return out;
}

/** Writes one directory at `at` (counted from the start of the TIFF data), big-endian. */
function writeDirectory(out: Uint8Array, at: number, fields: Field[], next: number): void {
  const view = new DataView(out.buffer);
  const sorted = [...fields].sort((a, b) => a[0] - b[0]);
  view.setUint16(at, sorted.length);
  let data = at + 2 + sorted.length * 12 + 4;
  sorted.forEach(([tag, v], i) => {
    const e = at + 2 + i * 12;
    view.setUint16(e, tag);
    view.setUint16(e + 2, v.type);
    view.setUint32(e + 4, countOf(v));
    const bytes = valueBytes(v);
    if (bytes.length <= 4) out.set(bytes, e + 8);
    else {
      view.setUint32(e + 8, data);
      out.set(bytes, data);
      data += even(bytes.length);
    }
  });
  view.setUint32(at + 2 + sorted.length * 12, next);
}

const dms = (value: number): [number, number][] => {
  const v = Math.abs(value);
  const d = Math.floor(v);
  const m = Math.floor((v - d) * 60);
  const s = Math.round(((v - d) * 60 - m) * 60 * 100);
  return [[d, 1], [m, 1], [s, 100]];
};

function block(marker: number, contents: Uint8Array): Uint8Array {
  const out = new Uint8Array(contents.length + 4);
  out[0] = 0xff;
  out[1] = marker;
  out[2] = (contents.length + 2) >> 8;
  out[3] = (contents.length + 2) & 0xff;
  out.set(contents, 4);
  return out;
}

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

/** Returns the JPEG with an Exif block (and the other blocks asked for) placed after its start mark. */
export function withPhotoDetails(jpeg: Uint8Array, details: PhotoDetails): Uint8Array {
  const main: Field[] = [];
  if (details.make) main.push([0x010f, { type: 2, text: details.make }]);
  if (details.model) main.push([0x0110, { type: 2, text: details.model }]);
  if (details.orientation) main.push([0x0112, { type: 3, numbers: [details.orientation] }]);
  if (details.software) main.push([0x0131, { type: 2, text: details.software }]);
  const more: Field[] = details.taken ? [[0x9003, { type: 2, text: details.taken }]] : [];
  const gps: Field[] = [];
  if (details.latitude !== undefined && details.longitude !== undefined) {
    gps.push([1, { type: 2, text: details.latitude < 0 ? 'S' : 'N' }], [2, { type: 5, fractions: dms(details.latitude) }]);
    gps.push([3, { type: 2, text: details.longitude < 0 ? 'W' : 'E' }], [4, { type: 5, fractions: dms(details.longitude) }]);
  }
  const small = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  const second: Field[] = details.thumbnail ? [[0x0201, { type: 4, numbers: [0] }], [0x0202, { type: 4, numbers: [small.length] }]] : [];

  // Pointers are added with a placeholder first, so that the sizes are final before the positions are worked out.
  if (more.length) main.push([0x8769, { type: 4, numbers: [0] }]);
  if (gps.length) main.push([0x8825, { type: 4, numbers: [0] }]);
  const mainAt = 8;
  const moreAt = mainAt + directorySize(main);
  const gpsAt = moreAt + (more.length ? directorySize(more) : 0);
  const secondAt = gpsAt + (gps.length ? directorySize(gps) : 0);
  const smallAt = secondAt + (second.length ? directorySize(second) : 0);
  const total = smallAt + (second.length ? small.length : 0);
  for (const field of main) {
    if (field[0] === 0x8769) field[1] = { type: 4, numbers: [moreAt] };
    if (field[0] === 0x8825) field[1] = { type: 4, numbers: [gpsAt] };
  }
  if (second.length) second[0][1] = { type: 4, numbers: [smallAt] };

  const tiff = new Uint8Array(total);
  tiff.set([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]);
  writeDirectory(tiff, mainAt, main, second.length ? secondAt : 0);
  if (more.length) writeDirectory(tiff, moreAt, more, 0);
  if (gps.length) writeDirectory(tiff, gpsAt, gps, 0);
  if (second.length) {
    writeDirectory(tiff, secondAt, second, 0);
    tiff.set(small, smallAt);
  }
  const exif = new Uint8Array(6 + tiff.length);
  exif.set(ascii('Exif\0\0'));
  exif.set(tiff, 6);

  const added: Uint8Array[] = [block(0xe1, exif)];
  if (details.xmp) added.push(block(0xe1, ascii('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><exif:GPSLatitude>12,58.3N</exif:GPSLatitude></x:xmpmeta>')));
  if (details.comment) added.push(block(0xfe, ascii(details.comment)));
  const trailing = new Uint8Array(details.trailing ?? 0).fill(0x55);

  const size = jpeg.length + added.reduce((sum, a) => sum + a.length, 0) + trailing.length;
  const out = new Uint8Array(size);
  out.set(jpeg.subarray(0, 2), 0);
  let at = 2;
  for (const a of added) {
    out.set(a, at);
    at += a.length;
  }
  out.set(jpeg.subarray(2), at);
  out.set(trailing, at + jpeg.length - 2);
  return out;
}
