// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF, JPG, PNG, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'pdf-to-jpg',
  name: 'PDF to JPG',
  family: 'pdf',
  icon: 'file-jpg',
  blurb: 'Save each page of a PDF as a JPG or PNG picture.',
  title: 'PDF to JPG: save PDF pages as pictures',
  description: 'Convert PDF pages into JPG or PNG pictures on your own device. Choose the pages and the size, then download one picture or all of them in a ZIP.',
  heading: 'PDF to JPG',
  lead: 'Save the pages of a PDF as JPG or PNG pictures. Choose the pages and the size. The file never leaves this device.',
  accepts: [PDF],
  produces: [JPG, PNG, ZIP],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'jpg-to-pdf', 'split-pdf', 'rotate-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
