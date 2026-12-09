// SPDX-License-Identifier: AGPL-3.0-or-later
// The offline copy (docs/SECURITY-MODEL.md#the-offline-copy). This is the site's service worker: the one
// script that can answer a page's requests when there is no connection.
//
// It is kept small on purpose, and it does four things only:
//   1. When it is installed it fetches a fixed list of the site's own files,
//      checks each one against the fingerprint recorded when the site was
//      built, and keeps them. Of the pages and tool frames, it keeps only the
//      languages the visitor has opened (docs/ARCHITECTURE.md#languages).
//   2. It answers requests for those files from that copy. When a page in a
//      language it does not hold yet is opened, it adds that language's files.
//      A second, shorter list holds large files that only some visitors need,
//      such as the face finder: those are kept the first time a page asks for
//      them, checked in the same way, and carried over to a newer version if
//      they did not change.
//   3. When a newer version takes over, it throws the older copy away.
//   4. It tells a page how complete the copy is, and takes over from an older
//      version when a page that has only just opened asks it to.
//
// It never keeps anything that is not on the list, never answers for another
// site, and never sends anything anywhere. No third-party code may be added to
// this file (docs/SECURITY-MODEL.md): it is trusted at least as much as the shell page.

declare const self: ServiceWorkerGlobalScope;

/** Written in by the build (offline-build.mjs): every file of this version, small files first. */
declare const __OFFLINE__: {
  version: string;
  /** Group: '' for files every page needs, 'en' for English pages and frames, or another language's code. */
  files: [path: string, sha256: string, bytes: number, group: string][];
  /** Every group other than ''. */
  languages: string[];
  /** Files kept only once a page has asked for them (the on-demand engines of docs/ARCHITECTURE.md#finding-faces). They belong to no language. */
  later: [path: string, sha256: string, bytes: number][];
  /** The "page not found" page, if the site has one. */
  notFound: string | null;
};

const LIST = __OFFLINE__;
/** Every version keeps its copy under its own name. Only names with this start belong to the worker. */
const PREFIX = 'usethiskit-site-';
const CACHE = PREFIX + LIST.version;
const wanted = new Map(LIST.files.map(([path, sha256]) => [path, sha256]));
const groupOf = new Map(LIST.files.map(([path, , , group]) => [path, group]));
const wantedLater = new Map(LIST.later.map(([path, sha256]) => [path, sha256]));
/** Files above this size are fetched only once every smaller file has been checked. */
const LARGE = 1024 * 1024;
/** Headers that describe how a file travelled, not the file. They would be wrong for the copy. */
const DROPPED = ['content-encoding', 'content-length', 'transfer-encoding', 'vary'];

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const isTheFile = async (bytes: ArrayBuffer, sha256: string) => hex(await crypto.subtle.digest('SHA-256', bytes)) === sha256;

/** A response made from bytes that were just checked, so what is kept is exactly what was checked. */
function copyOf(bytes: ArrayBuffer, from: Response): Response {
  const headers = new Headers(from.headers);
  for (const name of DROPPED) headers.delete(name);
  return new Response(bytes, { status: 200, headers });
}

/**
 * The file as it is already held on this device, if it is still exactly the same file: kept by an
 * older version of this worker, or left by a page that fetched it a moment ago (offline-gate.ts).
 */
async function fromOlderCopy(path: string, sha256: string): Promise<Response | null> {
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue;
    const hit = await (await caches.open(name)).match(path, { ignoreVary: true });
    if (!hit) continue;
    const bytes = await hit.arrayBuffer();
    if (await isTheFile(bytes, sha256)) return copyOf(bytes, hit);
  }
  return null;
}

async function fromSite(path: string, sha256: string, cache: RequestCache): Promise<Response | null> {
  const response = await fetch(path, { cache });
  // A host may serve the "page not found" page with a status of its own. Every other file must simply be there.
  if (!response.ok && path !== LIST.notFound) throw new Error(`${path}: the site answered ${response.status}`);
  const bytes = await response.arrayBuffer();
  return (await isTheFile(bytes, sha256)) ? copyOf(bytes, response) : null;
}

async function checked(path: string, sha256: string): Promise<Response> {
  const response =
    // A file this device already holds, such as the PDF engine, is not downloaded again.
    (await fromOlderCopy(path, sha256)) ??
    // The browser's ordinary cache may answer this one.
    (await fromSite(path, sha256, 'default')) ??
    // If what it had was out of date, ask the site itself.
    (await fromSite(path, sha256, 'reload'));
  if (!response) throw new Error(`${path}: not the file this version was built with`);
  return response;
}

