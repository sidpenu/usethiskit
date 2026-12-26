// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'remove-pdf-metadata',
  name: 'Remove PDF Metadata',
  family: 'pdf',
  icon: 'seal-check',
  blurb: 'See who wrote a PDF and with what, and save a copy without those details.',
  title: 'Remove metadata from a PDF: author, dates and hidden details',
  description: 'See what a PDF says about itself: author, title, programs used, dates and attached files. Save a copy without them. Pages stay the same. Nothing is uploaded.',
  heading: 'Remove PDF Metadata',
  lead: 'A PDF can name its author, the program it was written in and the day it was made. See what yours says, and save a copy without it. Your PDF never leaves this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'redact-pdf', 'remove-photo-location', 'protect-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
