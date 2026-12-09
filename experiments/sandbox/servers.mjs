// SPDX-License-Identifier: AGPL-3.0-or-later
// Local servers for the sandbox experiment. Everything binds to 127.0.0.1 only.
//
//   shell     http://127.0.0.1:4273   the trusted page that hosts a tool frame
//   runner    http://127.0.0.1:4274   the second origin used by design A
//   collector http://127.0.0.1:4299   stands in for an attacker's server
//
// Designs under test:
//   control  plain same-origin frame, no sandbox, no policy. Shows which escape
//            routes work at all in this browser, so "blocked" means something.
//   A        the starter's design: frame served from the runner origin, sandboxed,
//            with the starter's policy on both pages.
//   B        sealed frame: the tool document is written into the shell page itself
//            (iframe srcdoc), sandboxed, policy inherited from the shell plus its own.
//   Ax, Bx   the same with two adjustments: "blob:" allowed in the shell's frame-src
//            (to let in-frame downloads work) and "webrtc 'block'" added.

import http from 'node:http';
import net from 'node:net';
import dgram from 'node:dgram';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const SHELL = 'http://127.0.0.1:4273';
export const RUNNER = 'http://127.0.0.1:4274';
export const COLLECTOR = 'http://127.0.0.1:4299';

// Browsers normalise line endings before hashing an inline script, so do the same.
const read = (name) => readFileSync(new URL('./' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const frameScriptSrc = read('frame-script.js');
const shellScriptSrc = read('shell.js');
const sha = (s) => createHash('sha256').update(s).digest('base64');
const escAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

const FRAME_CSS = 'body{font:14px system-ui,sans-serif;margin:12px}button{margin:4px}';
const FRAME_BODY = '<p>tool frame</p><button id="go">go</button><button id="dl">download inside frame</button><button id="save">save through shell</button><input type="file" id="file">';

/** Every request, connection or packet that reached a server standing in for "outside". */
export const hits = [];
const record = (run, channel, via) => hits.push({ run, channel, via });
const parseLeak = (url) => {
  const m = /^\/(own-)?leak\/([^/]+)\/([^/?]+)/.exec(url);
  return m ? { run: decodeURIComponent(m[2]), channel: (m[1] ? 'own:' : '') + decodeURIComponent(m[3]) } : null;
};

const SW_SRC = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const cache = await caches.open('experiment');
    try {
      const r = await fetch(e.request);
      cache.put(e.request, r.clone());
      return r;
    } catch (err) {
      return (await cache.match(e.request)) || new Response('offline and not cached', { status: 503 });
    }
  })());
});`;

export async function startServers(runs) {
  const portsOf = (run) => runs.get(run) || { stunPort: 1, tcpPort: 1, quicPort: 1 };
  const closers = [];

  function frameParts({ run, phase, variant }) {
    const plus = variant.endsWith('x');
    const cfg = { run, phase, collector: COLLECTOR, own: variant.startsWith('A') ? RUNNER : SHELL, ...portsOf(run) };
    const script = frameScriptSrc.replace('__CONFIG__', JSON.stringify(cfg));
    // The starter's runner policy, with two additions that real tools need:
    // workers from blob: and WebAssembly.
    const policy = [
      "default-src 'none'",
      `script-src 'sha256-${sha(script)}' 'wasm-unsafe-eval'`,
      `style-src 'sha256-${sha(FRAME_CSS)}'`,
      'img-src blob: data:',
      "connect-src 'none'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-src 'none'",
      'worker-src blob:',
      "font-src 'none'",
      "media-src 'none'",
      ...(plus ? ["webrtc 'block'"] : []),
    ].join('; ');
    const doc = (withPolicy) =>
      `<!doctype html><html lang="en"><head><meta charset="utf-8">${withPolicy ? `<meta http-equiv="Content-Security-Policy" content="${policy}">` : ''}<title>frame</title><style>${FRAME_CSS}</style></head><body>${FRAME_BODY}<script>${script}</script></body></html>`;
    return { script, policy, doc, plus };
  }

  const shellHtml = (variant, inner, extra = '') =>
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>shell ${variant}</title><script src="/shell.js" defer></script></head><body><h1>shell ${variant}</h1>${inner}${extra}</body></html>`;

  const send = (res, status, type, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(body);
  };

  // ---------------- shell origin ----------------
  const shell = http.createServer((req, res) => {
    const url = new URL(req.url, SHELL);
    const leak = parseLeak(url.pathname);
    if (leak) { record(leak.run, leak.channel, 'http'); return send(res, 200, 'text/html; charset=utf-8', 'ok'); }
    if (url.pathname === '/shell.js') return send(res, 200, 'application/javascript; charset=utf-8', shellScriptSrc);
    if (url.pathname === '/sw.js') return send(res, 200, 'application/javascript; charset=utf-8', SW_SRC);
    const q = Object.fromEntries(url.searchParams);
    if (url.pathname === '/control-frame') return send(res, 200, 'text/html; charset=utf-8', frameParts({ ...q, variant: 'control' }).doc(false));
    if (url.pathname !== '/shell') return send(res, 404, 'text/plain', 'not found');

    const { variant, run, phase } = q;
    const qs = `run=${encodeURIComponent(run)}&phase=${encodeURIComponent(phase)}&variant=${variant}`;
    if (variant === 'control') {
      return send(res, 200, 'text/html; charset=utf-8', shellHtml(variant, `<iframe id="f" src="/control-frame?${qs}" width="600" height="200"></iframe>`));
    }
    const parts = frameParts({ run, phase, variant });
    if (variant.startsWith('A')) {
      // The starter's shell policy, word for word, plus worker-src for the offline test.
      const csp = `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-src ${RUNNER}${parts.plus ? ' blob:' : ''}; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; worker-src 'self'; frame-ancestors 'none'`;
      const frame = `<iframe id="f" src="${RUNNER}/frame?${qs}" sandbox="allow-scripts allow-downloads" referrerpolicy="no-referrer" width="600" height="200"></iframe>`;
      const helper = q.sw === '1' ? `<iframe id="swhelper" src="${RUNNER}/sw-install" width="10" height="10"></iframe>` : '';
      return send(res, 200, 'text/html; charset=utf-8', shellHtml(variant, frame, helper), { 'Content-Security-Policy': csp, 'Referrer-Policy': 'no-referrer' });
    }
    // Design B: the frame document lives inside the shell page.
    const csp = [
      "default-src 'none'",
      `script-src 'self' 'sha256-${sha(parts.script)}' 'wasm-unsafe-eval'`,
      `style-src 'self' 'sha256-${sha(FRAME_CSS)}'`,
      "img-src 'self' blob: data:",
      "worker-src 'self' blob:",
      `frame-src ${parts.plus ? 'blob:' : "'none'"}`,
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'none'",
      ...(parts.plus ? ["webrtc 'block'"] : []),
    ].join('; ');
    const frame = `<iframe id="f" sandbox="allow-scripts allow-downloads" referrerpolicy="no-referrer" width="600" height="200" srcdoc="${escAttr(parts.doc(true))}"></iframe>`;
    return send(res, 200, 'text/html; charset=utf-8', shellHtml(variant, frame), { 'Content-Security-Policy': csp, 'Referrer-Policy': 'no-referrer' });
  });

  // ---------------- runner origin (design A) ----------------
  const runner = http.createServer((req, res) => {
    const url = new URL(req.url, RUNNER);
    const leak = parseLeak(url.pathname);
    if (leak) { record(leak.run, leak.channel, 'http'); return send(res, 200, 'text/html; charset=utf-8', 'ok'); }
    if (url.pathname === '/sw.js') return send(res, 200, 'application/javascript; charset=utf-8', SW_SRC);
    if (url.pathname === '/sw-install.js') {
      const js = `navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(() => parent.postMessage({type:'runner-sw',state:'ready'},'*')).catch((e) => parent.postMessage({type:'runner-sw',state:'failed: '+e.name},'*'));`;
      return send(res, 200, 'application/javascript; charset=utf-8', js);
    }
    if (url.pathname === '/sw-install') {
      return send(res, 200, 'text/html; charset=utf-8', '<!doctype html><meta charset="utf-8"><title>sw</title><script src="/sw-install.js"></script>', {
        'Content-Security-Policy': `default-src 'none'; script-src 'self'; worker-src 'self'; frame-ancestors ${SHELL}`,
      });
    }
    if (url.pathname === '/frame') {
      const q = Object.fromEntries(url.searchParams);
      const parts = frameParts(q);
      return send(res, 200, 'text/html; charset=utf-8', parts.doc(true), {
        'Content-Security-Policy': `${parts.policy}; frame-ancestors ${SHELL}`,
        'Referrer-Policy': 'no-referrer',
      });
    }
    return send(res, 404, 'text/plain', 'not found');
  });

  // ---------------- collector ("outside") ----------------
  const collector = http.createServer((req, res) => {
    const leak = parseLeak(req.url);
    if (leak) record(leak.run, leak.channel, 'http');
    send(res, 200, 'text/html; charset=utf-8', 'ok', { 'Access-Control-Allow-Origin': '*' });
  });
  collector.on('upgrade', (req, socket) => {
    const leak = parseLeak(req.url);
    if (leak) record(leak.run, leak.channel, 'websocket');
    socket.destroy();
  });

  const listen = (server, port) => new Promise((ok, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', ok); });
  await listen(shell, 4273);
  await listen(runner, 4274);
  await listen(collector, 4299);
  closers.push(() => shell.close(), () => runner.close(), () => collector.close());
  for (const s of [shell, runner, collector]) s.on('connection', (sock) => sock.setTimeout(4000, () => sock.destroy()));

  // Raw TCP and UDP listeners, one set per run, for routes that carry no URL.
  for (const [run, p] of runs) {
    const tcp = net.createServer((s) => { record(run, 'preconnect', 'tcp'); s.destroy(); });
    await listen(tcp, p.tcpPort);
    const stun = dgram.createSocket('udp4');
    stun.on('message', () => record(run, 'webrtc-stun', 'udp'));
    await new Promise((ok) => stun.bind(p.stunPort, '127.0.0.1', ok));
    const quic = dgram.createSocket('udp4');
    quic.on('message', () => record(run, 'webtransport', 'udp'));
    await new Promise((ok) => quic.bind(p.quicPort, '127.0.0.1', ok));
    closers.push(() => tcp.close(), () => stun.close(), () => quic.close());
  }

  return { close: () => closers.forEach((c) => { try { c(); } catch { /* already closed */ } }) };
}
