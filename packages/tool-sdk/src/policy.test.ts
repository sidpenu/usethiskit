// SPDX-License-Identifier: AGPL-3.0-or-later
// The security policies are text, and one wrong word opens a door. These tests pin
// down the words that matter (docs/SECURITY-MODEL.md, docs/SECURITY-MODEL.md#the-offline-copy).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FRAME_SANDBOX, OFFLINE_WORKER_HEADERS, OFFLINE_WORKER_PATH, SITE_HEADERS, framePolicy, shellPolicy, type FrameSeal } from './policy.ts';

const seal: FrameSeal = { scriptHash: 'c2NyaXB0', styleHash: 'c3R5bGU=', wasm: true };
const parts = (policy: string) => new Map(policy.split('; ').map((part) => [part.slice(0, part.indexOf(' ')), part.slice(part.indexOf(' ') + 1)]));

test('a tool frame may connect to nothing and load nothing', () => {
  const policy = parts(framePolicy(seal));
  assert.equal(policy.get('default-src'), "'none'");
  assert.equal(policy.get('connect-src'), "'none'");
  assert.equal(policy.get('frame-src'), "'none'");
  assert.equal(policy.get('form-action'), "'none'");
  assert.equal(policy.get('script-src'), "'sha256-c2NyaXB0' 'wasm-unsafe-eval'");
  // Its own worker is made from text it already holds. It may load no worker from the site, the offline worker included.
  assert.equal(policy.get('worker-src'), 'blob:');
  const text = framePolicy(seal);
  assert.ok(!text.includes("'self'"), 'a frame is allowed nothing from the site itself');
  assert.ok(!text.includes('unsafe-inline'));
  assert.ok(!/https?:/.test(text));
});

test("a page's own inline script is allowed by its hash only, and adds nothing else", () => {
  const policy = parts(shellPolicy([seal], ['cGFnZQ==']));
  assert.equal(policy.get('script-src'), "'self' 'sha256-cGFnZQ==' 'sha256-c2NyaXB0' 'wasm-unsafe-eval'");
  assert.equal(policy.get('style-src'), "'self' 'sha256-c3R5bGU='");
  assert.ok(!shellPolicy([seal], ['cGFnZQ==']).includes('unsafe-inline'));
});

test('a frame without an engine may not start WebAssembly', () => {
  assert.equal(parts(framePolicy({ ...seal, wasm: false })).get('script-src'), "'sha256-c2NyaXB0'");
  assert.ok(!shellPolicy([{ ...seal, wasm: false }]).includes('wasm-unsafe-eval'));
});

test('a site page allows its own files, the sealed frames it lists, and nothing from elsewhere', () => {
  const text = shellPolicy([seal]);
  const policy = parts(text);
  assert.equal(policy.get('default-src'), "'none'");
  assert.equal(policy.get('script-src'), "'self' 'sha256-c2NyaXB0' 'wasm-unsafe-eval'");
  assert.equal(policy.get('style-src'), "'self' 'sha256-c3R5bGU='");
  assert.equal(policy.get('connect-src'), "'self'");
  // A frame can never be sent to an address.
  assert.equal(policy.get('frame-src'), "'none'");
  // 'self' is there for the offline worker only. blob: is for the frames' own workers.
  assert.equal(policy.get('worker-src'), "'self' blob:");
  assert.ok(!text.includes('unsafe-inline'));
  assert.ok(!/(^|[\s;])'unsafe-eval'/.test(text));
  assert.ok(!/https?:/.test(text));
  assert.ok(!text.includes('*'));
});

test('the offline worker may fetch from its own site only, and is always checked for a newer version', () => {
  assert.equal(OFFLINE_WORKER_PATH, '/sw.js');
  assert.equal(OFFLINE_WORKER_HEADERS['Cache-Control'], 'no-cache');
  const policy = parts(OFFLINE_WORKER_HEADERS['Content-Security-Policy']);
  assert.equal(policy.get('default-src'), "'none'");
  assert.equal(policy.get('connect-src'), "'self'");
  assert.equal(policy.size, 2, 'nothing else is allowed, so no other script can be loaded into it');
});

test('a frame gets scripts and nothing else, and the site cannot be framed by another', () => {
  assert.equal(FRAME_SANDBOX, 'allow-scripts');
  assert.equal(SITE_HEADERS['Content-Security-Policy'], "frame-ancestors 'none'");
  assert.equal(SITE_HEADERS['Referrer-Policy'], 'no-referrer');
});
