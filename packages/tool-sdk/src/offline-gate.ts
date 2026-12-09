// SPDX-License-Identifier: AGPL-3.0-or-later
// A meeting point between the shell (shell.ts) and the offline copy (offline.ts).
//
// On a first visit to a tool page, the page itself fetches the tool's engine, which is large.
// A moment later the offline worker would fetch the very same file again for its copy. To avoid
// that second download, the page leaves what it fetched in a place where the worker looks first,
// and the worker is not started until the page has finished. The worker still checks the file
// against its fingerprint, exactly as it checks a file it fetched itself (docs/SECURITY-MODEL.md#the-offline-copy).

/**
 * Where the page leaves a file for the offline worker. The name starts the way the worker's own
 * copies do (offline-sw.ts), so the worker looks here, and deletes it once it has taken over.
 */
export const OFFLINE_FETCHED = 'usethiskit-site-fetched';

/** The longest the offline worker waits for the page's own fetches. */
const PATIENCE = 60_000;

const pending: Promise<void>[] = [];

/** True when this browser has no offline copy yet, so one is about to be made. */
async function copyIsStillToBeMade(): Promise<boolean> {
  if (typeof caches === 'undefined' || !('serviceWorker' in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  return !registration?.active;
}

/**
 * Fetches a file for the page. On a first visit, a copy of the answer is left for the offline
 * worker, and the worker is held back until this fetch is over.
 */
export function fetchForPage(url: string): Promise<Response> {
  let release!: () => void;
  pending.push(new Promise<void>((done) => (release = done)));
  return fetch(url).then(
    async (response) => {
      if (response.ok && (await copyIsStillToBeMade().catch(() => false))) {
        const copy = response.clone();
        caches
          .open(OFFLINE_FETCHED)
          .then((cache) => cache.put(url, copy))
          .catch(() => {
            /* a private window may refuse: the worker then simply fetches the file itself */
          })
          .then(release);
      } else {
        release();
      }
      return response;
    },
    (error) => {
      release();
      throw error;
    },
  );
}

/** Resolves once every fetch the page started with fetchForPage is over, or after a minute at most. */
export function pageFetchesAreOver(): Promise<void> {
  return Promise.race([Promise.all(pending).then(() => undefined), new Promise<void>((done) => setTimeout(done, PATIENCE))]);
}
