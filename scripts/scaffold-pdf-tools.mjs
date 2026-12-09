// SPDX-License-Identifier: AGPL-3.0-or-later
// Writes the small, repetitive files of eight PDF tools: manifest.ts, core.ts,
// ui.ts and ui.css. Each tool's content.md is written by hand and is not
// touched. PDF Studio and the PDF tools with screens of their own are not here.
//
//   node scripts/scaffold-pdf-tools.mjs           writes missing files only
//   node scripts/scaffold-pdf-tools.mjs --force   also overwrites files that differ
//
// Someone may have edited one of those files by hand since the table was last
// changed. So if any file on disk differs from what the table would write,
// nothing at all is written. Use --force when the table is the newer one.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const tools = [
  {
    id: 'merge-pdf',
    name: 'Merge PDF',
    icon: 'arrows-merge',
    mode: 'merge',
    blurb: 'Join several PDFs into one file, in the order you choose.',
    title: 'Merge PDF files into one, without uploading them',
    description: 'Combine PDF files into one document on your own device. Put them in order, name the result and download it. Notes and links are kept. Nothing is uploaded.',
    heading: 'Merge PDF',
    lead: 'Join several PDF files into one. They are combined on this device, so contracts, statements and ID scans are never uploaded.',
    accepts: ['PDF'],
    produces: ['PDF'],
    related: ['pdf-studio', 'organize-pdf', 'split-pdf', 'jpg-to-pdf'],
    drop: ['Drop PDF files here', 'Choose the PDFs to join', 'Add two or more. You can change their order before merging.', 'Choose PDF files'],
  },
  {
    id: 'organize-pdf',
    name: 'Organize PDF',
    icon: 'squares-four',
    mode: 'organize',
    blurb: 'Reorder, turn and remove pages, or mix pages from several PDFs.',
    title: 'Organize PDF pages: reorder, rotate and remove',
    description: 'Rearrange the pages of a PDF on your own device. Move, turn and remove pages, add pages from other files, then save a new PDF. Nothing is uploaded.',
    heading: 'Organize PDF pages',
    lead: 'See every page, then move, turn or remove them. Add pages from other PDFs if you need to. Your file stays on this device.',
    accepts: ['PDF'],
    produces: ['PDF'],
    related: ['pdf-studio', 'merge-pdf', 'delete-pdf-pages', 'rotate-pdf'],
    drop: ['Drop a PDF here', 'Choose a PDF to organize', 'Every page appears as a small picture you can move, turn or remove.', 'Choose PDF files'],
  },
  {
    id: 'add-pages-to-pdf',
    name: 'Add Pages to PDF',
    icon: 'plus-circle',
    mode: 'insert',
    blurb: 'Insert pages from another PDF, or blank pages, exactly where you want them.',
    title: 'Add pages to a PDF: insert pages where you want them',
    description: 'Insert pages from another PDF, or a blank page, at any point in your document. It happens on your own device, and your files are never uploaded.',
    heading: 'Add pages to a PDF',
    lead: 'Open a PDF, press + where the new pages belong, and choose another PDF or a blank page. Your files stay on this device.',
    accepts: ['PDF'],
    produces: ['PDF'],
    related: ['pdf-studio', 'organize-pdf', 'merge-pdf', 'delete-pdf-pages'],
    drop: ['Drop the PDF you want to add pages to', 'Choose the PDF to add pages to', 'Next, you choose where the new pages go.', 'Choose a PDF'],
  },
  {
    id: 'delete-pdf-pages',
    name: 'Delete PDF Pages',
    icon: 'trash',
    mode: 'delete',
    blurb: 'Remove the pages you do not want and save the rest.',
    title: 'Delete pages from a PDF, without uploading it',
    description: 'Remove pages from a PDF on your own device. Tap the pages or type their numbers, then save. Removed pages are truly gone from the new file.',
    heading: 'Delete PDF pages',
    lead: 'Tap the pages you want to remove and save a new PDF without them. The file never leaves this device.',
    accepts: ['PDF'],
    produces: ['PDF'],
    related: ['pdf-studio', 'split-pdf', 'organize-pdf', 'rotate-pdf'],
    drop: ['Drop a PDF here', 'Choose a PDF', 'You will see every page and tap the ones to remove.', 'Choose a PDF'],
  },
  {
    id: 'split-pdf',
    name: 'Split PDF',
    icon: 'scissors',
    mode: 'extract',
    blurb: 'Pull out the pages you need, or split a PDF into several files.',
    title: 'Split PDF: extract pages or split into separate files',
    description: 'Extract pages from a PDF, save every page as its own file, or split it every few pages. It runs on your own device and nothing is uploaded.',
    heading: 'Split PDF',
    lead: 'Take out the pages you need as a new PDF, or split one PDF into several. It all happens on this device.',
    accepts: ['PDF'],
    produces: ['PDF', 'ZIP'],
    related: ['pdf-studio', 'delete-pdf-pages', 'merge-pdf', 'pdf-to-jpg'],
    drop: ['Drop a PDF here', 'Choose a PDF to split', 'Pick pages to pull out, or split the whole file into parts.', 'Choose a PDF'],
  },
  {
    id: 'rotate-pdf',
    name: 'Rotate PDF',
    icon: 'arrow-clockwise',
    mode: 'rotate',
    blurb: 'Turn sideways or upside-down pages the right way, and keep them that way.',
    title: 'Rotate PDF pages and save them the right way up',
    description: 'Turn single pages or a whole PDF and save the result, so it opens the right way up everywhere. It runs on your own device. Nothing is uploaded.',
    heading: 'Rotate PDF',
    lead: 'Tap a page to turn it, or turn every page at once, then save. The PDF stays on this device.',
    accepts: ['PDF'],
    produces: ['PDF'],
    related: ['pdf-studio', 'organize-pdf', 'delete-pdf-pages', 'merge-pdf'],
    drop: ['Drop a PDF here', 'Choose a PDF to rotate', 'Tap any page to turn it a quarter turn.', 'Choose a PDF'],
  },
  {
    id: 'jpg-to-pdf',
    name: 'JPG to PDF',
    icon: 'images',
    mode: 'from-images',
    blurb: 'Turn photos and scans into one PDF, in the order you choose.',
    title: 'JPG to PDF: turn photos into one PDF on your device',
    description: 'Convert JPG, PNG and WebP pictures into one PDF. Reorder and turn them, pick the page size, and download. Your photos are never uploaded.',
    heading: 'JPG to PDF',
    lead: 'Turn photos, scans and screenshots into a single PDF. The pictures are put together on this device and never uploaded.',
    accepts: ['JPG', 'PNG', 'WEBP'],
    produces: ['PDF'],
    related: ['pdf-studio', 'merge-pdf', 'pdf-to-jpg', 'organize-pdf'],
    drop: ['Drop pictures here', 'Choose photos or scans', 'JPG, PNG or WebP. Each picture becomes one page.', 'Choose pictures'],
  },
  {
    id: 'pdf-to-jpg',
    name: 'PDF to JPG',
    icon: 'file-jpg',
    mode: 'to-images',
    blurb: 'Save each page of a PDF as a JPG or PNG picture.',
    title: 'PDF to JPG: save PDF pages as pictures',
    description: 'Convert PDF pages into JPG or PNG pictures on your own device. Choose the pages and the size, then download one picture or all of them in a ZIP.',
    heading: 'PDF to JPG',
    lead: 'Save the pages of a PDF as JPG or PNG pictures. Choose the pages and the size. The file never leaves this device.',
    accepts: ['PDF'],
    produces: ['JPG', 'PNG', 'ZIP'],
    related: ['pdf-studio', 'jpg-to-pdf', 'split-pdf', 'rotate-pdf'],
    drop: ['Drop a PDF here', 'Choose a PDF', 'Each page you select becomes one picture.', 'Choose a PDF'],
  },
];

