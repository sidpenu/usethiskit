// SPDX-License-Identifier: AGPL-3.0-or-later
// What must survive, and what must not. Careless PDF tools drop notes, links
// and filled-in forms, or leave "removed" pages inside the saved file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { assemble, closeAll, loadEngine, openPdf, pageText, protect, unprotect, watermark } from './index.ts';
import { rawPdf, richPdf, textPdf } from './fixtures.ts';

const m = await loadEngine();

/** Reads a result back with MuPDF and reports what a reader would find in it. */
function inspect(bytes: Uint8Array) {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  try {
    const pages = [];
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const st = page.toStructuredText('preserve-whitespace');
      pages.push({
        text: st.asText().trim().replace(/\s+/g, ' '),
        notes: page.getAnnotations().map((a) => `${a.getType()}:${a.getContents()}`),
        fields: page.getWidgets().map((w) => `${w.getName()}=${w.getValue()}`),
        links: page.getLinks().map((l) => (l.isExternal() ? l.getURI() : `page ${doc.resolveLink(l)}`)),
      });
      st.destroy();
      page.destroy();
    }
    const root = doc.getTrailer().get('Root');
    const fields = root.get('AcroForm', 'Fields');
    return {
      pages,
      formFields: fields.isArray() ? fields.length : 0,
      bookmarks: (doc.loadOutline() ?? []).map((o) => `${o.title}>${o.page}`),
      encrypted: !doc.getTrailer().get('Encrypt').isNull(),
    };
  } finally {
    doc.destroy();
  }
}

/** Every piece of readable text stored anywhere in the file, including compressed parts. */
function everythingIn(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes).toString('latin1');
  let all = raw;
  const finder = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = finder.exec(raw))) {
    const start = match.index + match[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    try {
      all += '\n' + inflateSync(Buffer.from(raw.slice(start, end), 'latin1')).toString('latin1');
    } catch {
      /* not a compressed part */
    }
  }
  return all;
}

test('one file: notes, links, the form field and bookmarks all survive a reorder', () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  const out = inspect(assemble([{ doc: 'r', page: 2 }, { doc: 'r', page: 1 }, { doc: 'r', page: 0 }]));
  assert.deepEqual(out.pages.map((p) => p.text.replace(/Asha Rao/, '').trim()), ['RICH page 3', 'RICH page 2', 'RICH page 1']);
  assert.deepEqual(out.pages[2].notes, ['Highlight:Check this', 'Text:A comment']);
  assert.deepEqual(out.pages[2].links, ['https://example.com/', 'page 0'], 'the web link is kept, and the link to old page 3 follows that page to its new place');
  assert.deepEqual(out.pages[1].fields, ['fullname=Asha Rao'], 'the form field is still a field, with its value');
  assert.equal(out.formFields, 1);
  assert.deepEqual(out.bookmarks, ['Chapter One>1', 'Chapter Two>0'], 'bookmarks follow their pages');
});

test('one file: removing a page keeps the rest intact and drops what pointed at it', () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  const out = inspect(assemble([{ doc: 'r', page: 0 }, { doc: 'r', page: 1 }]));
  assert.equal(out.pages.length, 2);
  assert.deepEqual(out.pages[0].notes, ['Highlight:Check this', 'Text:A comment']);
  assert.ok(out.pages[0].links.includes('https://example.com/'));
  assert.ok(!out.pages[0].links.includes('page 2'), 'the link to the removed page does not point at a wrong page');
  assert.deepEqual(out.pages[1].fields, ['fullname=Asha Rao']);
  assert.ok(out.bookmarks.includes('Chapter One>1'));
  // The bookmark for the removed page must not lead to one of the pages that stayed.
  assert.deepEqual(out.bookmarks.filter((b) => b.startsWith('Chapter Two')).map((b) => Number(b.split('>')[1])).filter((page) => page >= 0), []);
});

