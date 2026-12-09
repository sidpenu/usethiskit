// SPDX-License-Identifier: AGPL-3.0-or-later
// Icons are bundled into tool frames as text (see build.mjs, loader ".svg": "text").
/** Each engine file's size in bytes, by name, written into the frame by build.mjs. */
declare const __ASSET_BYTES__: Record<string, number>;

declare module '*.svg' {
  const markup: string;
  export default markup;
}
