// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'redact-pdf',
  name: 'Redact PDF',
  family: 'pdf',
  icon: 'eye-slash',
  blurb: 'Black out text in a PDF so that it is really gone, not just covered.',
  title: 'Redact a PDF: remove text for good, not just cover it',
  description: 'Black out names and numbers in a PDF. The text under each box is removed from the file and checked, so copy and search cannot find it. Nothing is uploaded.',
  heading: 'Redact PDF',
  lead: 'Cover what others should not read. The text under each box is taken out of the file itself, and the saved copy is checked. Your PDF never leaves this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'blur-image', 'delete-pdf-pages', 'split-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
