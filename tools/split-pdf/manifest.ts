// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'split-pdf',
  name: 'Split PDF',
  family: 'pdf',
  icon: 'scissors',
  blurb: 'Pull out the pages you need, or split a PDF into several files.',
  title: 'Split PDF: extract pages or split into separate files',
  description: 'Extract pages from a PDF, save every page as its own file, or split it every few pages. It runs on your own device and nothing is uploaded.',
  heading: 'Split PDF',
  lead: 'Take out the pages you need as a new PDF, or split one PDF into several. It all happens on this device.',
  accepts: [PDF],
  produces: [PDF, ZIP],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'delete-pdf-pages', 'merge-pdf', 'pdf-to-jpg'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
