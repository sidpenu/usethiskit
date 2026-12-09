// SPDX-License-Identifier: AGPL-3.0-or-later
// How hard Compress PDF presses on pictures, as plain arithmetic. It is kept apart from the engine
// so that the tool's screen can describe a setting without loading the engine.

export interface PictureSetting {
  /** The longest side a picture may keep, in dots. */
  side: number;
  /** The JPEG quality it is stored at, 1 to 100. */
  quality: number;
  /**
   * The most dots per inch a picture keeps at the size it is drawn on its page. A photo drawn
   * 2 inches wide at 220 keeps 440 dots across, however many it had.
   */
  dpi: number;
}

/** The settings at the whole steps 1 to 4. Step 0 keeps pictures as they are. */
export const COMPRESS_STEPS: readonly PictureSetting[] = [
  { side: 2400, quality: 82, dpi: 300 },
  { side: 1800, quality: 72, dpi: 220 },
  { side: 1400, quality: 62, dpi: 160 },
  { side: 1100, quality: 52, dpi: 120 },
];
/** Where the slide starts, just above step 0: nearly everything is kept. */
const GENTLEST: PictureSetting = { side: 3200, quality: 90, dpi: 400 };

/**
 * The setting for any point from 0 to 4, also between the whole steps.
 * 0 (or less) means: keep pictures exactly as they are.
 */
export function pictureSetting(step: number): PictureSetting | null {
  if (!(step > 0)) return null;
  const s = Math.min(4, step);
  const lower = Math.floor(s);
  const from = lower === 0 ? GENTLEST : COMPRESS_STEPS[lower - 1];
  const to = COMPRESS_STEPS[Math.min(3, lower)];
  const t = s - lower;
  const between = (a: number, b: number) => Math.round(a + (b - a) * t);
  return { side: between(from.side, to.side), quality: between(from.quality, to.quality), dpi: between(from.dpi, to.dpi) };
}
