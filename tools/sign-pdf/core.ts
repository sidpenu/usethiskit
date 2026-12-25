// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign PDF does its work with the PDF engine shared by every UseThisKit PDF tool.
// The function is `addToPages` in packages/pdf-engine/src/index.ts (called `edit` in the worker),
// tested in edit.test.ts and keep.test.ts there. Where a signature goes is worked out in place.ts.
export { api } from '@usethiskit/pdf-engine/api';
