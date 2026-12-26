// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'add-pages-to-pdf',
  name: 'Add Pages to PDF',
  family: 'pdf',
  icon: 'plus-circle',
  blurb: 'Insert pages from another PDF, or blank pages, exactly where you want them.',
  title: 'Add pages to a PDF: insert pages where you want them',
  description: 'Insert pages from another PDF, or a blank page, at any point in your document. It happens on your own device, and your files are never uploaded.',
  heading: 'Add pages to a PDF',
  lead: 'Open a PDF, press + where the new pages belong, and choose another PDF or a blank page. Your files stay on this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'organize-pdf', 'merge-pdf', 'delete-pdf-pages'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
