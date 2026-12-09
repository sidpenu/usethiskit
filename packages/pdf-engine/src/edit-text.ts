// SPDX-License-Identifier: AGPL-3.0-or-later
// One question the editor's screen and the engine must answer the same way, kept apart from the engine
// so that the screen can ask it without loading the engine.

/** True when the engine's own Helvetica has every letter of this text: Latin with accents, and common signs. */
export const canDrawAsText = (text: string) => /^[\n -~ -ſ–—‘-„•…€™]*$/.test(text);
