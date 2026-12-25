// SPDX-License-Identifier: AGPL-3.0-or-later
// Makes the files the browser tests feed into the tools. Every file is
// synthetic: no real document is used anywhere in the tests.
//   node tests/make-fixtures.mjs        writes tests/fixtures/out/
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detailedPdf, drawnPdf, passwordPdf, picture, richPdf, textPdf, withJpegOrientation } from '@usethiskit/pdf-engine/fixtures';
import { assemble, compress, imagesToPdf, openPdf, closePdf, protect } from '@usethiskit/pdf-engine';
import { withPhotoDetails } from '../tools/remove-photo-location/fixture.ts';
import { turnedHeic, uprightHeic } from '../tools/heic-to-jpg/fixture.ts';
import { chromium } from '@playwright/test';
import { makeFacePictures } from './faces-fixture.mjs';

const out = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/out');
mkdirSync(out, { recursive: true });
const save = (name, bytes) => writeFileSync(join(out, name), bytes);

save('alpha.pdf', await textPdf('ALPHA', 3));
save('bravo.pdf', await textPdf('BRAVO', 2));
save('charlie.pdf', await textPdf('CHARLIE', 1, { size: [842, 595] }));
save('long.pdf', await textPdf('LONG', 12));
save('big.pdf', await textPdf('BIG', 80));
save('locked.pdf', await passwordPdf('LOCKED', 2, 'open-sesame'));
save('rich.pdf', richPdf('RICH'));
// The same file behind a password, for Unlock PDF: what is in it must still be there once the password is gone.
openPdf('rich-locked', richPdf('RICH'));
save('rich-locked.pdf', protect('rich-locked', 'open-sesame'));
closePdf('rich-locked');
save('details.pdf', await detailedPdf('PAY', 2));
save('scan.pdf', imagesToPdf([await picture(2600, 1800, 'jpeg', 8)], { paper: 'image', margin: 0 }));
const alpha = await textPdf('DAMAGED', 4, { save: '' });
save('cut-short.pdf', alpha.slice(0, Math.floor(alpha.length * 0.72)));
save('picture-named.pdf', await picture(40, 40, 'png', 3));
save('empty.pdf', new Uint8Array(0));
// A page drawn as shapes, already compressed as far as Compress PDF goes: no setting can shrink it again.
openPdf('tight', await drawnPdf(1, 2400));
save('tight.pdf', compress('tight', 'smallest').bytes);
closePdf('tight');

const wide = await picture(640, 400, 'jpeg', 1);
save('photo-wide.jpg', wide);
save('photo-tall.png', await picture(300, 500, 'png', 2));
save('photo-upright.jpg', await picture(1200, 1600, 'jpeg', 9));
save('quadrants.png', quadrants(3000));
save('scene.png', scene(1200, 800, 0));
save('quadrants-200.png', quadrants(200));
save('scene-dusk.png', scene(1200, 800, 1));
save('scene-sea.png', scene(900, 1200, 2));

/**
 * A drawn landscape as a PNG, so screenshots of the picture tools show something like a photo: a sky that
 * fades, a sun, two hills and, in the day scene, a white card with dark lines like writing. Made by script.
 */
