// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JSON_FILE, TEXT, type FileKind } from '@usethiskit/tool-sdk/manifest';

export const CSV: FileKind = { label: 'CSV', mime: 'text/csv', ext: ['csv', 'tsv'] };

export default defineTool({
  id: 'csv-to-json',
  name: 'CSV to JSON',
  family: 'data',
  icon: 'table',
  blurb: 'Turn a spreadsheet export into JSON, or JSON into a table, without changing the data.',
  title: 'CSV to JSON and JSON to CSV, with IDs and codes kept exact',
  description: 'Convert CSV to JSON and JSON to CSV. Long IDs, leading zeros and phone numbers stay exactly as written. Nothing is uploaded.',
  heading: 'CSV to JSON',
  lead: 'Turn a table exported from a spreadsheet into JSON, or JSON back into a table. Codes, IDs and phone numbers stay exactly as written, and your data never leaves this device.',
  accepts: [CSV, JSON_FILE, TEXT],
  produces: [JSON_FILE, CSV],
  needs: { wasm: false, assets: [] },
  status: 'ready',
  related: ['json-formatter'],
  license: 'AGPL-3.0-or-later',
  credits: [],
});
