// SPDX-License-Identifier: AGPL-3.0-or-later
// NOT A REAL TOOL. It plays a tool that has turned hostile, so the browser
// tests can prove the sealed frame holds. It is built only for tests
// (build.mjs --with-test-tools) and never reaches the public site.
import { defineTool, TEXT } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'hostile',
  name: 'Hostile test tool',
  family: 'pdf',
  icon: 'shield-check',
  blurb: 'Tries to send data out of the sealed frame. For tests only.',
  title: 'Hostile test tool',
  description: 'A test-only tool that tries every known way to send data out of the sealed frame, so the tests can show that none of them works.',
  heading: 'Hostile test tool',
  lead: 'For tests only. This page is never published.',
  accepts: [TEXT],
  produces: [TEXT],
  needs: { wasm: false, assets: [] },
  status: 'test',
  related: [],
  license: 'AGPL-3.0-or-later',
  credits: [],
});
