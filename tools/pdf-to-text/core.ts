// SPDX-License-Identifier: AGPL-3.0-or-later
// PDF to Text does its work with the PDF engine shared by every UseThisKit PDF tool.
// The function is `readWords` in packages/pdf-engine/src/index.ts, tested in words.test.ts there.
// How the pages' words are put together for the box is in words.ts here.
export { api } from '@usethiskit/pdf-engine/api';
