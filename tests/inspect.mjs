// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads a file a tool produced and reports what is really in it, as JSON.
// Run as its own process so the browser tests never load the PDF engine themselves.
//   node tests/inspect.mjs pdf <file> [password]
//   node tests/inspect.mjs image <file>
//   node tests/inspect.mjs pixels <file>
//   node tests/inspect.mjs colour <pdf> <page>     where the coloured (not black, grey or white) dots of a page are
import { readFileSync } from 'node:fs';
import { loadEngine } from '@usethiskit/pdf-engine';

const [, , kind, file, password] = process.argv;
const m = await loadEngine();
const bytes = readFileSync(file);
let report;
if (kind === 'pixels') {
  const image = new m.Image(bytes);
  const pix = image.toPixmap();
  report = { width: pix.getWidth(), height: pix.getHeight(), n: pix.getPixels().length / (pix.getWidth() * pix.getHeight()), b64: Buffer.from(pix.getPixels()).toString('base64') };
} else if (kind === 'colour') {
  // Draws the page and finds the box around everything that has a colour. The test PDFs are black on white,
  // so what is found is what a tool added: blue ink, or a coloured picture. The box is in parts of the page.
  const doc = m.Document.openDocument(bytes, 'application/pdf');
  const page = doc.loadPage(Number(password) || 0);
  const pix = page.toPixmap(m.Matrix.scale(2, 2), m.ColorSpace.DeviceRGB, false);
  const [w, h, data] = [pix.getWidth(), pix.getHeight(), pix.getPixels()];
  const n = data.length / (w * h);
  let [x0, y0, x1, y1, count] = [w, h, -1, -1, 0];
  // Also how many dots are dark, light, or a grey in between, by how light they are.
  const tones = { dark: 0, middle: 0, light: 0 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * n;
      const lightness = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
      tones[lightness < 60 ? 'dark' : lightness > 200 ? 'light' : 'middle']++;
      if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) < 70) continue;
      count++;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  report = count ? { count, x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h, pageWidth: w / 2, pageHeight: h / 2, tones } : { count: 0, x: 0, y: 0, w: 0, h: 0, pageWidth: w / 2, pageHeight: h / 2, tones };
} else if (kind === 'image') {
  const image = new m.Image(bytes);
  report = { width: image.getWidth(), height: image.getHeight(), jpeg: bytes[0] === 0xff && bytes[1] === 0xd8, png: bytes[0] === 0x89 && bytes[1] === 0x50 };
} else {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF();
  const needsPassword = doc.needsPassword();
  if (needsPassword && password !== undefined) doc.authenticatePassword(password);
  const pages = [];
  if (!needsPassword || password !== undefined) {
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const [x0, y0, x1, y1] = page.getBounds();
      const st = page.toStructuredText('preserve-whitespace');
      const turn = doc.findPage(i).getInheritable('Rotate');
      pages.push({
        text: st.asText().trim().replace(/\s+/g, ' '),
        width: Math.round(x1 - x0),
        height: Math.round(y1 - y0),
        turn: turn && !turn.isNull() ? turn.asNumber() : 0,
        notes: page.getAnnotations().map((a) => a.getType()),
        links: page.getLinks().map((l) => (l.isExternal() ? l.getURI() : `page ${doc.resolveLink(l)}`)),
        fields: page.getWidgets().length,
        pictures: (() => {
          const res = doc.findPage(i).getInheritable('Resources');
          const x = res && !res.isNull() ? res.get('XObject') : null;
          let n = 0;
          if (x && x.isDictionary()) x.forEach(() => n++);
          return n;
        })(),
      });
      st.destroy();
      page.destroy();
    }
  }
  const open = !needsPassword || password !== undefined;
  const meta = (key) => (open ? doc.getMetaData(key) ?? '' : '');
  report = {
    needsPassword, pageCount: pages.length, pages, bookmarks: (doc.loadOutline() ?? []).map((o) => o.title), bytes: bytes.length,
    info: { title: meta('info:Title'), author: meta('info:Author'), creator: meta('info:Creator'), producer: meta('info:Producer'), created: meta('info:CreationDate') },
    description: open && !doc.getTrailer().get('Root').get('Metadata').isNull(),
    attachments: open ? Object.keys(doc.getEmbeddedFiles()) : [],
  };
}
process.stdout.write(JSON.stringify(report));
