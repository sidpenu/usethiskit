// SPDX-License-Identifier: AGPL-3.0-or-later
// Convert Image's worker has one job: opening a HEIC photo, which browsers other than Safari cannot do.
// It is the worker HEIC to JPG uses (packages/heic-decoder/src/api.ts). JPG, PNG and WebP never come
// here: the browser opens them.
export { api } from '@usethiskit/heic-decoder/api';