function scene(width, height, look) {
  const skies = [[[86, 156, 230], [196, 226, 250]], [[52, 40, 110], [246, 150, 96]], [[30, 110, 190], [170, 215, 240]]];
  const hills = [[[70, 150, 70], [40, 110, 50]], [[90, 60, 90], [50, 35, 60]], [[20, 90, 150], [10, 60, 110]]];
  const [top, bottom] = skies[look];
  const [near, far] = hills[look];
  const sun = { x: width * 0.72, y: height * 0.28, r: Math.min(width, height) * 0.09 };
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    const f = y / height;
    for (let x = 0; x < width; x++) {
      let c = top.map((v, i) => Math.round(v + (bottom[i] - v) * f));
      const d = Math.hypot(x - sun.x, y - sun.y);
      if (d < sun.r) c = look === 1 ? [255, 190, 90] : [255, 236, 150];
      else if (d < sun.r * 1.6) c = c.map((v, i) => Math.round(v + ([255, 240, 190][i] - v) * (1 - (d - sun.r) / (sun.r * 0.6)) * 0.5));
      const back = height * (0.62 + 0.08 * Math.sin(x / width * 5 + look));
      const front = height * (0.75 + 0.07 * Math.sin(x / width * 3.2 + 2 + look));
      if (y > back) c = far.map((v) => v + Math.round(((x * 7 + y * 13) % 11) - 5));
      if (y > front) c = near.map((v) => v + Math.round(((x * 5 + y * 3) % 13) - 6));
      // A card with lines like writing, for the Hide tool.
      if (look === 0 && x > width * 0.08 && x < width * 0.38 && y > height * 0.12 && y < height * 0.34) {
        c = [250, 250, 248];
        const line = Math.floor((y - height * 0.15) / (height * 0.045));
        const inLine = (y - height * 0.15) % (height * 0.045) < height * 0.02;
        if (line >= 0 && line < 4 && inLine && x > width * 0.1 && x < width * (0.36 - 0.04 * (line % 2))) c = [40, 44, 60];
      }
      // A little grain, as in a real photo. It also makes the PNG as large as a photo saved as PNG would be.
      const grain = (((x * 7919) ^ (y * 104729)) % 9) - 4;
      raw.set(c.map((v) => Math.max(0, Math.min(255, v + grain))), row + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * A square PNG in four plain colours: red at the top left, green at the top right, blue at the bottom left
 * and yellow at the bottom right. Tests of the crop frame read which part was kept from the colour.
 */
function quadrants(side) {
  const half = side / 2;
  const row = (y) => {
    const line = Buffer.alloc(1 + side * 3);
    for (let x = 0; x < side; x++) {
      const colour = y < half ? (x < half ? [230, 30, 30] : [30, 200, 60]) : x < half ? [30, 60, 220] : [240, 220, 30];
      line.set(colour, 1 + x * 3);
    }
    return line;
  };
  const top = row(0);
  const bottom = row(half);
  const raw = Buffer.concat(Array.from({ length: side }, (_, y) => (y < half ? top : bottom)));
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(side, 0);
  ihdr.writeUInt32BE(side, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
save('photo-phone.jpg', withPhotoDetails(await picture(480, 640, 'jpeg', 5), { latitude: 12.9716, longitude: 77.5946, make: 'Acme', model: 'Acme Phone 9', taken: '2026:11:03 18:22:10', orientation: 6, thumbnail: true }));
save('photo-phone-2.jpg', withPhotoDetails(await picture(640, 480, 'jpeg', 6), { latitude: -33.8688, longitude: 151.2093, make: 'Acme', model: 'Acme Phone 9', taken: '2026:11:04 09:05:00', xmp: true }));
save('people.csv', new TextEncoder().encode('name;postcode;order id;price\r\n"Rao; Asha";01234;12345678901234567890;4,50\r\nBen Okoro;90210;17;12\r\n'));
save('secret-shot.png', await picture(400, 300, 'png', 9));
save('photo-sideways.jpg', withJpegOrientation(await picture(600, 400, 'jpeg', 4), 6));
// Two small HEIC photos for HEIC to JPG (tools/heic-to-jpg/fixture.ts says how they were made), and a JPG that only claims to be one.
save('phone-upright.heic', uprightHeic());
save('phone-turned.heic', turnedHeic());
save('not-really.heic', wide);
// Three drawn landscapes as HEIC, named the way an iPhone names its photos. The third is stored on its side.
// Kept in tests/heic/, because nothing in Node can write HEIC (tests/heic-fixture.py made them from the scenes above).
for (const [name, source] of [['IMG_4021.heic', 'scene.heic'], ['IMG_4022.heic', 'dusk.heic'], ['IMG_4023.heic', 'sea-turned.heic']]) save(name, readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'heic', source)));
save('notes.txt', new TextEncoder().encode('This is not a PDF and not a picture.\n'));
save('order.json', new TextEncoder().encode('{"id":12345678901234567890,"paid":true,"items":[{"sku":"TEA-200","qty":2}]}'));
// Made-up faces for "Find faces" in Blur Image, drawn in a browser canvas (tests/faces-fixture.mjs).
const browser = await chromium.launch();
try {
  for (const [name, bytes] of Object.entries(await makeFacePictures(await browser.newPage()))) save(name, bytes);
} finally {
  await browser.close();
}
console.log('fixtures written to', out);

// A tiny WebP picture. MuPDF cannot write WebP, so these bytes are spelled out.
save('tiny.webp', Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'));
// A WebP of 64 by 48 dots for Crop Image: the left half blue, the right half yellow, every dot stored exactly.
save('two-tone.webp', Buffer.from('UklGRioAAABXRUJQVlA4TB4AAAAvP8ALAA9wHtB7SF+Ie/6DB2LBJH/pKXRG9D+qYDs=', 'base64'));

/**
 * A PNG of 64 by 48 dots for Convert Image: the left half is fully see-through, the right half solid orange.
 * A tool that keeps see-through parts leaves the left half see-through; a JPG, which has none, makes it white.
 */
function seeThrough(width, height) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 4);
    for (let x = width / 2; x < width; x++) raw.set([240, 130, 20, 255], row + 1 + x * 4);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
save('see-through.png', seeThrough(64, 48));

/**
 * A "photo of a paper page" for Scan to PDF, 600 by 800 dots: yellowish-grey paper that is a little darker
 * towards the bottom (uneven light), dark blue lines of writing, and a red stamp. `lines` tells the pages apart:
 * a page with more lines has more dark dots. Every dot carries a little grain, as a camera's picture does,
 * so the files have the weight of a photo and not of a drawing.
 */
function pagePhoto(lines) {
  const [width, height] = [600, 800];
  // The same grain every time the fixtures are made.
  let seed = 7 + lines;
  const grain = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return (seed % 11) - 5;
  };
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const row = y * (1 + width * 3);
    const shade = 1 - (y / height) * 0.12;
    for (let x = 0; x < width; x++) {
      const line = Math.floor((y - 80) / 60);
      const writing = y >= 80 && line < lines && (y - 80) % 60 < 14 && x >= 60 && x < 540 - ((line * 53) % 160);
      const stamp = y >= 640 && y < 720 && x >= 400 && x < 520;
      const colour = writing ? [38, 44, 92] : stamp ? [196, 48, 44] : [205 * shade, 198 * shade, 180 * shade];
      raw.set(colour.map((v) => Math.max(0, Math.min(255, Math.round(v) + grain()))), row + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
save('page-1.png', pagePhoto(3));
save('page-2.png', pagePhoto(6));
save('page-3.png', pagePhoto(9));

// For PDF to Text: a PDF of two scanned pages (pictures, no words), and one with a scanned page between two typed ones.
openPdf('scan-two', imagesToPdf([pagePhoto(4), pagePhoto(7)], { paper: 'a4', margin: 0 }));
save('scan-two.pdf', assemble([{ doc: 'scan-two', page: 0, turn: 0 }, { doc: 'scan-two', page: 1, turn: 0 }]));
openPdf('typed', await textPdf('TYPED', 2));
save('mixed.pdf', assemble([{ doc: 'typed', page: 0, turn: 0 }, { doc: 'scan-two', page: 0, turn: 0 }, { doc: 'typed', page: 1, turn: 0 }]));
closePdf('scan-two');
closePdf('typed');
