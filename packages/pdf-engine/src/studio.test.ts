// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF Studio's own steps: Duplicate, Extract, and edits made on single pages before the pages are put together.
// What must survive and what must not, as in keep.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { assemble, closeAll, loadEngine, openPdf, pageText, studioBuild } from './index.ts';
import { richPdf, textPdf } from './fixtures.ts';

const m = await loadEngine();

function inspect(bytes: Uint8Array) {
  const doc = m.Document.openDocument(bytes, 'application/pdf').asPDF()!;
  try {
    const pages = [];
    for (let i = 0; i < doc.countPages(); i++) {
      const page = doc.loadPage(i);
      const st = page.toStructuredText('preserve-whitespace');
      const rotate = doc.findPage(i).getInheritable('Rotate');
      pages.push({
        text: st.asText().trim().replace(/\s+/g, ' '),
        notes: page.getAnnotations().map((a) => `${a.getType()}:${a.getContents()}`),
        fields: page.getWidgets().map((w) => `${w.getName()}=${w.getValue()}`),
        links: page.getLinks().map((l) => (l.isExternal() ? l.getURI() : `page ${doc.resolveLink(l)}`)),
        turn: rotate.isNull() ? 0 : rotate.asNumber(),
      });
      st.destroy();
      page.destroy();
    }
    return { pages, bookmarks: (doc.loadOutline() ?? []).map((o) => `${o.title}>${o.page}`) };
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

/** Covers the words "<label> page <n>" that the test files put near the top of each page. */
const overTheWords = { x: 0.05, y: 0.05, w: 0.7, h: 0.08 };

test('Duplicate: both copies of a page keep its notes, links and what was typed into its form', () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  const out = inspect(assemble([{ doc: 'r', page: 0 }, { doc: 'r', page: 0 }, { doc: 'r', page: 1 }, { doc: 'r', page: 1 }, { doc: 'r', page: 2 }]));
  assert.equal(out.pages.length, 5);
  for (const i of [0, 1]) {
    assert.equal(out.pages[i].text, 'RICH page 1');
    assert.deepEqual(out.pages[i].notes, ['Highlight:Check this', 'Text:A comment'], `copy ${i + 1} keeps the notes`);
    assert.ok(out.pages[i].links.includes('https://example.com/'), `copy ${i + 1} keeps the web link`);
  }
  for (const i of [2, 3]) assert.match(out.pages[i].text, /RICH page 2.*Asha Rao|Asha Rao.*RICH page 2/, `copy ${i - 1} of page 2 still shows what was typed`);
});

test('Duplicate through the studio: the same page twice, turned differently, each as asked', () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  const out = inspect(studioBuild([{ doc: 'r', page: 2 }, { doc: 'r', page: 2, turn: 90 }]).bytes);
  assert.deepEqual(out.pages.map((p) => [p.text, p.turn]), [['RICH page 3', 0], ['RICH page 3', 90]]);
});

test('Extract: only the chosen pages are in the file, and they keep their notes, links and form', () => {
  closeAll();
  openPdf('r', richPdf('SECRET'));
  const bytes = studioBuild([{ doc: 'r', page: 0 }, { doc: 'r', page: 1 }]).bytes;
  const inside = everythingIn(bytes);
  assert.ok(inside.includes('SECRET page 1') && inside.includes('SECRET page 2'));
  assert.ok(!inside.includes('SECRET page 3'), 'the page that was not extracted is not in the file');
  const out = inspect(bytes);
  assert.deepEqual(out.pages[0].notes, ['Highlight:Check this', 'Text:A comment']);
  assert.ok(out.pages[0].links.includes('https://example.com/'));
  assert.deepEqual(out.pages[1].fields, ['fullname=Asha Rao'], 'one file, no page twice: the form field is still a field');
  assert.ok(out.bookmarks.includes('Chapter One>1'), 'bookmarks are kept for a single file');
});

test('a part blacked out in the studio is removed from the file, and only on that page', async () => {
  closeAll();
  openPdf('t', await textPdf('PRIVATE', 3));
  const out = studioBuild([{ doc: 't', page: 0 }, { doc: 't', page: 1, marks: [overTheWords] }, { doc: 't', page: 2 }]);
  assert.equal(out.marks, 1);
  assert.ok(out.letters > 5);
  const report = inspect(out.bytes);
  assert.deepEqual(report.pages.map((p) => p.text), ['PRIVATE page 1', '', 'PRIVATE page 3']);
  assert.ok(!everythingIn(out.bytes).includes('PRIVATE page 2'), 'the words under the black box are not anywhere in the file');
  // The open file itself is never changed.
  assert.equal(pageText('t', 1), 'PRIVATE page 2');
});

test('a copy made with Duplicate keeps its own edits: the black-out on one copy does not reach the other', async () => {
  closeAll();
  openPdf('t', await textPdf('PAGE', 1));
  const out = inspect(studioBuild([{ doc: 't', page: 0 }, { doc: 't', page: 0, marks: [overTheWords] }]).bytes);
  assert.deepEqual(out.pages.map((p) => p.text), ['PAGE page 1', '']);
});

test('text added in the studio is on its page, the page is turned as asked, and the rest of the file is kept', () => {
  closeAll();
  openPdf('r', richPdf('RICH'));
  const out = studioBuild([
    { doc: 'r', page: 1, items: [{ kind: 'text', x: 0.1, y: 0.5, w: 0, h: 0, text: 'Signed by Asha', size: 14 }] },
    { doc: 'r', page: 0, turn: 90 },
  ]);
  assert.equal(out.added, 1);
  const report = inspect(out.bytes);
  assert.match(report.pages[0].text, /Signed by Asha/);
  assert.deepEqual(report.pages[0].fields, ['fullname=Asha Rao'], 'the form field on the edited page is still a field');
  assert.equal(report.pages[1].turn, 90);
  assert.deepEqual(report.pages[1].notes, ['Highlight:Check this', 'Text:A comment']);
  assert.ok(!everythingIn(out.bytes).includes('RICH page 3'), 'the page left out is really gone');
});

test('a black-out and an addition on the same page: the words are removed, the addition is there', async () => {
  closeAll();
  openPdf('t', await textPdf('CARD', 1));
  const out = studioBuild([{ doc: 't', page: 0, marks: [overTheWords], items: [{ kind: 'text', x: 0.1, y: 0.6, w: 0, h: 0, text: 'Checked', size: 12 }] }]);
  const report = inspect(out.bytes);
  assert.equal(report.pages[0].text, 'Checked');
  assert.ok(!everythingIn(out.bytes).includes('CARD page 1'));
});

test('blank pages in the studio take their size from the page next to them', async () => {
  closeAll();
  openPdf('t', await textPdf('WIDE', 1, { size: [842, 595] }));
  const bytes = studioBuild([{ doc: 't', page: 0 }, { blank: true, width: 595.28, height: 841.89, like: { doc: 't', page: 0 } }]).bytes;
  const doc = m.Document.openDocument(bytes, 'application/pdf');
  const [x0, y0, x1, y1] = doc.loadPage(1).getBounds();
  assert.deepEqual([Math.round(x1 - x0), Math.round(y1 - y0)], [842, 595]);
  doc.destroy();
});