/** Fetches, checks and keeps a group of files, four at a time. Stops at the first one that is wrong. */
async function keep(cache: Cache, files: typeof LIST.files): Promise<void> {
  const queue = [...files];
  let failed = false;
  const lane = async () => {
    for (let next = queue.shift(); next && !failed; next = queue.shift()) {
      try {
        await cache.put(next[0], await checked(next[0], next[1]));
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all([lane(), lane(), lane(), lane()]);
}

/** The language of a page of this site, from its address: /es/… is Spanish, anything else English. */
function languageOf(address: string): string {
  const first = new URL(address, self.location.origin).pathname.split('/')[1] ?? '';
  return first !== 'en' && LIST.languages.includes(first) ? first : 'en';
}

/** The group of a kept address, also for a file of an older version that this one no longer lists. */
function groupOfKept(path: string): string {
  const listed = groupOf.get(path);
  if (listed !== undefined) return listed;
  const [, first = '', second = ''] = path.split('/');
  if (first !== 'en' && LIST.languages.includes(first)) return first;
  if (first === '_tool') return second !== 'en' && LIST.languages.includes(second) ? second : 'en';
  return path.endsWith('/') ? 'en' : '';
}

/** The files a device keeps for these languages: every shared file, and those languages' own. */
const filesFor = (languages: Set<string>) => LIST.files.filter((file) => file[3] === '' || languages.has(file[3]));

/**
 * The languages to keep when this version is installed: those of the site's pages open now, and those an
 * older copy on this device already held. With neither, English.
 */
async function startingLanguages(): Promise<Set<string>> {
  const out = new Set<string>();
  for (const page of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) out.add(languageOf(page.url));
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue;
    for (const request of await (await caches.open(name)).keys()) {
      const group = groupOfKept(new URL(request.url).pathname);
      if (group) out.add(group);
    }
  }
  if (!out.size) out.add('en');
  return out;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const files = filesFor(await startingLanguages());
      // Small files first. A file that is wrong is then found before anything large is fetched.
      await keep(cache, files.filter((file) => file[2] <= LARGE));
      await keep(cache, files.filter((file) => file[2] > LARGE));
    })().catch(async (error) => {
      // Half a copy is worse than none. Without one, the site simply works from the network as before.
      await caches.delete(CACHE);
      throw error;
    }),
  );
});

/**
 * Files of the second list that this device already holds, kept by an older version or left by a page
 * a moment ago, are carried into this version's copy if they are still exactly the same files. Done
 * when this version takes over, just before the older copies are thrown away.
 */
async function carryOver(): Promise<void> {
  const cache = await caches.open(CACHE);
  for (const [path, sha256] of LIST.later) {
    if (await cache.match(path, { ignoreVary: true })) continue;
    const older = await fromOlderCopy(path, sha256);
    if (older) await cache.put(path, older);
  }
}

/**
 * A file of the second list, asked for by a page for the first time. It is fetched from the site and
 * passed on to the page as it arrives, so the page can show how far the download has got. Alongside,
 * the worker reads the same bytes and keeps them only if they are exactly the file of this version.
 * If they are not, nothing is kept, and the page refuses the file too: it checks the same fingerprint
 * itself before a tool is given the file (shell.ts).
 */
async function keepLater(event: FetchEvent, path: string, sha256: string): Promise<Response> {
  const response = await fetch(event.request);
  if (!response.ok || !response.body) return response;
  const [forPage, forCopy] = response.body.tee();
  event.waitUntil(
    (async () => {
      const bytes = await new Response(forCopy).arrayBuffer();
      if (await isTheFile(bytes, sha256)) await (await caches.open(CACHE)).put(path, copyOf(bytes, response));
    })().catch(() => {
      /* not kept this time: it is fetched again when it is next used */
    }),
  );
  const headers = new Headers(response.headers);
  for (const name of DROPPED) headers.delete(name);
  return new Response(forPage, { status: 200, headers });
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await carryOver().catch(() => {
        /* nothing carried: such a file is simply fetched again when it is next used */
      });
      for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
      // Pages that are already open start using the copy as well.
      await self.clients.claim();
    })(),
  );
});

