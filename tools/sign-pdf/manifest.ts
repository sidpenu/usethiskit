// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'sign-pdf',
  name: 'Sign PDF',
  family: 'pdf',
  icon: 'signature',
  blurb: 'Put your signature on a PDF: draw it, type it, or use a photo of it.',
  title: 'Sign PDF: put your signature on a PDF, on your device',
  description: 'Draw your signature with a finger or a mouse, type it, or use a photo of it. Place it on the page and save. Your PDF and your signature are never uploaded.',
  heading: 'Sign PDF',
  lead: 'Sign a form or a letter without printing it. Draw your signature, type it or use a photo of it, then tap the page where it belongs. The PDF and the signature never leave this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['edit-pdf', 'pdf-studio', 'protect-pdf', 'merge-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
