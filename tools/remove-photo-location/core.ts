// SPDX-License-Identifier: AGPL-3.0-or-later
// Finds and removes what a JPEG photo says about itself: where and when it was
// taken, on which phone, and the other hidden blocks cameras and editors add.
//
// A JPEG is a row of blocks. The picture itself sits in a few of them and the
// rest is notes. This code copies the picture blocks byte for byte and leaves
// the notes out, so the picture is not decoded, changed or compressed again.
// The one note it writes back is "this picture is turned", because without it
// a photo taken with the phone upright would be shown lying on its side.
//
// No library. Written from the JPEG (ITU T.81) and Exif 2.3 descriptions.

import { ToolError } from '@usethiskit/tool-sdk/protocol';
import { msg, t } from '@usethiskit/tool-sdk/i18n';

/** One hidden thing found in a photo. */
export interface Finding {
  kind: 'location' | 'time' | 'camera' | 'software' | 'owner' | 'thumbnail' | 'notes' | 'editing' | 'caption' | 'comment' | 'extra';
  /** What it is, in plain words. */
  label: string;
  /** The value, when it can be shown. */
  detail: string;
}

export interface PhotoReport {
  findings: Finding[];
  /** How the camera says the picture is turned, 1 to 8. 1 is upright. */
  orientation: number;
}

export interface CleanResult {
  bytes: Uint8Array;
  /** What the photo held before. */
  found: Finding[];
  /** What a second look at the cleaned photo still finds. Empty when the cleaning worked. */
  left: Finding[];
  bytesBefore: number;
  bytesAfter: number;
}

const MAX_BYTES = 200 * 1024 * 1024;

const notJpeg = () => new ToolError('not-jpeg', t('This is not a JPG photo. This tool cleans JPG photos only.'));
const damaged = () => new ToolError('damaged', t('This photo is damaged or cut short, so it was left alone.'));

interface Segment {
  marker: number;
  /** Position of the 0xFF that starts the block. */
  start: number;
  /** Position just after the block. For the picture data this includes the data. */
  end: number;
  /** Position and length of the block's contents, after the two length bytes. Zero for blocks without contents. */
  dataStart: number;
  dataLength: number;
}

interface Layout {
  segments: Segment[];
  /** Position just after the end-of-picture mark, or the file length when there is none. */
  end: number;
  hasEnd: boolean;
}

/** Walks the blocks of a JPEG without decoding the picture. */
function layoutOf(b: Uint8Array): Layout {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) throw notJpeg();
  const segments: Segment[] = [{ marker: 0xd8, start: 0, end: 2, dataStart: 2, dataLength: 0 }];
  let pos = 2;
  while (pos < b.length) {
    if (b[pos] !== 0xff) throw damaged();
    // A block may be preceded by any number of 0xFF fill bytes.
    while (pos + 1 < b.length && b[pos + 1] === 0xff) pos++;
    if (pos + 1 >= b.length) throw damaged();
    const marker = b[pos + 1];
    if (marker === 0xd9) {
      segments.push({ marker, start: pos, end: pos + 2, dataStart: pos + 2, dataLength: 0 });
      return { segments, end: pos + 2, hasEnd: true };
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      segments.push({ marker, start: pos, end: pos + 2, dataStart: pos + 2, dataLength: 0 });
      pos += 2;
      continue;
    }
    if (marker === 0x00 || pos + 4 > b.length) throw damaged();
    const length = (b[pos + 2] << 8) | b[pos + 3];
    if (length < 2 || pos + 2 + length > b.length) throw damaged();
    let end = pos + 2 + length;
    if (marker === 0xda) {
      // Picture data follows, up to the next real block. Inside it, FF 00 is a plain FF byte and FF D0 to FF D7 are restart marks.
      while (end < b.length) {
        if (b[end] === 0xff && end + 1 < b.length) {
          const next = b[end + 1];
          if (next !== 0x00 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
        }
        end++;
      }
    }
    segments.push({ marker, start: pos, end, dataStart: pos + 4, dataLength: length - 2 });
    pos = end;
  }
  // No end-of-picture mark. Phones and browsers still show such files, so they are accepted.
  return { segments, end: b.length, hasEnd: false };
}