/** The file from this version's copy. A copy the browser cannot read counts as no copy: the site itself then answers. */
async function kept(path: string): Promise<Response | undefined> {
  try {
    return await (await caches.open(CACHE)).match(path, { ignoreVary: true });
  } catch {
    return undefined;
  }
}

/** A language being added to the copy, so that two pages asking at once share one download. */
const adding = new Map<string, Promise<void>>();

/**
 * Adds a language's own files to the copy, checked like every other file. One wrong file and that
 * language's files are taken out again. The rest of the copy is not touched.
 */
function addLanguage(language: string): Promise<void> {
  const running = adding.get(language);
  if (running) return running;
  const work = (async () => {
    if (!(await caches.has(CACHE))) return;
    const cache = await caches.open(CACHE);
    const have = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
    const missing = LIST.files.filter((file) => file[3] === language && !have.has(file[0]));
    if (!missing.length) return;
    try {
      await keep(cache, missing.filter((file) => file[2] <= LARGE));
      await keep(cache, missing.filter((file) => file[2] > LARGE));
    } catch {
      for (const file of missing) await cache.delete(file[0]);
    }
  })().finally(() => adding.delete(language));
  adding.set(language, work);
  return work;
}

async function notFound(): Promise<Response> {
  const page = LIST.notFound ? await kept(LIST.notFound) : undefined;
  return page ? new Response(page.body, { status: 404, statusText: 'Not Found', headers: page.headers }) : Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (wanted.has(url.pathname)) {
    // If the browser has thrown the copy away, the site itself can still answer.
    event.respondWith(kept(url.pathname).then((copy) => copy ?? fetch(request)));
    // A page in a language this device does not hold yet: that language is added after the page is answered.
    const group = groupOf.get(url.pathname);
    if (request.mode === 'navigate' && group) event.waitUntil(addLanguage(group));
    return;
  }
  const later = wantedLater.get(url.pathname);
  if (later) {
    event.respondWith(kept(url.pathname).then((copy) => copy ?? keepLater(event, url.pathname, later)));
    return;
  }
  // Anything else is left to the browser, except opening a page: that must not end in a
  // browser error only because there is no connection.
  if (request.mode !== 'navigate') return;
  if (wanted.has(`${url.pathname}/`)) {
    // Addresses always end with a slash (docs/SEARCH-GUIDE.md#addresses). The host sends people there, and so does the copy.
    event.respondWith(Response.redirect(`${url.pathname}/${url.search}`, 308));
    return;
  }
  event.respondWith(fetch(request).catch(notFound));
});

self.addEventListener('message', (event) => {
  const message = event.data as { usethiskitOffline?: unknown; type?: unknown } | null;
  if (!message || message.usethiskitOffline !== 1) return;
  if (message.type === 'status') {
    // How much of this version is kept for the page that asks: the shared files and the page's own language.
    // The page shows "ready" only when all of them are. Its language is read from its address, which the
    // browser gives, so the question carries nothing (docs/ARCHITECTURE.md#languages).
    const language = event.source && 'url' in event.source ? languageOf(event.source.url) : 'en';
    event.waitUntil(
      (async () => {
        // Only the first list counts: the second is kept as it is used, and is not needed for "ready".
        if (await caches.has(CACHE)) await addLanguage(language);
        const have = (await caches.has(CACHE)) ? new Set((await (await caches.open(CACHE)).keys()).map((request) => new URL(request.url).pathname)) : new Set<string>();
        const needed = filesFor(new Set([language]));
        event.ports[0]?.postMessage({ usethiskitOffline: 1, version: LIST.version, files: needed.length, kept: needed.filter((file) => have.has(file[0])).length });
      })(),
    );
  } else if (message.type === 'take-over') {
    // Asked by a page that has only just opened, when this version is installed and an older one is
    // still in charge. Refused while any page other than the one asking is open: it may be in the
    // middle of something. The page is told the answer, so it knows whether a switch is coming.
    const asking = event.source && 'id' in event.source ? event.source.id : null;
    event.waitUntil(
      (async () => {
        const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const agreed = pages.every((page) => page.id === asking);
        event.ports[0]?.postMessage({ usethiskitOffline: 1, takingOver: agreed });
        // Not waited for: the browser completes it only once the older worker has gone quiet.
        if (agreed) void self.skipWaiting();
      })(),
    );
  }
});

export {};
