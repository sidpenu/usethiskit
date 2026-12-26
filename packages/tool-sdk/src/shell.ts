// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs in the trusted site page. It creates the sealed frame for a tool, and
// does the few things the frame is not allowed to do itself: fetch the engine
// file, save, share and copy. It passes files along and never reads them.
// No third-party code may ever be added to this file's page (docs/SECURITY-MODEL.md).

import { fetchForPage } from './offline-gate.ts';
import { FRAME_SANDBOX } from './policy.ts';
import { isFrameMessage, type ShellMessage } from './protocol.ts';

/** What a tool page tells the shell about its tool. Written into the page at build time. */
export interface ToolSpec {
  id: string;
  name: string;
  /** Address of the frame document. */
  frame: string;
  /**
   * Engine files. Those marked `onDemand` are fetched only when the frame asks for them, and must match
   * `sha256` (hex), written in at build time, before the frame gets them.
   */
  assets: { name: string; url: string; onDemand?: boolean; sha256?: string; bytes?: number }[];
  /** Extensions the tool is allowed to save, lower case, without the dot. */
  saves: string[];
  /** An editor that fills a phone's screen while it holds the visitor's work (manifest.ts, phoneEditor). */
  phoneEditor?: boolean;
}

const HANDOFF_DB = 'usethiskit-handoff';
const HANDOFF_STORE = 'pending';
const HANDOFF_MAX_AGE = 10 * 60 * 1000;

function openHandoff(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(HANDOFF_DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(HANDOFF_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Some browsers refuse to keep a file in IndexedDB (Safari in a private window does).
// Their cache storage takes one, so that is the second way.
const HANDOFF_CACHE = 'usethiskit-handoff';
const cacheAvailable = () => typeof caches !== 'undefined';

function putInDatabase(tool: string, files: File[]): Promise<void> {
  return openHandoff().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(HANDOFF_STORE, 'readwrite');
        tx.objectStore(HANDOFF_STORE).put({ tool, files, at: Date.now() }, 'next');
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('The browser refused to keep the file.'));
        };
      }),
  );
}

async function putInCache(tool: string, files: File[]): Promise<void> {
  await caches.delete(HANDOFF_CACHE);
  const cache = await caches.open(HANDOFF_CACHE);
  const list = files.map((f) => ({ name: f.name, type: f.type, lastModified: f.lastModified }));
  await cache.put('/__handoff/list', new Response(JSON.stringify({ tool, at: Date.now(), files: list }), { headers: { 'Content-Type': 'application/json' } }));
  await Promise.all(files.map((f, i) => cache.put(`/__handoff/${i}`, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }))));
}

/**
 * Keeps files chosen on one page for the tool page that is about to open.
 * They stay in this browser, on this device, and are deleted as soon as the
 * tool page has taken them.
 */
export async function putHandoff(tool: string, files: File[]): Promise<void> {
  try {
    await putInDatabase(tool, files);
  } catch (error) {
    if (!cacheAvailable()) throw error;
    await putInCache(tool, files);
  }
}

async function takeFromDatabase(tool: string): Promise<File[]> {
  const db = await openHandoff();
  const entry = await new Promise<{ tool: string; files: File[]; at: number } | undefined>((resolve, reject) => {
    const tx = db.transaction(HANDOFF_STORE, 'readwrite');
    const store = tx.objectStore(HANDOFF_STORE);
    const get = store.get('next');
    get.onsuccess = () => {
      store.delete('next');
      resolve(get.result);
    };
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
  db.close();
  if (!entry || entry.tool !== tool || Date.now() - entry.at > HANDOFF_MAX_AGE) return [];
  return entry.files;
}

async function takeFromCache(tool: string): Promise<File[]> {
  if (!cacheAvailable() || !(await caches.has(HANDOFF_CACHE))) return [];
  try {
    const cache = await caches.open(HANDOFF_CACHE);
    const list = await cache.match('/__handoff/list');
    if (!list) return [];
    const meta = (await list.json()) as { tool: string; at: number; files: { name: string; type: string; lastModified: number }[] };
    if (meta.tool !== tool || Date.now() - meta.at > HANDOFF_MAX_AGE) return [];
    const files: File[] = [];
    for (const [i, f] of meta.files.entries()) {
      const hit = await cache.match(`/__handoff/${i}`);
      if (hit) files.push(new File([await hit.blob()], f.name, { type: f.type, lastModified: f.lastModified }));
    }
    return files;
  } finally {
    await caches.delete(HANDOFF_CACHE);
  }
}

/** Takes the files left for this tool, if any, and always deletes what was kept. */
export async function takeHandoff(tool: string): Promise<File[]> {
  const [fromDatabase, fromCache] = await Promise.all([takeFromDatabase(tool).catch(() => []), takeFromCache(tool).catch(() => [])]);
  return fromDatabase.length ? fromDatabase : fromCache;
}

/** Deletes anything kept for a hand-over that never happened. Called when a page without a tool opens. */
export function clearHandoff(): void {
  takeHandoff('').catch(() => {});
}

function safeName(name: string, allowed: string[]): string {
  let clean = String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
  const ext = clean.includes('.') ? clean.slice(clean.lastIndexOf('.') + 1).toLowerCase() : '';
  if (!clean || !allowed.includes(ext)) clean = `${clean.replace(/\.+$/, '') || 'usethiskit-file'}.${allowed[0]}`;
  return clean;
}

function saveBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function deviceCanShareFiles(): boolean {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] });
  } catch {
    return false;
  }
}

