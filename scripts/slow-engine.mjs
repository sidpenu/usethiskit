// SPDX-License-Identifier: AGPL-3.0-or-later
// A server in front of the built site that sends the engine files slowly, a piece at a time, the way a
// slow connection does. Every other file passes through as it is. Used by the browser test of the
// "getting this tool ready" ring (tests/e2e/ready-ring.spec.ts) and by the screenshots of it, so the
// ring is seen filling for real in every browser, not imitated.

import http from 'node:http';

/** Engine files fetched with a tool's page, and those fetched only when asked for (the face finder). */
const SLOW = /^\/_(engine|ondemand)\//;
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length']);

/**
 * Starts the slow server.
 * @param {string} upstream The origin of the real server, such as http://127.0.0.1:4180.
 * @param {{ pieces?: number, every?: number, pauseAt?: number }} [options] An engine file is sent in
 *   `pieces` pieces, one every `every` ms. With `pauseAt` (0 to 1), sending stops there until `release()`.
 */
export function startSlowServer(upstream, { pieces = 40, every = 60, pauseAt } = {}) {
  /** Paths of the engine files sent, in order. */
  const slowed = [];
  let release = () => {};
  const released = new Promise((done) => (release = done));
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', upstream);
      // Only what the site's answer depends on. The browser's own connection headers stay here.
      const headers = request.headers.accept ? { accept: String(request.headers.accept) } : {};
      const answer = await fetch(url, { method: request.method, headers, redirect: 'manual' });
      const out = {};
      answer.headers.forEach((value, name) => {
        if (!HOP.has(name)) out[name] = value;
      });
      if (!SLOW.test(url.pathname) || !answer.ok || request.method !== 'GET') {
        const body = Buffer.from(await answer.arrayBuffer());
        response.writeHead(answer.status, { ...out, 'content-length': String(body.length) });
        response.end(request.method === 'HEAD' ? undefined : body);
        return;
      }
      slowed.push(url.pathname);
      const body = Buffer.from(await answer.arrayBuffer());
      response.writeHead(answer.status, { ...out, 'content-length': String(body.length) });
      const size = Math.ceil(body.length / pieces);
      let paused = pauseAt === undefined;
      for (let at = 0; at < body.length; at += size) {
        if (!paused && at >= body.length * pauseAt) {
          paused = true;
          await released;
        }
        if (response.destroyed) return;
        response.write(body.subarray(at, Math.min(body.length, at + size)));
        await sleep(every);
      }
      response.end();
    } catch {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    }
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
      resolve({
        origin: `http://127.0.0.1:${port}`,
        slowed,
        release: () => release(),
        stop: () => new Promise((done) => {
          release();
          server.closeAllConnections?.();
          server.close(() => done(undefined));
        }),
      });
    });
  });
}
