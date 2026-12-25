// SPDX-License-Identifier: AGPL-3.0-or-later
// Watermark PDF does its work with the PDF engine shared by every UseThisKit PDF tool.
// The functions are `watermark` and `watermarkPreview` in packages/pdf-engine/src/index.ts, tested in
// watermark.test.ts and keep.test.ts there. Where the words go is worked out in watermark-place.ts.
export { api } from '@usethiskit/pdf-engine/api';
