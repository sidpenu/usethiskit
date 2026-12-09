// SPDX-License-Identifier: AGPL-3.0-or-later
// The UseThisKit mark and colours: one place that the site, the icons and the
// brand files are all drawn from (scripts/make-icons.mjs, docs/brand).
//
// The mark is a U-shaped container, a check coming out of it, and three rays.
// It follows the concept the owner approved (docs/brand/README.md), redrawn as plain
// geometry: one thickness for the container, true arcs, and round ends. Every
// shape below is worked out from the numbers at the top, so the mark can be
// adjusted here and nowhere else.

export const BRAND = {
  name: 'UseThisKit',
  /** The two halves of the name. The second is set in the primary colour. */
  nameParts: ['UseThis', 'Kit'],
  primary: '#2563EB',
  rays: '#299CF0',
  ink: '#111827',
  /** The same two blues, lightened for dark backgrounds. */
  primaryOnDark: '#60A5FA',
  raysOnDark: '#7DD3FC',
} as const;

/** The mark is drawn on a square of this size. */
export const MARK_SIZE = 512;

const n = (value: number) => Number(value.toFixed(2));

/** A bar with round ends, as a filled outline. */
function bar(x1: number, y1: number, x2: number, y2: number, width: number): string {
  const r = width / 2;
  const length = Math.hypot(x2 - x1, y2 - y1);
  const nx = (-(y2 - y1) / length) * r;
  const ny = ((x2 - x1) / length) * r;
  return `M${n(x1 + nx)} ${n(y1 + ny)}L${n(x2 + nx)} ${n(y2 + ny)}A${r} ${r} 0 0 0 ${n(x2 - nx)} ${n(y2 - ny)}L${n(x1 - nx)} ${n(y1 - ny)}A${r} ${r} 0 0 0 ${n(x1 + nx)} ${n(y1 + ny)}Z`;
}

// ---------- the container: an open box with soft corners ----------
/** The walls, and the floor, which is a little heavier so the box sits firmly. */
const WALL = 72;
const FLOOR = 80;
const LEFT = 48;
const RIGHT = 398;
const BOTTOM = 472;
/** The left wall stands taller than the right one, which is cut back to let the check out. */
const TOP_LEFT = 150;
const TOP_RIGHT = 218;
const SOFT = 36;
const TIGHT = 9;
/** The right wall's inner corner is cut at 45 degrees, in line with the check. */
const CUT = 52;
const EASE = 8;
const D = n(EASE * Math.SQRT1_2);
/** How full the bottom corners are: 0.55 would be a quarter circle, more is squarer. */
const FULL = 0.64;
const OUT = { wide: 160, tall: 154 };
const IN = { wide: 95, tall: 78 };
const X1 = LEFT + WALL;
const X2 = RIGHT - WALL;
const Y_FLOOR = BOTTOM - FLOOR;
const Y_OUT = BOTTOM - OUT.tall;
const Y_IN = Y_FLOOR - IN.tall;

