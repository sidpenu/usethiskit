// SPDX-License-Identifier: AGPL-3.0-or-later
// Remove PDF Metadata does its work with the PDF engine shared by every UseThisKit PDF tool.
// The functions are `details` and `cleanDetails` in packages/pdf-engine/src/index.ts, tested in details.test.ts there.
export { api } from '@usethiskit/pdf-engine/api';
