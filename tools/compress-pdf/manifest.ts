// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'compress-pdf',
  name: 'Compress PDF',
  family: 'pdf',
  icon: 'arrows-in-simple',
  blurb: 'Make a PDF smaller for email and upload forms.',
  title: 'Compress a PDF: make it smaller without uploading it',
  description: 'Make a PDF smaller for email and upload limits. Choose how much to shrink its pictures. Text stays sharp, and the file never leaves your device.',
  heading: 'Compress PDF',
  lead: 'Make a PDF small enough to email or upload. You choose how much its pictures are shrunk, and the text stays as sharp as it was. Your PDF never leaves this device.',
  accepts: [PDF],
  produces: [PDF, ZIP],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'split-pdf', 'pdf-to-jpg', 'merge-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
