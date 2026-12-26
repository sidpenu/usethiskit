// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'pdf-studio',
  name: 'PDF Studio',
  family: 'pdf',
  icon: 'file-pdf',
  blurb: 'Join, arrange, compress, clean and lock a PDF in one place, with one save.',
  title: 'PDF Studio: edit, combine, compress and lock a PDF in one go',
  description: 'Open one PDF or several. Move, turn and remove pages, then make the file smaller, remove hidden details and lock it. One save, and nothing is uploaded.',
  heading: 'PDF Studio',
  lead: 'Everything for one PDF in one place. Join files, arrange the pages, then compress, clean and lock the result, and save once. Your files never leave this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  related: ['split-pdf', 'pdf-to-jpg', 'jpg-to-pdf'],
  layout: 'workspace',
  // On a phone, once a PDF is open, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  standout: true,
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