const container = [
  // the left wall, from its soft outer corner
  `M${LEFT} ${TOP_LEFT + SOFT}`,
  `A${SOFT} ${SOFT} 0 0 1 ${LEFT + SOFT} ${TOP_LEFT}`,
  `H${X1 - TIGHT}`,
  `A${TIGHT} ${TIGHT} 0 0 1 ${X1} ${TOP_LEFT + TIGHT}`,
  // down the inside, across the floor, and up
  `V${Y_IN}`,
  `C${X1} ${n(Y_IN + FULL * IN.tall)} ${n(X1 + IN.wide - FULL * IN.wide)} ${Y_FLOOR} ${X1 + IN.wide} ${Y_FLOOR}`,
  `H${X2 - IN.wide}`,
  `C${n(X2 - IN.wide + FULL * IN.wide)} ${Y_FLOOR} ${X2} ${n(Y_IN + FULL * IN.tall)} ${X2} ${Y_IN}`,
  // the right wall, with its cut corner
  `V${TOP_RIGHT + CUT + EASE}`,
  `Q${X2} ${TOP_RIGHT + CUT} ${n(X2 + D)} ${n(TOP_RIGHT + CUT - D)}`,
  `L${n(X2 + CUT - D)} ${n(TOP_RIGHT + D)}`,
  `Q${X2 + CUT} ${TOP_RIGHT} ${X2 + CUT + EASE} ${TOP_RIGHT}`,
  `H${RIGHT - TIGHT}`,
  `A${TIGHT} ${TIGHT} 0 0 1 ${RIGHT} ${TOP_RIGHT + TIGHT}`,
  // down the outside, under the floor, and back up
  `V${Y_OUT}`,
  `C${RIGHT} ${n(Y_OUT + FULL * OUT.tall)} ${n(RIGHT - OUT.wide + FULL * OUT.wide)} ${BOTTOM} ${RIGHT - OUT.wide} ${BOTTOM}`,
  `H${LEFT + OUT.wide}`,
  `C${n(LEFT + OUT.wide - FULL * OUT.wide)} ${BOTTOM} ${LEFT} ${n(Y_OUT + FULL * OUT.tall)} ${LEFT} ${Y_OUT}`,
  'Z',
].join('');

// ---------- the check: two bars at a right angle ----------
const CHECK = 44;
const ELBOW = { x: 220, y: 278 };
const check = bar(ELBOW.x - 40, ELBOW.y - 40, ELBOW.x, ELBOW.y, CHECK) + bar(ELBOW.x, ELBOW.y, ELBOW.x + 99, ELBOW.y - 99, CHECK);

// ---------- the rays: three short bars above the tip of the check ----------
const RAY = 33;
const ray = (x: number, y: number, degrees: number, half: number) => {
  const a = (degrees * Math.PI) / 180;
  return bar(x - half * Math.cos(a), y + half * Math.sin(a), x + half * Math.cos(a), y - half * Math.sin(a), RAY);
};
const rays = ray(325, 73, 86, 23) + ray(393, 96, 46, 25) + ray(430, 156, 12, 23);

/** The three parts of the mark, as SVG path data on a 512 by 512 square. */
export const MARK = { container, check, rays } as const;

export interface MarkColours {
  /** The container and the check. */
  body?: string;
  rays?: string;
}

/** The three paths of the mark, for placing inside another SVG. */
export function markPaths({ body = BRAND.primary, rays: rayColour = BRAND.rays }: MarkColours = {}): string {
  return `<path fill="${body}" d="${MARK.container}"/><path fill="${body}" d="${MARK.check}"/><path fill="${rayColour}" d="${MARK.rays}"/>`;
}

/** The mark alone, as a complete SVG picture. */
export function markSvg(colours: MarkColours = {}, size?: number): string {
  const dimensions = size ? ` width="${size}" height="${size}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_SIZE} ${MARK_SIZE}"${dimensions} role="img" aria-label="${BRAND.name}"><title>${BRAND.name}</title>${markPaths(colours)}</svg>`;
}

/**
 * The app icon: the mark in white on the primary colour.
 * `radius` rounds the corners (0 fills the square, for icons the device crops itself).
 * `inset` shrinks the mark, for icons that get cropped to a circle.
 */
export function appIconSvg({ radius = 0, inset = 0.15, size }: { radius?: number; inset?: number; size?: number } = {}): string {
  const scale = 1 - inset * 2;
  const shift = n((MARK_SIZE * (1 - scale)) / 2);
  const dimensions = size ? ` width="${size}" height="${size}"` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_SIZE} ${MARK_SIZE}"${dimensions} role="img" aria-label="${BRAND.name}"><title>${BRAND.name}</title>` +
    `<rect width="${MARK_SIZE}" height="${MARK_SIZE}" rx="${radius}" fill="${BRAND.primary}"/>` +
    `<g transform="translate(${shift} ${shift}) scale(${scale})">${markPaths({ body: '#FFFFFF', rays: BRAND.raysOnDark })}</g></svg>`
  );
}
