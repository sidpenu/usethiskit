// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF, TEXT } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'pdf-to-text',
  name: 'PDF to Text',
  family: 'pdf',
  icon: 'file-text',
  blurb: 'Take the words out of a PDF, to copy or save as a text file.',
  title: 'PDF to Text: copy the words out of a PDF, on your device',
  description: 'Take the words out of a PDF, page by page. Copy them or save them as a .txt file. It says so when a PDF is a scan with no words in it. Nothing is uploaded.',
  heading: 'PDF to Text',
  lead: 'Get the words of a PDF as plain text you can copy, search and paste anywhere. One page or the whole document. The PDF never leaves this device.',
  accepts: [PDF],
  produces: [TEXT],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-to-jpg', 'split-pdf', 'compress-pdf', 'pdf-studio'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
