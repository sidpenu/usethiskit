// SPDX-License-Identifier: AGPL-3.0-or-later
// Serves the built site the way a static host would: the files in
// apps/web/dist plus the headers from its _headers file. Used by the browser
// tests and the screenshot tool, and handy for trying the real build:
//
//   pnpm build && node scripts/serve.mjs          (http://localhost:4180)

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DIST = resolve(root, 'apps/web/dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
};

/** Reads the small subset of the _headers format that the build writes. */
function readHeaderRules(dist) {
  const file = join(dist, '_headers');
  if (!existsSync(file)) return [];
  const rules = [];
  let current = null;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!line.startsWith(' ')) {
      current = { pattern: line.trim(), headers: {} };
      rules.push(current);
    } else if (current) {
      const i = line.indexOf(':');
      current.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return rules;
}

const matches = (pattern, path) => (pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : path === pattern);

/**
 * Starts the server. Port 0 picks a free port. `dist` is the built site to serve:
 * the offline tests serve a changed copy of it from another folder. `delay`, for those tests only,
 * holds a file back for a number of milliseconds before it is sent, to make a slow connection.
 */
export function startServer(port = 4180, host = '127.0.0.1', { dist = DIST, delay = () => 0 } = {}) {
  dist = resolve(dist);
  /** Requests the hostile test tool managed to make to this server. Always empty unless a test is attacking. */
  const leaks = [];
  /** Every address asked for, in order. The offline tests read it to see what was fetched again. */
  const asked = [];
  const rules = readHeaderRules(dist);
  const server = http.createServer((req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    // For the browser tests only: a hostile test tool tries to reach this address. Whatever arrives is
    // remembered, so the test can ask. A real host has no such address and simply answers "not found".
    if (path.startsWith('/own-leak/')) {
      leaks.push(req.url);
      res.writeHead(204).end();
      return;
    }
    if (path === '/__own-leaks') {
      res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' }).end(JSON.stringify(leaks));
      return;
    }
    asked.push(path);
    // Where two rules set the same header, both values are sent, joined by a comma, as static hosts do.
    const headers = {};
    for (const rule of rules) {
      if (!matches(rule.pattern, path)) continue;
      for (const [name, value] of Object.entries(rule.headers)) headers[name] = name in headers ? `${headers[name]}, ${value}` : value;
    }

    let file = join(dist, path.endsWith('/') ? path + 'index.html' : path);
    const inside = file === dist || file.startsWith(dist + sep);
    if (inside && existsSync(file) && statSync(file).isDirectory()) {
      // Addresses always end with a slash (docs/SEARCH-GUIDE.md#addresses).
      res.writeHead(308, { Location: path + '/' }).end();
      return;
    }
    if (!inside || !existsSync(file)) {
      const notFound = join(dist, '404.html');
      res.writeHead(404, { ...headers, 'Content-Type': MIME['.html'] });
      if (existsSync(notFound)) createReadStream(notFound).pipe(res);
      else res.end('Not found');
      return;
    }
    const send = () => {
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Content-Length': statSync(file).size, ...headers });
      createReadStream(file).pipe(res);
    };
    const wait = delay(path);
    if (wait > 0) setTimeout(send, wait);
    else send();
  });
  return new Promise((ok) =>
    server.listen(port, host, () =>
      ok({
        server,
        origin: `http://${host === '127.0.0.1' ? 'localhost' : host}:${server.address().port}`,
        asked,
        close: () => new Promise((done) => server.close(done)),
        /** Switches the server off at once, open connections included. */
        stop: () =>
          new Promise((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      }),
    ),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4180);
  const { origin } = await startServer(port, process.env.HOST || '127.0.0.1');
  console.log(`Serving apps/web/dist at ${origin}`);
}