function startsWith(b: Uint8Array, at: number, length: number, text: string): boolean {
  if (length < text.length) return false;
  for (let i = 0; i < text.length; i++) if (b[at + i] !== text.charCodeAt(i)) return false;
  return true;
}

const isExif = (b: Uint8Array, s: Segment) => s.marker === 0xe1 && startsWith(b, s.dataStart, s.dataLength, 'Exif\0\0');
const isJfif = (b: Uint8Array, s: Segment) => s.marker === 0xe0 && startsWith(b, s.dataStart, s.dataLength, 'JFIF\0');
const isColourProfile = (b: Uint8Array, s: Segment) => s.marker === 0xe2 && startsWith(b, s.dataStart, s.dataLength, 'ICC_PROFILE\0');
const isAdobeColour = (b: Uint8Array, s: Segment) => s.marker === 0xee && startsWith(b, s.dataStart, s.dataLength, 'Adobe');
/** A JFIF block may carry a small copy of the picture after its 14 fixed bytes. */
const jfifHasThumbnail = (s: Segment) => s.dataLength > 14;

/** True for blocks that are notes about the picture and not part of it. */
function isNote(b: Uint8Array, s: Segment): boolean {
  if (s.marker === 0xfe) return true;
  if (s.marker < 0xe0 || s.marker > 0xef) return false;
  // Three kinds of note are needed to show the colours correctly. They stay.
  return !(isJfif(b, s) || isColourProfile(b, s) || isAdobeColour(b, s));
}

// ---------- reading Exif ----------

interface Tiff {
  b: Uint8Array;
  /** Where the TIFF data starts in `b`. Offsets inside it count from here. */
  base: number;
  length: number;
  little: boolean;
}

const u16 = (t: Tiff, at: number) => (t.little ? t.b[t.base + at] | (t.b[t.base + at + 1] << 8) : (t.b[t.base + at] << 8) | t.b[t.base + at + 1]);
const u32 = (t: Tiff, at: number) => (t.little ? (t.b[t.base + at] | (t.b[t.base + at + 1] << 8) | (t.b[t.base + at + 2] << 16) | (t.b[t.base + at + 3] << 24)) >>> 0 : ((t.b[t.base + at] << 24) | (t.b[t.base + at + 1] << 16) | (t.b[t.base + at + 2] << 8) | t.b[t.base + at + 3]) >>> 0);

interface Entry {
  type: number;
  count: number;
  /** Where the value is, counted from the start of the TIFF data. */
  at: number;
}

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

/** Reads one directory. Returns its entries by tag, and where the next directory is (0 when none). */
function directory(t: Tiff, at: number): { entries: Map<number, Entry>; next: number } {
  const entries = new Map<number, Entry>();
  if (at < 8 || at + 2 > t.length) return { entries, next: 0 };
  const count = u16(t, at);
  if (count > 1000 || at + 2 + count * 12 > t.length) return { entries, next: 0 };
  for (let i = 0; i < count; i++) {
    const e = at + 2 + i * 12;
    const type = u16(t, e + 2);
    const n = u32(t, e + 4);
    const size = (TYPE_SIZE[type] ?? 0) * n;
    if (!size) continue;
    const valueAt = size <= 4 ? e + 8 : u32(t, e + 8);
    if (valueAt + size > t.length) continue;
    entries.set(u16(t, e), { type, count: n, at: valueAt });
  }
  const nextAt = at + 2 + count * 12;
  return { entries, next: nextAt + 4 <= t.length ? u32(t, nextAt) : 0 };
}