const q = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const files = [];
const write = (path, text) => files.push({ path, text });

for (const t of tools) {
  const dir = join(root, 'tools', t.id);
  const kinds = [...new Set([...t.accepts, ...t.produces])];

  write(
    join(dir, 'manifest.ts'),
    `// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, ${kinds.join(', ')} } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: ${q(t.id)},
  name: ${q(t.name)},
  family: 'pdf',
  icon: ${q(t.icon)},
  blurb: ${q(t.blurb)},
  title: ${q(t.title)},
  description: ${q(t.description)},
  heading: ${q(t.heading)},
  lead: ${q(t.lead)},
  accepts: [${t.accepts.join(', ')}],
  produces: [${t.produces.join(', ')}],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  related: [${t.related.map(q).join(', ')}],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
`,
  );

  write(
    join(dir, 'core.ts'),
    `// SPDX-License-Identifier: AGPL-3.0-or-later
// ${t.name} does its work with the PDF engine shared by every UseThisKit PDF tool.
// The functions, and their tests, are in packages/pdf-engine.
export { api } from '@usethiskit/pdf-engine/api';
`,
  );

  write(
    join(dir, 'ui.ts'),
    `// SPDX-License-Identifier: AGPL-3.0-or-later
// ${t.name}'s screen: the shared PDF screen, in "${t.mode}" mode, with this tool's own words.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountPdfTool } from '@usethiskit/pdf-engine/workspace';

export function mount(ctx: FrameContext): void {
  mountPdfTool(ctx, {
    mode: ${q(t.mode)},
    name: ${q(t.name)},
    dropTitle: ${q(t.drop[0])},
    touchTitle: ${q(t.drop[1])},
    dropHint: ${q(t.drop[2])},
    dropButton: ${q(t.drop[3])},
  });
}
`,
  );

  write(join(dir, 'ui.css'), `/* SPDX-License-Identifier: AGPL-3.0-or-later */\n@import '@usethiskit/pdf-engine/workspace.css';\n`);
}

// Line endings are not a difference: git may check files out either way.
const same = (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n');
const missing = files.filter((f) => !existsSync(f.path));
const different = files.filter((f) => existsSync(f.path) && !same(readFileSync(f.path, 'utf8'), f.text));

if (different.length && !process.argv.includes('--force')) {
  console.error('Nothing was written. These files differ from what the table in this script would write:');
  for (const f of different) console.error('  ' + relative(root, f.path));
  console.error('Bring the table up to date, or run with --force to overwrite them.');
  process.exit(1);
}

for (const f of [...missing, ...different]) {
  mkdirSync(dirname(f.path), { recursive: true });
  writeFileSync(f.path, f.text);
  console.log('wrote', relative(root, f.path));
}
if (!missing.length && !different.length) console.log(`Nothing to do: all ${files.length} files already match the table.`);
