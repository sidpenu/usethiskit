// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, PNG, WEBP, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'scan-to-pdf',
  name: 'Scan to PDF',
  family: 'pdf',
  icon: 'scan',
  blurb: 'Turn photos of paper pages into one clean PDF, like a scanner does.',
  title: 'Scan to PDF: photos of pages into one PDF, on your device',
  description: 'Photograph the pages of a letter, a receipt or a contract and make one PDF from them, in grey or black and white like a scan. The photos are never uploaded.',
  heading: 'Scan to PDF',
  lead: 'No scanner at hand? Photograph each page with your phone and get one PDF that looks scanned: no colour cast, white paper, dark writing. The photos never leave this device.',
  accepts: [JPG, PNG, WEBP],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['jpg-to-pdf', 'compress-pdf', 'pdf-studio', 'sign-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
