// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'rotate-pdf',
  name: 'Rotate PDF',
  family: 'pdf',
  icon: 'arrow-clockwise',
  blurb: 'Turn sideways or upside-down pages the right way, and keep them that way.',
  title: 'Rotate PDF pages and save them the right way up',
  description: 'Turn single pages or a whole PDF and save the result, so it opens the right way up everywhere. It runs on your own device. Nothing is uploaded.',
  heading: 'Rotate PDF',
  lead: 'Tap a page to turn it, or turn every page at once, then save. The PDF stays on this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['pdf-studio', 'organize-pdf', 'delete-pdf-pages', 'merge-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
