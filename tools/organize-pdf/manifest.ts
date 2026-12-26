// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'organize-pdf',
  name: 'Organize PDF',
  family: 'pdf',
  icon: 'squares-four',
  blurb: 'Reorder, turn and remove pages, or mix pages from several PDFs.',
  title: 'Organize PDF pages: reorder, rotate and remove',
  description: 'Rearrange the pages of a PDF on your own device. Move, turn and remove pages, add pages from other files, then save a new PDF. Nothing is uploaded.',
  heading: 'Organize PDF pages',
  lead: 'See every page, then move, turn or remove them. Add pages from other PDFs if you need to. Your file stays on this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'merge-pdf', 'delete-pdf-pages', 'rotate-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