test('a form field with boxes on two pages loses only the box on the removed page', () => {
  closeAll();
  const page = (contents: number, widget: number) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contents} 0 R /Resources << /Font << /F1 5 0 R >> >> /Annots [${widget} 0 R] >>`;
  const words = (s: string) => `<< /Length ${s.length} >>
stream
${s}
endstream`;
  const box = (pageRef: number) => `<< /Type /Annot /Subtype /Widget /Parent 8 0 R /Rect [50 600 300 630] /P ${pageRef} 0 R /F 4 >>`;
  openPdf(
    'k',
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [8 0 R] /CO [8 0 R] /DA (/Helv 12 Tf 0 g) >> >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
      page(6, 9),
      page(7, 10),
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      words('BT /F1 24 Tf 50 760 Td (KEEP this page) Tj ET'),
      words('BT /F1 24 Tf 50 760 Td (DROP this page) Tj ET'),
      '<< /FT /Tx /T (shared) /V (typed once) /Kids [9 0 R 10 0 R] >>',
      box(3),
      box(4),
    ]),
  );
  const bytes = assemble([{ doc: 'k', page: 0 }]);
  const inside = everythingIn(bytes);
  assert.ok(inside.includes('KEEP this page'));
  assert.ok(!inside.includes('DROP this page'), 'the removed page is not kept alive by the form field that had a box on it');
  const out = inspect(bytes);
  assert.equal(out.formFields, 1);
  assert.deepEqual(out.pages[0].fields, ['shared=typed once']);
});

test('a removed page is really gone from the saved file, not just hidden', () => {
  closeAll();
  openPdf('r', richPdf('SECRET'));
  const kept = assemble([{ doc: 'r', page: 0 }, { doc: 'r', page: 2 }]);
  const inside = everythingIn(kept);
  assert.ok(inside.includes('SECRET page 1') && inside.includes('SECRET page 3'), 'the check can see page text at all');
  assert.ok(!inside.includes('SECRET page 2'), 'the text of the removed page is not in the file');
  assert.ok(!inside.includes('Asha Rao'), 'the form value that was on the removed page is not in the file');
  // The same holds when the pages are pulled out one at a time.
  const single = everythingIn(assemble([{ doc: 'r', page: 2 }]));
  assert.ok(single.includes('SECRET page 3'));
  assert.ok(!single.includes('SECRET page 1') && !single.includes('SECRET page 2') && !single.includes('Check this') && !single.includes('Asha Rao'));
});

test('several files: notes and links are kept, and filled-in fields stay visible', async () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  openPdf('p', await textPdf('PLAIN', 2));
  const out = inspect(assemble([{ doc: 'p', page: 0 }, { doc: 'r', page: 0 }, { doc: 'r', page: 1 }, { doc: 'r', page: 2 }, { doc: 'p', page: 1 }]));
  assert.equal(out.pages.length, 5);
  assert.deepEqual(out.pages[1].notes, ['Highlight:Check this', 'Text:A comment']);
  assert.deepEqual(out.pages[1].links, ['https://example.com/', 'page 3'], 'the link to RICH page 3 now points at its new place, page 4 of the result');
  assert.match(out.pages[2].text, /RICH page 2/);
  assert.match(out.pages[2].text, /Asha Rao/, 'what was typed into the form is now drawn on the page');
  assert.deepEqual(out.pages[2].fields, [], 'the field itself is gone, so two files cannot clash');
  assert.equal(out.formFields, 0);
  assert.deepEqual(out.pages[0].notes, []);
});

test('several files: a link to a page that was left out is dropped, not left dangling', async () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  openPdf('p', await textPdf('PLAIN', 1));
  const out = inspect(assemble([{ doc: 'r', page: 0 }, { doc: 'p', page: 0 }]));
  assert.deepEqual(out.pages[0].links, ['https://example.com/']);
  assert.deepEqual(out.pages[0].notes, ['Highlight:Check this', 'Text:A comment']);
});

test('the open file is never changed by making a result from it', () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  assemble([{ doc: 'r', page: 2, turn: 90 }]);
  assemble([{ doc: 'r', page: 0 }, { doc: 'r', page: 0 }]);
  assert.equal(pageText('r', 0), 'RICH page 1');
  assert.equal(pageText('r', 1).replace(/\s*Asha Rao\s*/, ''), 'RICH page 2');
  assert.equal(pageText('r', 2), 'RICH page 3');
});

test('a JPG photo goes into the PDF untouched, so it loses no quality', async () => {
  const { imagesToPdf } = await import('./index.ts');
  const { picture } = await import('./fixtures.ts');
  const photo = await picture(320, 240, 'jpeg', 9);
  const pdf = Buffer.from(imagesToPdf([photo], { paper: 'a4', margin: 24 }));
  // The compressed picture data sits in the PDF byte for byte.
  const body = Buffer.from(photo.subarray(photo.length - 600, photo.length - 2));
  assert.ok(pdf.indexOf(body) > 0, 'the JPG data is stored as it was, not re-compressed');
});

test('a bookmark to a removed page is taken out, not left pointing somewhere else', () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  const out = inspect(assemble([{ doc: 'r', page: 0 }, { doc: 'r', page: 1 }]));
  assert.deepEqual(out.bookmarks, ['Chapter One>1']);
});

test('turning pages leaves every document-wide setting in place', () => {
  closeAll();
  const words = (s: string) => `<< /Length ${s.length} >>\nstream\n${s}\nendstream`;
  openPdf(
    's',
    rawPdf([
      '<< /Type /Catalog /Pages 2 0 R /Lang (en-GB) /PageLabels << /Nums [0 << /S /r >>] >> /MarkInfo << /Marked true >> /StructTreeRoot 6 0 R /OpenAction [4 0 R /Fit] /ViewerPreferences << /DisplayDocTitle true >> >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R >>',
      words('BT ET'),
      '<< /Type /StructTreeRoot >>',
    ]),
  );
  const doc = m.Document.openDocument(assemble([{ doc: 's', page: 0, turn: 90 }, { doc: 's', page: 1 }]), 'application/pdf').asPDF()!;
  const keys: string[] = [];
  doc.getTrailer().get('Root').forEach((_value, key) => keys.push(String(key)));
  for (const key of ['Lang', 'PageLabels', 'MarkInfo', 'StructTreeRoot', 'OpenAction', 'ViewerPreferences']) assert.ok(keys.includes(key), `${key} is kept`);
  assert.equal(doc.findPage(0).get('Rotate').asNumber(), 90);
  doc.destroy();
});

test('a picture of a page shows its highlights and what was typed into its form', async () => {
  const { renderPage } = await import('./index.ts');
  closeAll();
  openPdf('r', richPdf('RICH'));
  const count = (page: number, wanted: (r: number, g: number, b: number) => boolean, box?: [number, number, number, number]) => {
    const pix = new m.Image(renderPage('r', page, { dpi: 72, format: 'png', quality: 90 }).bytes).toPixmap();
    const px = pix.getPixels();
    const n = pix.getNumberOfComponents();
    const w = pix.getWidth();
    const [x0, y0, x1, y1] = box ?? [0, 0, w, pix.getHeight()];
    let found = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (wanted(px[(y * w + x) * n], px[(y * w + x) * n + 1], px[(y * w + x) * n + 2])) found++;
    pix.destroy();
    return found;
  };
  assert.ok(count(0, (r, g, b) => r > 200 && g > 200 && b < 140) > 1000, 'the yellow highlight is in the picture');
  // The form box sits 600 to 630 points from the bottom of an 842-point page.
  assert.ok(count(1, (r, g, b) => r < 100 && g < 100 && b < 100, [50, 212, 300, 242]) > 40, 'the typed text is in the picture');
});

test('removing a password keeps notes, links, form contents and bookmarks, and leaves no lock in the file', () => {
  const original = richPdf('RICH');
  closeAll();
  openPdf('a', original);
  const locked = protect('a', 'open-sesame');
  assert.equal(inspect(original).encrypted, false);
  closeAll();
  assert.equal(openPdf('a', locked).needsPassword, true);
  openPdf('a', locked, 'open-sesame');
  const free = unprotect('a');
  const [before, after] = [inspect(original), inspect(free)];
  assert.equal(after.encrypted, false, 'the copy carries no lock at all');
  assert.ok(before.pages.some((p) => p.notes.length) && before.pages.some((p) => p.links.length) && before.pages.some((p) => p.fields.length) && before.bookmarks.length, 'the test file has all four');
  assert.deepEqual(after, before);
});

test('a watermark keeps notes, links, form contents and bookmarks, and adds its words to every page as text', () => {
  const original = richPdf('RICH');
  const before = inspect(original);
  assert.ok(before.pages.some((p) => p.notes.length) && before.pages.some((p) => p.links.length) && before.pages.some((p) => p.fields.length) && before.bookmarks.length, 'the test file has all four');
  for (const position of ['middle', 'all'] as const) {
    closeAll();
    openPdf('a', original);
    const out = watermark('a', { text: 'Copy for Alex', size: 'medium', angle: 'up', position, strength: 'medium', colour: 'grey' });
    const after = inspect(out.bytes);
    assert.equal(after.pages.length, before.pages.length);
    after.pages.forEach((page, i) => {
      // Notes are still notes, links still links, the form box still holds what was typed into it.
      assert.deepEqual(page.notes, before.pages[i].notes, `${position}: notes of page ${i + 1}`);
      assert.deepEqual(page.links, before.pages[i].links, `${position}: links of page ${i + 1}`);
      assert.deepEqual(page.fields, before.pages[i].fields, `${position}: form boxes of page ${i + 1}`);
      // What the page said is all still there, and the watermark's words are on it as text.
      const squeezed = page.text.replace(/\s+/g, '');
      for (const word of before.pages[i].text.split(' ')) assert.ok(squeezed.includes(word), `${position}: page ${i + 1} still says "${word}"`);
      assert.ok(squeezed.includes('CopyforAlex'), `${position}: page ${i + 1} carries the words: ${page.text}`);
    });
    assert.equal(after.formFields, before.formFields);
    assert.deepEqual(after.bookmarks, before.bookmarks);
    // No note was left behind by the watermark itself.
    assert.equal(after.pages.reduce((sum, p) => sum + p.notes.length, 0), before.pages.reduce((sum, p) => sum + p.notes.length, 0));
  }
});
