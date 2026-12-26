// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'watermark-pdf',
  name: 'Watermark PDF',
  family: 'pdf',
  icon: 'stamp',
  blurb: 'Put words such as "Copy" or your name across every page of a PDF.',
  title: 'Watermark PDF: put words across every page, on your device',
  description: 'Write "Copy", "Draft" or a name and date across every page of a PDF. Choose the size, slant, strength and place, and see it before you save. Nothing is uploaded.',
  heading: 'Watermark PDF',
  lead: 'Mark a PDF before you send it: "Copy", "Draft", or the name of the person it is for, across every page. You see the result before you save, and the PDF never leaves this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['protect-pdf', 'edit-pdf', 'sign-pdf', 'pdf-studio'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
