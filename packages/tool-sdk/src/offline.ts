// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs in every site page. It asks the browser to keep an offline copy of the
// site (the worker in offline-sw.ts), and shows a note once that copy is
// complete. The site works the same without it: a private window or an old
// browser simply has no copy. See docs/SECURITY-MODEL.md#the-offline-copy.

import { pageFetchesAreOver } from './offline-gate.ts';
import { OFFLINE_WORKER_PATH } from './policy.ts';

/** What the offline worker answers when asked how complete its copy is. */
export interface OfflineStatus {
  usethiskitOffline: 1;
  version: string;
  files: number;
  kept: number;
}

/**
 * A switch to a new version reloads this page only if it comes this soon after the page asked
 * for it. A switch that comes later leaves the page as it is.
 */
const PROMPT = 2000;
/** How long the page leaves the older worker alone once a switch has been agreed. */
const HOLD = 40_000;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Sends the worker a question and waits for its answer: a few seconds, or longer for `status`, which a worker
 * answers only once it has added the page's language to the copy (docs/ARCHITECTURE.md#languages).
 */
function ask<T>(worker: ServiceWorker, type: 'status' | 'take-over', wait = 5000): Promise<T | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), wait);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data as T);
    };
    worker.postMessage({ usethiskitOffline: 1, type }, [channel.port2]);
  });
}

/** Shows every "ready offline" note on the page, once the whole copy is kept. */
async function showWhenKept(registration: ServiceWorkerRegistration): Promise<void> {
  const status = registration.active ? await ask<OfflineStatus>(registration.active, 'status', 180_000) : null;
  if (!status || status.kept < status.files) return;
  // For the tests, and for anyone looking at the page with developer tools.
  document.documentElement.dataset.offline = 'ready';
  document.documentElement.dataset.offlineVersion = status.version;
  for (const note of document.querySelectorAll<HTMLElement>('[data-offline-ready]')) note.hidden = false;
}

export function startOffline(): void {
  if (!('serviceWorker' in navigator)) return;
  const workers = navigator.serviceWorker;

  // "Quiet": the page has loaded, and a tool on it has fetched its engine. Nothing more is on its way.
  // Making the copy waits for that, so it never competes with the page, and the engine is not
  // downloaded a second time.
  const quiet = new Promise<void>((done) => {
    if (document.readyState === 'complete') done();
    else addEventListener('load', () => done(), { once: true });
  }).then(pageFetchesAreOver);

  // Has anyone started to use this page? A click inside a tool's frame does not reach this page.
  // Losing focus to the frame does.
  let touched = false;
  for (const type of ['pointerdown', 'keydown', 'drop', 'change', 'blur']) addEventListener(type, () => (touched = true), { capture: true, once: true });
  const started = () => touched || document.querySelector('.toolframe.is-ready') !== null;

  // A newer version of the site may have finished downloading earlier, and be waiting for the older
  // one to let go. A page that has only just opened, and that nobody has touched, is the safe moment
  // to switch. The page is then loaded again, so that all of it comes from the new copy.
  const servedByWorker = workers.controller !== null;
  let askedAt = Number.NEGATIVE_INFINITY;
  let switched!: () => void;
  const versionChanged = new Promise<void>((done) => (switched = done));
  workers.addEventListener('controllerchange', () => {
    // On a first visit this only means the worker has begun to answer for the page.
    if (!servedByWorker) return;
    switched();
    if (!started() && performance.now() - askedAt < PROMPT) location.reload();
    // Otherwise the page stays, loaded from the old copy while the new one answers. It says so,
    // and the homepage then opens a tool with an ordinary page load (home-drop.ts).
    else document.documentElement.dataset.offlineStale = 'true';
  });

  const takeOver = workers
    .getRegistration()
    .then(async (registration) => {
      // Only a version that was already waiting when this page opened. One that finishes downloading
      // later waits for the next page, so a page that has been open for a while is never reloaded.
      const waiting = registration?.waiting;
      if (!waiting || !servedByWorker) return;
      await quiet;
      if (waiting.state !== 'installed' || started()) return;
      askedAt = performance.now();
      const answer = await ask<{ takingOver: boolean }>(waiting, 'take-over');
      if (!answer?.takingOver) return;
      // A browser lets the older worker stop before the new one takes over. Anything this page asked
      // of the older worker now would wake it again, and the switch would wait for it to go quiet
      // once more, which takes about half a minute in Chromium. So the page stays silent meanwhile.
      await Promise.race([versionChanged, sleep(HOLD)]);
    })
    .catch(() => {});

  Promise.all([quiet, takeOver])
    .then(() => workers.register(OFFLINE_WORKER_PATH, { scope: '/', updateViaCache: 'none' }))
    .then(() => workers.ready)
    .then(showWhenKept)
    .catch(() => {
      /* no copy this time: the site works from the network, as it always has */
    });
}
