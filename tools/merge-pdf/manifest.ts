// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'merge-pdf',
  name: 'Merge PDF',
  family: 'pdf',
  icon: 'arrows-merge',
  blurb: 'Join several PDFs into one file, in the order you choose.',
  title: 'Merge PDF files into one, without uploading them',
  description: 'Combine PDF files into one document on your own device. Put them in order, name the result and download it. Notes and links are kept. Nothing is uploaded.',
  heading: 'Merge PDF',
  lead: 'Join several PDF files into one. They are combined on this device, so contracts, statements and ID scans are never uploaded.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'organize-pdf', 'split-pdf', 'jpg-to-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
