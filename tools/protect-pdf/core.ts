// SPDX-License-Identifier: AGPL-3.0-or-later
// Protect PDF does its work with the PDF engine shared by every UseThisKit PDF tool.
// The functions are `protect` and `unprotect` in packages/pdf-engine/src/index.ts, tested in protect.test.ts there.
export { api } from '@usethiskit/pdf-engine/api';