/** The main action, repeated at the bottom of the screen when the frame's own button is off screen. */
function actionBar(): { show(label: string, enabled: boolean): void; hide(): void; onClick(handler: () => void): void } {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-primary btn-lg btn-block';
  const bar = document.createElement('div');
  bar.className = 'actionbar';
  bar.hidden = true;
  bar.append(button);
  document.body.append(bar);
  return {
    show(label, enabled) {
      button.textContent = label;
      button.disabled = !enabled;
      bar.hidden = false;
      document.body.classList.add('has-actionbar');
    },
    hide() {
      bar.hidden = true;
      document.body.classList.remove('has-actionbar');
    },
    onClick: (handler) => button.addEventListener('click', handler),
  };
}

export interface MountOptions {
  /** Files to give the tool as soon as it is ready. Without this, files kept by another page are looked for. */
  files?: File[];
}

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');

/** Reads a response to the end, reporting how many bytes have arrived about twenty times in all. */
async function readCounting(response: Response, total: number, progress: (loaded: number, total: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const parts: Uint8Array[] = [];
  let loaded = 0;
  let last = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    // About twenty reports in all, so a slow phone is not kept busy with messages.
    if (total && loaded - last >= total / 20) {
      last = loaded;
      progress(loaded, total);
    }
  }
  const bytes = new Uint8Array(loaded);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  progress(loaded, total || loaded);
  return bytes;
}

/** True when this file is already in one of this site's own caches on this device (the offline copy). */
async function alreadyHeld(url: string): Promise<boolean> {
  try {
    return typeof caches !== 'undefined' && (await caches.match(url, { ignoreVary: true })) !== undefined;
  } catch {
    return false;
  }
}

/** True when this browser can keep the site's offline copy (docs/SECURITY-MODEL.md#the-offline-copy). A private window may not. */
const browserKeepsCopy = () => 'serviceWorker' in navigator && navigator.serviceWorker !== undefined && typeof caches !== 'undefined';

/** A download shorter than this shows no "getting ready" ring at all. */
const RING_AFTER = 400;

/**
 * Fetches an on-demand engine file from this site, reporting progress, and checks it against the
 * fingerprint written into the page at build time. A file that does not match is never handed over.
 */
async function fetchOnDemand(asset: ToolSpec['assets'][number], progress: (loaded: number, total: number) => void, words: { offline: string; wrong: string }): Promise<ArrayBuffer> {
  const offline = words.offline;
  let response: Response;
  try {
    response = await fetchForPage(asset.url);
  } catch {
    throw new Error(offline);
  }
  if (!response.ok || !response.body) throw new Error(offline);
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await readCounting(response, asset.bytes ?? 0, progress);
  } catch {
    throw new Error(offline);
  }
  if (!asset.sha256 || hex(await crypto.subtle.digest('SHA-256', bytes)) !== asset.sha256) throw new Error(words.wrong);
  return bytes.buffer;
}

