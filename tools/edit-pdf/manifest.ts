// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'edit-pdf',
  name: 'Edit PDF',
  family: 'pdf',
  icon: 'text-aa',
  blurb: 'Type on a PDF, add a picture or a signature, and white out a part.',
  title: 'Edit PDF: add text, a picture or signature, white out parts',
  description: 'Type on any page of a PDF, place a picture or your signature, and cover parts with white. Good for forms you cannot type into. Nothing is uploaded.',
  heading: 'Edit PDF',
  lead: 'Type on a PDF, place a picture or your signature, and white out what should not show. Handy for forms that cannot be typed into. Your PDF never leaves this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['sign-pdf', 'pdf-studio', 'redact-pdf', 'organize-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
