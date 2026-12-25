// SPDX-License-Identifier: AGPL-3.0-or-later
// Makes a photo of a paper page look like a scan: no colour, the paper white, the ink dark.
// Plain sums on the dots of a picture, with no screen and no PDF engine, so they run anywhere
// and are tested in scanlook.test.ts. It does not straighten a page or take a shadow off it.

/** 'photo' leaves the picture as it is. */
export type ScanLook = 'photo' | 'grey' | 'ink';

/** How light a dot is, 0 to 255, as the eye weighs red, green and blue. */
const light = (r: number, g: number, b: number) => (r * 299 + g * 587 + b * 114) / 1000;

/**
 * Where the paper and the ink are on the scale of light: the level below which the darkest
 * 2 in 100 dots fall (ink), and the level above which the lightest 3 in 10 fall (paper).
 * A page is mostly paper, so the second is a safe guess at the paper's own grey.
 */
export function levels(rgba: Uint8ClampedArray | Uint8Array): { ink: number; paper: number } {
  const counts = new Uint32Array(256);
  const total = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) counts[Math.round(light(rgba[i], rgba[i + 1], rgba[i + 2]))]++;
  const at = (share: number) => {
    let seen = 0;
    for (let level = 0; level < 256; level++) {
      seen += counts[level];
      if (seen >= total * share) return level;
    }
    return 255;
  };
  const ink = at(0.02);
  const paper = at(0.7);
  // A picture of one flat grey has no ink and paper to tell apart: it is left as light as it is.
  return paper - ink < 24 ? { ink: 0, paper: 255 } : { ink, paper };
}

/**
 * Changes the dots in place. 'grey' spreads the picture's light from its ink to its paper over the
 * whole scale, so the paper turns white and the writing dark, with soft edges kept. 'ink' goes
 * further: nearly everything becomes pure black or pure white, as a photocopy does.
 */
export function applyLook(rgba: Uint8ClampedArray, look: ScanLook): void {
  if (look === 'photo') return;
  const { ink, paper } = levels(rgba);
  const span = Math.max(1, paper - ink);
  const table = new Uint8ClampedArray(256);
  for (let level = 0; level < 256; level++) {
    let v = (level - ink) / span;
    v = Math.min(1, Math.max(0, v));
    // For 'ink': a steep step around the middle. Dots in between keep a little grey, so letters stay smooth.
    if (look === 'ink') v = Math.min(1, Math.max(0, (v - 0.4) / 0.25));
    table[level] = Math.round(v * 255);
  }
  for (let i = 0; i < rgba.length; i += 4) {
    const v = table[Math.round(light(rgba[i], rgba[i + 1], rgba[i + 2]))];
    rgba[i] = v;
    rgba[i + 1] = v;
    rgba[i + 2] = v;
  }
}
