// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds the two security policies that seal a tool off from the network.
// The design and its evidence are in docs/SECURITY-MODEL.md and experiments/sandbox/RESULTS.md.
// Pure functions, so the same code runs at build time and in tests.

export interface FrameSeal {
  /** Base64 SHA-256 of the frame's one inline script. */
  scriptHash: string;
  /** Base64 SHA-256 of the frame's one inline style sheet. */
  styleHash: string;
  /** True when the tool runs WebAssembly. */
  wasm: boolean;
}

/**
 * The policy written inside the frame document itself.
 * Nothing may be fetched from anywhere: not from other sites, not from UseThisKit.
 */
export function framePolicy(seal: FrameSeal): string {
  return [
    "default-src 'none'",
    `script-src 'sha256-${seal.scriptHash}'${seal.wasm ? " 'wasm-unsafe-eval'" : ''}`,
    `style-src 'sha256-${seal.styleHash}'`,
    'img-src blob: data:',
    'font-src data:',
    'worker-src blob:',
    "connect-src 'none'",
    "frame-src 'none'",
    "media-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

/**
 * The policy of a shell page. A sealed frame inherits it as well as carrying
 * its own, so the shell page must also allow the frame's script and style by
 * hash. `frame-src 'none'` is what stops a frame from navigating anywhere.
 *
 * `pageScripts` are hashes of the page's own small inline scripts, such as the one that applies the
 * remembered full-screen mode before the first paint (docs/ARCHITECTURE.md#full-screen). A frame gains nothing from them:
 * its own policy allows only its own script, and both policies must agree.
 */
export function shellPolicy(seals: FrameSeal[] = [], pageScripts: string[] = []): string {
  const scripts = [...pageScripts.map((h) => ` 'sha256-${h}'`), ...seals.map((s) => ` 'sha256-${s.scriptHash}'`)].join('');
  const styles = seals.map((s) => ` 'sha256-${s.styleHash}'`).join('');
  const wasm = seals.some((s) => s.wasm) ? " 'wasm-unsafe-eval'" : '';
  return [
    "default-src 'none'",
    `script-src 'self'${scripts}${wasm}`,
    `style-src 'self'${styles}`,
    "img-src 'self' blob: data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    // 'self' lets the page register the offline worker (docs/SECURITY-MODEL.md#the-offline-copy). A frame gains nothing from it:
    // its own policy still says blob: only, and both policies must agree.
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "manifest-src 'self'",
    "media-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

/** The permissions a tool frame gets. Scripts only: no same-origin, forms, pop-ups, downloads or navigation. */
export const FRAME_SANDBOX = 'allow-scripts';

/** Headers that cannot be set from inside a page. Written to the host's header file. */
export const SITE_HEADERS: Record<string, string> = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), hid=()',
};

/** Where the offline worker is served from. It must sit at the top of the site to answer for all of it. */
export const OFFLINE_WORKER_PATH = '/sw.js';

/** Headers for the offline worker's own file (docs/SECURITY-MODEL.md#the-offline-copy). Written to the host's header file. */
export const OFFLINE_WORKER_HEADERS: Record<string, string> = {
  // The browser must always ask whether there is a newer worker.
  'Cache-Control': 'no-cache',
  // The worker may fetch from its own site and from nowhere else, and may load no other script.
  'Content-Security-Policy': "default-src 'none'; connect-src 'self'",
};

/** Makes script text safe to place inside a <script> element. Run this before hashing. */
export const escapeInlineScript = (js: string): string => js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

/** Makes CSS text safe to place inside a <style> element. Run this before hashing. */
export const escapeInlineStyle = (css: string): string => css.replace(/<\/(style)/gi, '<\\/$1');