/** Creates the sealed frame for one tool inside `container`. */
export async function mountTool(container: HTMLElement, spec: ToolSpec, options: MountOptions = {}): Promise<void> {
  const status = container.querySelector<HTMLElement>('[data-tool-status]');
  // The page writes these in its own language (docs/ARCHITECTURE.md#languages). English is the fallback.
  const failedText = container.dataset.msgFailed || 'The tool could not load. Check your connection and reload the page.';
  const engineText = container.dataset.msgEngine || 'The tool could not load its engine. Check your connection and reload the page.';
  const onDemandWords = {
    offline: container.dataset.msgOndemand || 'This part of the tool is downloaded the first time it is used, and the download did not work. Check your connection and try again.',
    wrong: container.dataset.msgOndemandWrong || 'This part of the tool did not arrive as it was built. Reload the page and try again.',
  };
  const fail = (text: string) => {
    container.classList.add('is-failed');
    if (status) status.textContent = text;
  };

  // Start fetching the engine at once. A tool must still work after the connection drops.
  // On a first visit the engine is also left for the offline copy, so it is not downloaded twice.
  // Files the tool needs only on demand wait until the frame asks for them.
  // Its progress is passed on only when it is not already on this device and takes a noticeable time (RING_AFTER),
  // so the frame shows its "getting this tool ready" ring only for a real first download.
  let frameReady = false;
  const latest = new Map<string, { loaded: number; total: number; done: boolean }>();
  let sendProgress: (name: string, loaded: number, total: number) => void = () => {};
  const assetLoads = spec.assets.filter((asset) => !asset.onDemand).map(async (asset) => {
    // The fetch starts at once, before anything is awaited. The offline copy waits only for fetches that
    // have already begun when the page has loaded (offline-gate.ts). When this one began a moment later,
    // after the look into the device's copy below, the worker now and then downloaded the engine a second time.
    const fetching = fetchForPage(asset.url);
    fetching.catch(() => {
      /* reported below, where it is awaited */
    });
    try {
      const held = await alreadyHeld(asset.url);
      const total = asset.bytes ?? 0;
      let now = { loaded: 0, total, done: false };
      let shown = false;
      const show = () => {
        latest.set(asset.name, now);
        if (frameReady) sendProgress(asset.name, now.loaded, now.total);
      };
      // Shown once the download has taken a noticeable time, even if it has stalled. A file that
      // finished sooner, or was already on this device, stays silent.
      const timer = held || !total ? 0 : setTimeout(() => {
        if (now.done) return;
        shown = true;
        show();
      }, RING_AFTER);
      try {
        const response = await fetching;
        if (!response.ok) throw new Error(`status ${response.status}`);
        const bytes = await readCounting(response, total, (loaded, all) => {
          now = { loaded, total: all, done: loaded >= all };
          if (shown) show();
        });
        return { name: asset.name, buffer: bytes.buffer };
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return { name: asset.name, error: engineText };
    }
  });

  let html: string;
  try {
    const response = await fetch(spec.frame);
    if (!response.ok) throw new Error(`status ${response.status}`);
    html = await response.text();
  } catch {
    fail(failedText);
    return;
  }

  const frame = document.createElement('iframe');
  frame.className = 'toolframe__frame';
  frame.title = spec.name;
  frame.setAttribute('sandbox', FRAME_SANDBOX);
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.srcdoc = html;

  const send = (message: ShellMessage, transfer: Transferable[] = []) => frame.contentWindow?.postMessage(message, '*', transfer);
  sendProgress = (name, loaded, total) => send({ usethiskit: 1, type: 'asset-progress', name, loaded, total });
  const bar = actionBar();
  bar.onClick(() => send({ usethiskit: 1, type: 'primary-click' }));
  let busy = false;
  /** On-demand files being fetched or already handed over. A file that failed may be asked for again. */
  const onDemandAsked = new Set<string>();

  addEventListener('beforeunload', (event) => {
    if (busy) event.preventDefault();
  });

  // An editor on a phone (Image Studio): while it holds the visitor's work, the page shows only the tool, edge to
  // edge (html.is-editing, site.css). The browser's Back returns to the normal page, with the work still open, and
  // the tool stays there until it is done with. No new message: it follows "busy", which the tool already sends.
  const root = document.documentElement;
  const narrow = matchMedia('(max-width: 63.99rem)');
  /** True while the page has a history entry of its own for the editor. */
  let editingEntry = false;
  /** Back was pressed in this sitting: the page stays normal until the tool is done. */
  let editingDismissed = false;
  const editing = (on: boolean) => {
    if (!spec.phoneEditor) return;
    if (!on) {
      editingDismissed = false;
      root.classList.remove('is-editing');
      if (editingEntry) {
        editingEntry = false;
        if ((history.state as { usethiskitEditing?: number } | null)?.usethiskitEditing) history.back();
      }
      return;
    }
    if (editingDismissed || !narrow.matches || root.classList.contains('is-editing')) return;
    root.classList.add('is-editing');
    history.pushState({ usethiskitEditing: 1 }, '');
    editingEntry = true;
  };
  addEventListener('popstate', () => {
    if (!editingEntry) return;
    editingEntry = false;
    editingDismissed = true;
    root.classList.remove('is-editing');
  });

  addEventListener('message', async (event) => {
    if (event.source !== frame.contentWindow || !isFrameMessage(event.data)) return;
    const m = event.data;
    switch (m.type) {
      case 'ready': {
        container.classList.add('is-ready');
        send({ usethiskit: 1, type: 'init', canShare: deviceCanShareFiles(), touch: matchMedia('(hover: none) and (pointer: coarse)').matches, keeps: browserKeepsCopy() });
        if (!frameReady) {
          frameReady = true;
          // A download that is still going when the tool appears: show how far it has got.
          for (const [name, p] of latest) if (!p.done) sendProgress(name, p.loaded, p.total);
        }
        for (const load of assetLoads) {
          load.then((result) => {
            if ('buffer' in result && result.buffer) send({ usethiskit: 1, type: 'asset', name: result.name, buffer: result.buffer }, [result.buffer]);
            else send({ usethiskit: 1, type: 'asset-error', name: result.name, message: (result as { error: string }).error });
          });
        }
        const waiting = options.files ?? (await takeHandoff(spec.id));
        if (waiting.length) send({ usethiskit: 1, type: 'files', files: waiting });
        break;
      }
      case 'size':
        if (Number.isFinite(m.height)) frame.style.height = `${Math.max(120, Math.min(40_000, Math.round(m.height)))}px`;
        break;
      case 'save':
        if (m.blob instanceof Blob) saveBlob(safeName(m.name, spec.saves), m.blob);
        break;
      case 'share': {
        if (!(m.blob instanceof Blob)) break;
        const name = safeName(m.name, spec.saves);
        try {
          await navigator.share({ files: [new File([m.blob], name, { type: m.blob.type })] });
        } catch (error) {
          // Closing the share sheet is not an error. Anything else falls back to saving.
          if (!(error instanceof DOMException && error.name === 'AbortError')) saveBlob(name, m.blob);
        }
        break;
      }
      case 'copy':
        send({ usethiskit: 1, type: 'copied', ok: typeof m.text === 'string' ? await copyText(m.text) : false });
        break;
      case 'primary':
        if (m.label && !m.visible) bar.show(String(m.label).slice(0, 60), m.enabled === true);
        else bar.hide();
        break;
      case 'reveal': {
        // Only scroll when the top of the tool is out of sight. Never steal the scroll otherwise.
        const top = frame.getBoundingClientRect().top;
        // While a phone editor fills the screen, at once: a smooth scroll would move its buttons as they are pressed.
        const still = root.classList.contains('is-editing') || matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (top < 0 || top > innerHeight * 0.6) container.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
        break;
      }
      case 'busy':
        busy = m.value === true;
        editing(busy);
        break;
      case 'asset-request': {
        const asset = spec.assets.find((a) => a.onDemand && a.name === m.name);
        if (!asset || onDemandAsked.has(asset.name)) break;
        onDemandAsked.add(asset.name);
        try {
          const buffer = await fetchOnDemand(asset, (loaded, total) => send({ usethiskit: 1, type: 'asset-progress', name: asset.name, loaded, total }), onDemandWords);
          send({ usethiskit: 1, type: 'asset', name: asset.name, buffer }, [buffer]);
        } catch (error) {
          onDemandAsked.delete(asset.name);
          send({ usethiskit: 1, type: 'asset-error', name: asset.name, message: error instanceof Error ? error.message : String(error) });
        }
        break;
      }
    }
  });

  // Files dropped anywhere on the page are passed into the frame.
  addEventListener('dragover', (event) => event.preventDefault());
  addEventListener('drop', (event) => {
    event.preventDefault();
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length) send({ usethiskit: 1, type: 'files', files });
  });

  container.append(frame);
}

/** Finds every tool placeholder on the page and mounts it. */
export function mountAllTools(): void {
  for (const container of document.querySelectorAll<HTMLElement>('[data-tool-spec]')) {
    try {
      mountTool(container, JSON.parse(container.dataset.toolSpec!) as ToolSpec);
    } catch {
      /* a broken spec leaves the placeholder message in place */
    }
  }
}
