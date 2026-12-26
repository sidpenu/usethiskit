// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, PNG, WEBP, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'jpg-to-pdf',
  name: 'JPG to PDF',
  family: 'pdf',
  icon: 'images',
  blurb: 'Turn photos and scans into one PDF, in the order you choose.',
  title: 'JPG to PDF: turn photos into one PDF on your device',
  description: 'Convert JPG, PNG and WebP pictures into one PDF. Reorder and turn them, pick the page size, and download. Your photos are never uploaded.',
  heading: 'JPG to PDF',
  lead: 'Turn photos, scans and screenshots into a single PDF. The pictures are put together on this device and never uploaded.',
  accepts: [JPG, PNG, WEBP],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['scan-to-pdf', 'pdf-studio', 'merge-pdf', 'pdf-to-jpg'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
