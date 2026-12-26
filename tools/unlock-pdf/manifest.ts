// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, PDF } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'unlock-pdf',
  name: 'Unlock PDF',
  family: 'pdf',
  icon: 'lock-key-open',
  blurb: 'Remove the password from a PDF you know the password for.',
  title: 'Unlock PDF: remove the password you know, on your device',
  description: 'Type the password of your PDF once and save a copy that opens without it. It needs the password and does not break into files. Nothing is uploaded.',
  heading: 'Unlock PDF',
  lead: 'Tired of typing the same password every time you open a statement or a payslip? Type it once here and save a copy that opens freely. The file and the password never leave this device.',
  accepts: [PDF],
  produces: [PDF],
  needs: { wasm: true, assets: [{ name: 'mupdf', package: 'mupdf', file: 'dist/mupdf-wasm.wasm' }] },
  status: 'ready',
  // On a phone, the tool is an editor that fills the screen while a file is open (docs/DESIGN.md).
  phoneEditor: true,
  related: ['protect-pdf', 'pdf-studio', 'merge-pdf', 'compress-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'MuPDF', license: 'AGPL-3.0-or-later', url: 'https://mupdf.com' }],
});
