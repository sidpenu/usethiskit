// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JSON_FILE, TEXT } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'json-formatter',
  name: 'JSON Formatter',
  family: 'data',
  icon: 'brackets-curly',
  blurb: 'Format, check and minify JSON without changing your numbers.',
  title: 'JSON Formatter and Validator that keeps big numbers exact',
  description: 'Paste JSON to format, check and minify it. Large numbers stay exactly as written, mistakes are explained in plain words, and nothing is uploaded.',
  heading: 'JSON Formatter',
  lead: 'Paste JSON to tidy it, check it or shrink it. Big numbers stay exactly as you wrote them, and your data never leaves this device.',
  accepts: [JSON_FILE, TEXT],
  produces: [JSON_FILE],
  needs: { wasm: false, assets: [] },
  status: 'ready',
  related: ['merge-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'JSONTestSuite (test files only)', license: 'MIT', url: 'https://github.com/nst/JSONTestSuite' }],
});
