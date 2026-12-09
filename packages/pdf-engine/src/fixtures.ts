// SPDX-License-Identifier: AGPL-3.0-or-later
// Makes small synthetic PDFs and pictures for tests. Nothing here is a real document.
import { loadEngine } from './index.ts';

export interface TextPdfOptions {
  /** Page size in points. Default is A4 portrait. */
  size?: [number, number];
  /** Turn stored on every page. */
  turn?: 0 | 90 | 180 | 270;
  /** Save options passed to MuPDF, for example to add a password. */
  save?: string;
}

/** A PDF whose pages each say "<label> page <n>". */
export async function textPdf(label: string, pages: number, options: TextPdfOptions = {}): Promise<Uint8Array> {
  const m = await loadEngine();
  const [w, h] = options.size ?? [595, 842];
  const doc = new m.PDFDocument();
  try {
    const font = doc.addSimpleFont(new m.Font('Helvetica'));
    for (let i = 1; i <= pages; i++) {
      const resources = doc.addObject({ Font: { F1: font } });
      const contents = `BT /F1 24 Tf 50 ${h - 80} Td (${label} page ${i}) Tj ET`;
      doc.insertPage(-1, doc.addPage([0, 0, w, h], options.turn ?? 0, resources, contents));
    }
    const buffer = doc.saveToBuffer(options.save ?? 'compress');
    return buffer.asUint8Array().slice();
  } finally {
    doc.destroy();
  }
}

export const passwordPdf = (label: string, pages: number, password: string) => textPdf(label, pages, { save: `encrypt=aes-256,user-password=${password},owner-password=owner-${password}` });

/** A picture filled with one colour and a little noise, as JPEG or PNG bytes. */
export async function picture(width: number, height: number, format: 'jpeg' | 'png', seed = 1): Promise<Uint8Array> {
  const m = await loadEngine();
  const pix = new m.Pixmap(m.ColorSpace.DeviceRGB, [0, 0, width, height], false);
  try {
    const px = pix.getPixels();
    let s = (seed * 2654435761) >>> 0;
    for (let i = 0; i < px.length; i++) {
      s = (s * 1664525 + 1013904223) >>> 0;
      px[i] = 120 + (s >>> 26) + ((i % 3) * 20 * seed) % 60;
    }
    return (format === 'png' ? pix.asPNG() : pix.asJPEG(70, false)).slice();
  } finally {
    pix.destroy();
  }
}

/** Adds a camera "this picture is turned" note (EXIF orientation) to a JPEG. */
export function withJpegOrientation(jpeg: Uint8Array, orientation: number): Uint8Array {
  const exif = new Uint8Array([
    0xff, 0xe1, 0x00, 0x22, // APP1, 34 bytes follow
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // big-endian TIFF, first directory at 8
    0x00, 0x01, // one entry
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00, // orientation tag
    0x00, 0x00, 0x00, 0x00, // no next directory
  ]);
  const out = new Uint8Array(jpeg.length + exif.length);
  out.set(jpeg.subarray(0, 2), 0);
  out.set(exif, 2);
  out.set(jpeg.subarray(2), 2 + exif.length);
  return out;
}