function text(t: Tiff, e: Entry | undefined): string {
  if (!e || e.type !== 2) return '';
  let out = '';
  for (let i = 0; i < Math.min(e.count, 200); i++) {
    const c = t.b[t.base + e.at + i];
    if (c === 0) break;
    // Only plain printable characters. A file is not trusted to put anything else on the screen.
    out += c >= 32 && c < 127 ? String.fromCharCode(c) : ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

const whole = (t: Tiff, e: Entry | undefined): number | null => (!e ? null : e.type === 3 ? u16(t, e.at) : e.type === 4 ? u32(t, e.at) : null);

/** Three fractions (degrees, minutes, seconds) as one number of degrees. */
function degrees(t: Tiff, e: Entry | undefined): number | null {
  if (!e || e.type !== 5 || e.count < 1) return null;
  let total = 0;
  for (let i = 0; i < Math.min(3, e.count); i++) {
    const bottom = u32(t, e.at + i * 8 + 4);
    if (!bottom) return null;
    total += u32(t, e.at + i * 8) / bottom / 60 ** i;
  }
  return Number.isFinite(total) && total <= 180 ? total : null;
}

/** "2026:11:03 18:22:10" becomes "2026-11-03 18:22". */
const tidyDate = (raw: string) => (/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(5, 7)}-${raw.slice(8, 10)} ${raw.slice(11, 16)}` : raw);

function readExif(b: Uint8Array, s: Segment, findings: Finding[]): number {
  const startCount = findings.length;
  const t: Tiff = { b, base: s.dataStart + 6, length: s.dataLength - 6, little: false };
  if (t.length < 8) {
    findings.push({ kind: 'notes', label: msg('Camera notes'), detail: '' });
    return 1;
  }
  const order = String.fromCharCode(b[t.base], b[t.base + 1]);
  if (order !== 'II' && order !== 'MM') {
    findings.push({ kind: 'notes', label: msg('Camera notes'), detail: '' });
    return 1;
  }
  t.little = order === 'II';
  const first = directory(t, u32(t, 4));
  const main = first.entries;
  const orientationValue = whole(t, main.get(0x0112));
  const orientation = orientationValue !== null && orientationValue >= 1 && orientationValue <= 8 ? orientationValue : 1;

  const gpsAt = whole(t, main.get(0x8825));
  if (gpsAt) {
    const gps = directory(t, gpsAt).entries;
    const lat = degrees(t, gps.get(2));
    const lon = degrees(t, gps.get(4));
    const latRef = text(t, gps.get(1)).toUpperCase() === 'S' ? 'S' : 'N';
    const lonRef = text(t, gps.get(3)).toUpperCase() === 'W' ? 'W' : 'E';
    const detail = lat !== null && lon !== null ? `${lat.toFixed(4)}° ${latRef}, ${lon.toFixed(4)}° ${lonRef}` : '';
    findings.push({ kind: 'location', label: msg('Where it was taken'), detail });
  }

  const detailsAt = whole(t, main.get(0x8769));
  const details = detailsAt ? directory(t, detailsAt).entries : new Map<number, Entry>();
  const taken = text(t, details.get(0x9003)) || text(t, details.get(0x9004)) || text(t, main.get(0x0132));
  if (taken) findings.push({ kind: 'time', label: msg('When it was taken'), detail: tidyDate(taken) });

  const camera = [text(t, main.get(0x010f)), text(t, main.get(0x0110))].filter(Boolean);
  // Many makers repeat their name in the model: "Apple" and "Apple iPhone 15".
  const cameraName = camera.length === 2 && camera[1].toLowerCase().startsWith(camera[0].toLowerCase()) ? camera[1] : camera.join(' ');
  const lens = text(t, details.get(0xa434));
  if (cameraName || lens) findings.push({ kind: 'camera', label: msg('Phone or camera'), detail: [cameraName, lens].filter(Boolean).join(', ') });

  const software = text(t, main.get(0x0131));
  if (software) findings.push({ kind: 'software', label: msg('Software'), detail: software });

  const owner = [text(t, main.get(0x013b)), text(t, main.get(0x8298)), text(t, details.get(0xa430))].filter(Boolean);
  const serial = text(t, details.get(0xa431)) || text(t, details.get(0xa435));
  if (owner.length || serial) findings.push({ kind: 'owner', label: msg('Owner or serial number'), detail: [...new Set(owner), serial ? `serial ${serial}` : ''].filter(Boolean).join(', ') });

  const second = first.next ? directory(t, first.next).entries : new Map<number, Entry>();
  if (second.has(0x0201) || second.has(0x0111)) findings.push({ kind: 'thumbnail', label: msg('A small hidden copy of the picture'), detail: msg('It can still show what was cropped out') });

  if (details.has(0x927c)) findings.push({ kind: 'notes', label: msg("The camera's own notes"), detail: '' });

  // Exif that holds nothing named above is still a block of details about the photo.
  if (findings.length === startCount && ([...main.keys()].some((tag) => tag !== 0x0112) || details.size)) findings.push({ kind: 'notes', label: msg('Camera settings'), detail: '' });
  return orientation;
}

/** Says what a JPEG holds besides the picture. */
export function inspectPhoto(bytes: Uint8Array): PhotoReport {
  const layout = layoutOf(bytes);
  const findings: Finding[] = [];
  let orientation = 1;
  let seenExif = false;
  let other = 0;
  const once = (kind: Finding['kind'], label: string, detail = '') => {
    if (!findings.some((f) => f.kind === kind && f.label === label)) findings.push({ kind, label, detail });
  };
  for (const s of layout.segments) {
    if (isJfif(bytes, s)) {
      if (jfifHasThumbnail(s)) once('thumbnail', msg('A small hidden copy of the picture'), msg('It can still show what was cropped out'));
      continue;
    }
    if (!isNote(bytes, s)) continue;
    if (isExif(bytes, s)) {
      if (!seenExif) orientation = readExif(bytes, s, findings);
      seenExif = true;
    } else if (s.marker === 0xe1 && (startsWith(bytes, s.dataStart, s.dataLength, 'http://ns.adobe.com/xap/1.0/\0') || startsWith(bytes, s.dataStart, s.dataLength, 'http://ns.adobe.com/xmp/extension/\0'))) once('editing', msg('Editing history and tags'), msg('These can repeat the place and the time'));
    else if (s.marker === 0xed) once('caption', msg('Caption, keywords and credits'));
    else if (s.marker === 0xfe) once('comment', msg('A text comment'));
    else if (s.marker === 0xe2 && startsWith(bytes, s.dataStart, s.dataLength, 'MPF\0')) once('extra', msg('Extra pictures stored in the file'));
    else if (s.marker === 0xe0) once('thumbnail', msg('A small hidden copy of the picture'), msg('It can still show what was cropped out'));
    else other++;
  }
  if (other) findings.push({ kind: 'notes', label: other === 1 ? msg('One more hidden block') : `${other} more hidden blocks`, detail: '' });
  const trailing = bytes.length - layout.end;
  if (trailing > 0) findings.push({ kind: 'extra', label: msg('Data after the end of the picture'), detail: trailing > 100_000 ? msg('Often a short video or a second picture') : '' });
  return { findings, orientation };
}

/** The one note that is written back: how the picture is turned. */
function orientationBlock(orientation: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xe1, 0x00, 0x22,
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
}

/** A JFIF block with its small copy of the picture taken out. */
function plainJfif(b: Uint8Array, s: Segment): Uint8Array {
  const out = new Uint8Array(18);
  out.set(b.subarray(s.start, s.start + 18));
  out[2] = 0x00;
  out[3] = 0x10;
  out[16] = 0;
  out[17] = 0;
  return out;
}

/** Returns the same picture without its notes. The picture data is copied, not compressed again. */
export function cleanPhoto(bytes: Uint8Array): CleanResult {
  if (bytes.length > MAX_BYTES) throw new ToolError('too-large', t('This photo is larger than 200 MB, which is more than this tool takes.'));
  const layout = layoutOf(bytes);
  const before = inspectPhoto(bytes);
  const parts: Uint8Array[] = [];
  let turnWritten = before.orientation === 1;
  const writeTurn = () => {
    if (!turnWritten) parts.push(orientationBlock(before.orientation));
    turnWritten = true;
  };
  layout.segments.forEach((s, index) => {
    if (isJfif(bytes, s)) {
      parts.push(jfifHasThumbnail(s) ? plainJfif(bytes, s) : bytes.subarray(s.start, s.end));
      // The turn note goes straight after the JFIF block, where readers expect it.
      if (index === 1) writeTurn();
      return;
    }
    if (isNote(bytes, s)) return;
    // No JFIF block at the front: the turn note goes straight after the start mark.
    if (index >= 1) writeTurn();
    parts.push(bytes.subarray(s.start, s.end));
  });
  let size = 0;
  for (const p of parts) size += p.length;
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  const after = inspectPhoto(out);
  if (after.orientation !== before.orientation) throw new ToolError('unexpected', t('The cleaned photo did not keep the way it is turned, so it was not saved.'));
  return { bytes: out, found: before.findings, left: after.findings, bytesBefore: bytes.length, bytesAfter: out.length };
}

export const api = {
  inspect: (args: { bytes: Uint8Array }) => inspectPhoto(args.bytes),
  clean: (args: { bytes: Uint8Array }) => cleanPhoto(args.bytes),
};
