// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'delete-pdf-pages',
  name: 'Delete PDF Pages',
  family: 'pdf',
  icon: 'trash',
  blurb: 'Remove the pages you do not want and save the rest.',
  title: 'Delete pages from a PDF, without uploading it',
  description: 'Remove pages from a PDF on your own device. Tap the pages or type their numbers, then save. Removed pages are truly gone from the new file.',
  heading: 'Delete PDF pages',
  lead: 'Tap the pages you want to remove and save a new PDF without them. The file never leaves this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'split-pdf', 'organize-pdf', 'rotate-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