/** Writes a PDF by hand from a list of object bodies. Object 1 must be the catalog. */
export function rawPdf(objects: string[]): Uint8Array {
  let out = '%PDF-1.7\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

const rawStream = (dict: string, data: string) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;

/**
 * A three-page PDF with the things people lose in careless tools:
 * page 1 has a highlight, a comment, a web link and a link to page 3;
 * page 2 has a filled-in form field; two bookmarks point at pages 2 and 3.
 * Each page says "<label> page <n>".
 */
export function richPdf(label: string): Uint8Array {
  const page = (contents: number, extra = '') => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contents} 0 R /Resources << /Font << /F1 6 0 R >> >> ${extra}>>`;
  const text = (n: number) => rawStream('', `BT /F1 24 Tf 50 760 Td (${label} page ${n}) Tj ET`);
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [10 0 R] /DA (/Helv 12 Tf 0 g) /DR << /Font << /Helv 6 0 R >> >> >> /Outlines 12 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    page(7, '/Annots [15 0 R 16 0 R 17 0 R 18 0 R] '),
    page(8, '/Annots [10 0 R] '),
    page(9),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    text(1),
    text(2),
    text(3),
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (fullname) /V (Asha Rao) /Rect [50 600 300 630] /P 4 0 R /F 4 /DA (/Helv 12 Tf 0 g) /AP << /N 11 0 R >> >>',
    rawStream('/Type /XObject /Subtype /Form /BBox [0 0 250 30] /Resources << /Font << /Helv 6 0 R >> >>', 'BT /Helv 12 Tf 4 10 Td (Asha Rao) Tj ET'),
    '<< /Type /Outlines /First 13 0 R /Last 14 0 R /Count 2 >>',
    '<< /Title (Chapter One) /Parent 12 0 R /Dest [4 0 R /Fit] /Next 14 0 R >>',
    '<< /Title (Chapter Two) /Parent 12 0 R /Dest [5 0 R /Fit] /Prev 13 0 R >>',
    '<< /Type /Annot /Subtype /Highlight /Rect [50 750 250 790] /QuadPoints [50 790 250 790 50 750 250 750] /C [1 1 0] /Contents (Check this) /T (Reviewer) /F 4 /P 3 0 R >>',
    '<< /Type /Annot /Subtype /Text /Rect [300 700 320 720] /Contents (A comment) /T (Reviewer) /F 4 /P 3 0 R >>',
    '<< /Type /Annot /Subtype /Link /Rect [50 500 200 520] /Border [0 0 0] /A << /S /URI /URI (https://example.com/) >> >>',
    '<< /Type /Annot /Subtype /Link /Rect [50 450 200 470] /Border [0 0 0] /Dest [5 0 R /Fit] >>',
  ]);
}

/** A PDF that carries the hidden details offices leave in files: who wrote it, with what, an attached file, old page previews. All made up. */
export async function detailedPdf(label: string, pages: number): Promise<Uint8Array> {
  const m = await loadEngine();
  const doc = m.Document.openDocument(await textPdf(label, pages), 'application/pdf').asPDF()!;
  try {
    doc.setMetaData('info:Title', 'Salary review 2026');
    doc.setMetaData('info:Author', 'Priya Nair');
    doc.setMetaData('info:Subject', 'Confidential draft');
    doc.setMetaData('info:Keywords', 'salary, review');
    doc.setMetaData('info:Creator', 'WordMaker 12');
    doc.setMetaData('info:Producer', 'PrintToPdf 3.1');
    doc.setMetaData('info:CreationDate', 'D:20261103182210Z');
    doc.setMetaData('info:ModDate', 'D:20261104090500Z');
    const root = doc.getTrailer().get('Root');
    root.put('Metadata', doc.addStream('<x:xmpmeta><dc:creator>Priya Nair</dc:creator><xmp:CreatorTool>WordMaker 12</xmp:CreatorTool></x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' }));
    const attached = doc.addEmbeddedFile('private-notes.txt', 'text/plain', new m.Buffer('do not share this attachment'), new Date(0), new Date(0));
    doc.insertEmbeddedFile('private-notes.txt', attached);
    const first = doc.findPage(0);
    first.put('PieceInfo', doc.addObject({ WordMaker: { Private: 'app-private-data' } }));
    first.put('Thumb', doc.addImage(new m.Image(await picture(20, 20, 'png', 2))));
    const buffer = doc.saveToBuffer('');
    return buffer.asUint8Array().slice();
  } finally {
    doc.destroy();
  }
}

// ---------- made-up PDFs for Compress PDF ----------

/**
 * A page drawn the way some "print to PDF" programs draw a designed document: every letter is a
 * shape of curves, and every number is written with six decimals ("12.340000"). Nothing is text.
 */
export async function drawnPdf(pages: number, glyphsPerPage = 1600): Promise<Uint8Array> {
  const m = await loadEngine();
  const doc = new m.PDFDocument();
  const n = (v: number) => v.toFixed(6);
  try {
    for (let page = 1; page <= pages; page++) {
      let s = (page * 2654435761) >>> 0;
      const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
      const parts = ['q 0.75 0 0 0.75 0 0 cm 0.1 0.1 0.12 rg'];
      for (let g = 0; g < glyphsPerPage; g++) {
        const x = 60 + (g % 40) * 17.5;
        const y = 1040 - Math.floor(g / 40) * 24;
        const w = 6 + Math.round(rnd() * 800) / 100;
        const h = 9 + Math.round(rnd() * 400) / 100;
        // A closed letter-like loop of four curves, at two decimals of real precision.
        const p = (v: number) => n(Math.round(v * 100) / 100);
        parts.push(`${p(x)} ${p(y)} m ${p(x + w * 0.1)} ${p(y + h)} ${p(x + w * 0.9)} ${p(y + h)} ${p(x + w)} ${p(y)} c ${p(x + w * 0.8)} ${p(y + h * 0.6)} ${p(x + w * 0.2)} ${p(y + h * 0.6)} ${p(x + w * 0.5)} ${p(y + h * 0.3)} c ${p(x + w * 0.7)} ${p(y - h * 0.2)} ${p(x + w * 0.3)} ${p(y - h * 0.2)} ${p(x)} ${p(y)} c h f`);
      }
      parts.push('Q');
      doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, doc.addObject({}), parts.join('\n')));
    }
    return doc.saveToBuffer('compress').asUint8Array().slice();
  } finally {
    doc.destroy();
  }
}

/** A smooth, photo-like picture (gradients and soft texture), as JPEG at quality 92, or as a pixmap's dots. */
export async function photo(width: number, height: number, seed = 1): Promise<Uint8Array> {
  const m = await loadEngine();
  const pix = new m.Pixmap(m.ColorSpace.DeviceRGB, [0, 0, width, height], false);
  try {
    const px = pix.getPixels();
    const stride = pix.getStride();
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const u = x / width;
        const v = y / height;
        const wave = Math.sin(u * 9 * seed + v * 5) * 30 + Math.sin(v * 23 + u * 3) * 12;
        const at = y * stride + x * 3;
        px[at] = 90 + u * 120 + wave;
        px[at + 1] = 70 + v * 110 - wave / 2;
        px[at + 2] = 140 - u * 60 + wave / 3 + ((x * 7 + y * 13) % 9);
      }
    }
    return pix.asJPEG(92, false).slice();
  } finally {
    pix.destroy();
  }
}

/**
 * One A4 page with one picture drawn at each of the given sizes (in points, width and height).
 * With `mask`, the picture has see-through parts: a soft-edged circle.
 */
export async function photoPdf(dots: [number, number], drawn: [number, number][], options: { mask?: boolean } = {}): Promise<Uint8Array> {
  const m = await loadEngine();
  const doc = new m.PDFDocument();
  const pixels = new m.Image(await photo(dots[0], dots[1]));
  let image = pixels;
  let maskPix: import('mupdf').Pixmap | null = null;
  let maskImage: import('mupdf').Image | null = null;
  let colour: import('mupdf').Pixmap | null = null;
  try {
    if (options.mask) {
      maskPix = new m.Pixmap(m.ColorSpace.DeviceGray, [0, 0, dots[0], dots[1]], false);
      const mp = maskPix.getPixels();
      const ms = maskPix.getStride();
      for (let y = 0; y < dots[1]; y++) {
        for (let x = 0; x < dots[0]; x++) {
          const d = Math.hypot(x / dots[0] - 0.5, y / dots[1] - 0.5);
          mp[y * ms + x] = Math.max(0, Math.min(255, (0.45 - d) * 2550));
        }
      }
      maskImage = new m.Image(maskPix);
      colour = pixels.toPixmap();
      image = new m.Image(colour, maskImage);
    }
    const ref = doc.addImage(image);
    const resources = doc.addObject({ XObject: { Im0: ref } });
    const uses = drawn.map(([w, h], i) => `q ${w} 0 0 ${h} ${40 + i * 10} ${800 - h - i * 10} cm /Im0 Do Q`).join('\n');
    doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, resources, `0 0 1 rg 30 30 100 20 re f\n${uses}`));
    return doc.saveToBuffer('compress').asUint8Array().slice();
  } finally {
    if (image !== pixels) image.destroy();
    pixels.destroy();
    maskImage?.destroy();
    maskPix?.destroy();
    colour?.destroy();
    doc.destroy();
  }
}

/** One page with many tiny JPEG pictures, as some programs store icons and decorations. Each dot is drawn `size` points wide (0.12: 600 dots per inch). */
export async function tinyPicturesPdf(count: number, size = 0.12): Promise<Uint8Array> {
  const m = await loadEngine();
  const doc = new m.PDFDocument();
  try {
    const xobjects: Record<string, unknown> = {};
    const uses: string[] = [];
    for (let i = 0; i < count; i++) {
      const side = 4 + (i % 14);
      const image = new m.Image(await photo(side, side + (i % 5), 1 + (i % 3)));
      xobjects[`Im${i}`] = doc.addImage(image);
      image.destroy();
      uses.push(`q ${side * size} 0 0 ${side * size} ${40 + (i % 20) * 25} ${780 - Math.floor(i / 20) * 25} cm /Im${i} Do Q`);
    }
    doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, doc.addObject({ XObject: xobjects }), uses.join('\n')));
    return doc.saveToBuffer('compress').asUint8Array().slice();
  } finally {
    doc.destroy();
  }
}

/** A page with text in a fully embedded font (all its letters stored, not only those used). With `form`, the file also has a form that uses the font. */
export async function fullFontPdf(label: string, options: { form?: boolean } = {}): Promise<Uint8Array> {
  const m = await loadEngine();
  const doc = new m.PDFDocument();
  try {
    const face = new m.Font('Times-Roman');
    const font = doc.addFont(face);
    const hex = (text: string) => [...text].map((c) => face.encodeCharacter(c.codePointAt(0)!).toString(16).padStart(4, '0')).join('');
    const resources = doc.addObject({ Font: { F1: font } });
    doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, resources, `BT /F1 28 Tf 50 760 Td <${hex(label)}> Tj ET BT /F1 12 Tf 50 720 Td <${hex(`${label} in small print`)}> Tj ET`));
    if (options.form) doc.getTrailer().get('Root').put('AcroForm', doc.addObject({ Fields: [], DA: '/F1 12 Tf 0 g', DR: { Font: { F1: font } } }));
    return doc.saveToBuffer('compress').asUint8Array().slice();
  } finally {
    doc.destroy();
  }
}

/** A page with a black-and-white scan (1 bit per dot) and a picture with a colour-key mask: two kinds Compress PDF leaves alone. */
export function untouchablePdf(): Uint8Array {
  const w = 800;
  const h = 600;
  // Written as hexadecimal text, so that the hand-written file stays plain ASCII.
  const hex = (v: number) => v.toString(16).padStart(2, '0');
  let bits = '';
  for (let y = 0; y < h; y++) for (let x = 0; x < w / 8; x++) bits += hex((x + y) % 7 === 0 ? 0x0f : 0xff);
  let rgb = '';
  for (let i = 0; i < 300 * 200; i++) rgb += hex(i % 251) + hex((i * 3) % 253) + hex((i * 7) % 255);
  return rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /XObject << /Scan 5 0 R /Key 6 0 R >> >> >>',
    rawStream('', 'q 400 0 0 300 50 500 cm /Scan Do Q q 300 0 0 200 50 200 cm /Key Do Q'),
    rawStream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /BitsPerComponent 1 /ColorSpace /DeviceGray /Filter /ASCIIHexDecode`, `${bits}>`),
    rawStream('/Type /XObject /Subtype /Image /Width 300 /Height 200 /BitsPerComponent 8 /ColorSpace /DeviceRGB /Mask [0 20 0 20 0 20] /Filter /ASCIIHexDecode', `${rgb}>`),
  ]);
}
