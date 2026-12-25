// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'protect-pdf',
  name: 'Protect PDF',
  family: 'pdf',
  icon: 'lock-key',
  blurb: 'Lock a PDF with a password, or remove the password from one.',
  title: 'Protect a PDF with a password, or remove the password',
  description: 'Lock a PDF so it cannot be opened without a password, or remove the password from one you can open. The file and the password never leave your device.',
  heading: 'Protect PDF',
  lead: 'Lock a PDF with a password before you send it, or take the password off one you can already open. The file and the password never leave this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  related: ['unlock-pdf', 'pdf-studio', 'redact-pdf', 'remove-pdf-metadata', 'password-generator'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
