// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs in the page inside a tool's sealed frame. It gives the tool's screen two
// things: a `host` for everything the frame is not allowed to do itself (save,
// share, copy, load an engine file) and an `engine` for the worker that does
// the processing. Only UseThisKit's own reviewed code may run here (docs/SECURITY-MODEL.md).

import type { FrameMessage, ShellMessage, WorkerReply } from './protocol.ts';
import { ToolError } from './protocol.ts';
import { LANG, t } from './i18n.ts';
import { engineArrived, engineFailed, engineProgress, setKeepsCopy } from './engine-status.ts';

export interface PrimaryAction {
  label: string;
  enabled: boolean;
  run: () => void;
  /** The button inside the frame. While it is on screen, the shell hides its own copy. */
  element: HTMLElement;
}

export interface Host {
  /** True when the device can share files through its share sheet. */
  readonly canShare: boolean;
  /** True on touch-first devices, where there is no drag and drop. */
  readonly touch: boolean;
  /** Save a file to the device. Call this from a click. */
  save(name: string, data: Uint8Array | string, mime: string): void;
  /** Open the device's share sheet with a file. Call this from a click. */
  share(name: string, data: Uint8Array | string, mime: string): void;
  copy(text: string): Promise<boolean>;
  /** A large engine file. The shell fetches it, because the frame may not. */
  asset(name: string): Promise<ArrayBuffer>;
  /**
   * An engine file the manifest marks `onDemand`: asks the shell to fetch it now. `onProgress` hears how
   * many bytes have arrived. If the fetch fails, calling this again asks again.
   */
  load(name: string, onProgress?: (loaded: number, total: number) => void): Promise<ArrayBuffer>;
  /** Files handed over from outside the frame. */
  onFiles(handler: (files: File[]) => void): void;
  /** Tell the shell which button is the main action, or null when there is none. */
  primary(action: PrimaryAction | null): void;
  /** True while the tool holds the user's work, so the shell can warn before leaving. */
  busy(value: boolean): void;
  /** Bring the top of the tool back into view, after its screen changed a lot. */
  reveal(): void;
}

export interface CallOptions {
  onProgress?: (fraction: number, note: string) => void;
  transfer?: Transferable[];
}

export interface Engine {
  call<T>(method: string, args?: unknown, options?: CallOptions): Promise<T>;
  /** Stop whatever the worker is doing and start a fresh one. */
  restart(): void;
}

export interface FrameContext {
  root: HTMLElement;
  host: Host;
  engine: Engine;
}

export type Mount = (ctx: FrameContext) => void;

/**
 * Starts a worker from script text, for a tool that needs a second worker: an engine it fetched on
 * demand with `host.load`. The worker runs under the frame's policy, like the tool's own worker.
 */
export const startWorker = (source: string): Engine => createEngine(source);

/** The size in bytes of one of this tool's engine files, as built, or 0 if it has none of that name. */
export const engineFileBytes = (name: string): number => (typeof __ASSET_BYTES__ === 'object' && __ASSET_BYTES__[name]) || 0;

function createEngine(source: string): Engine {
  type Pending = { resolve: (value: any) => void; reject: (error: Error) => void; onProgress?: CallOptions['onProgress'] };
  const pending = new Map<number, Pending>();
  let worker: Worker;
  let next = 1;
  let url = '';

  const start = () => {
    url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    // A classic worker: Chromium does not start module workers from blob: addresses in a sandboxed frame.
    worker = new Worker(url);
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      const reply = event.data;
      const entry = pending.get(reply.id);
      if (!entry) return;
      if (reply.kind === 'progress') {
        entry.onProgress?.(reply.fraction, reply.note);
        return;
      }
      pending.delete(reply.id);
      if (reply.kind === 'done') entry.resolve(reply.result);
      else entry.reject(new ToolError(reply.code, reply.message));
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      const error = new ToolError('worker-failed', t('The tool stopped unexpectedly. Reload the page and try again.'));
      for (const entry of pending.values()) entry.reject(error);
      pending.clear();
    };
  };
  const stop = () => {
    worker.terminate();
    URL.revokeObjectURL(url);
    const error = new ToolError('cancelled', t('Cancelled.'));
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  };
  start();

  return {
    call(method, args, options = {}) {
      return new Promise((resolve, reject) => {
        const id = next++;
        pending.set(id, { resolve, reject, onProgress: options.onProgress });
        worker.postMessage({ id, method, args }, options.transfer ?? []);
      });
    },
    restart() {
      stop();
      start();
    },
  };
}

function createHost(): { host: Host; whenInit: Promise<void> } {
  const post = (message: FrameMessage, transfer: Transferable[] = []) => parent.postMessage(message, '*', transfer);
  const assets = new Map<string, { promise: Promise<ArrayBuffer>; resolve: (b: ArrayBuffer) => void; reject: (e: Error) => void }>();
  const assetEntry = (name: string) => {
    let entry = assets.get(name);
    if (!entry) {
      let resolve!: (b: ArrayBuffer) => void;
      let reject!: (e: Error) => void;
      const promise = new Promise<ArrayBuffer>((res, rej) => { resolve = res; reject = rej; });
      promise.catch(() => {});
      entry = { promise, resolve, reject };
      assets.set(name, entry);
    }
    return entry;
  };

  /** On-demand files asked for, with whoever wants to hear their progress. */
  const loading = new Map<string, (loaded: number, total: number) => void>();
  let canShare = false;
  let touch = false;
  let filesHandler: ((files: File[]) => void) | null = null;
  let waitingFiles: File[] = [];
  let action: PrimaryAction | null = null;
  let actionVisible = true;
  let copyResolve: ((ok: boolean) => void) | null = null;
  let initDone!: () => void;
  const whenInit = new Promise<void>((res) => { initDone = res; });

  const sendPrimary = () => post({ usethiskit: 1, type: 'primary', label: action ? action.label : '', enabled: action ? action.enabled : false, visible: action ? actionVisible : true });
  const watcher = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => {
        actionVisible = entries[entries.length - 1].isIntersecting;
        sendPrimary();
      }, { threshold: 0.6 })
    : null;

  addEventListener('message', (event: MessageEvent<ShellMessage>) => {
    if (event.source !== parent) return;
    const m = event.data;
    if (!m || m.usethiskit !== 1) return;
    if (m.type === 'init') {
      canShare = m.canShare;
      touch = m.touch;
      setKeepsCopy(m.keeps);
      initDone();
    } else if (m.type === 'asset') {
      assetEntry(m.name).resolve(m.buffer);
      if (!loading.has(m.name)) engineArrived(m.name);
    } else if (m.type === 'asset-error') {
      assetEntry(m.name).reject(new ToolError('engine-unavailable', m.message));
      if (!loading.has(m.name)) engineFailed(m.name);
      // An on-demand file may be asked for again, for example once the connection is back.
      if (loading.has(m.name)) {
        loading.delete(m.name);
        assets.delete(m.name);
      }
    } else if (m.type === 'asset-progress') {
      // An on-demand file reports to whoever asked for it. A file fetched with the page feeds the ring.
      const listener = loading.get(m.name);
      if (listener) listener(m.loaded, m.total);
      else engineProgress(m.name, m.loaded, m.total);
    }
    else if (m.type === 'files') {
      if (filesHandler) filesHandler(m.files);
      else waitingFiles = waitingFiles.concat(m.files);
    } else if (m.type === 'primary-click') {
      if (action && action.enabled) action.run();
    } else if (m.type === 'copied') {
      copyResolve?.(m.ok);
      copyResolve = null;
    }
  });

  const toBlob = (data: Uint8Array | string, mime: string) => new Blob([data as BlobPart], { type: mime });

  const host: Host = {
    get canShare() { return canShare; },
    get touch() { return touch; },
    save: (name, data, mime) => post({ usethiskit: 1, type: 'save', name, blob: toBlob(data, mime) }),
    share: (name, data, mime) => post({ usethiskit: 1, type: 'share', name, blob: toBlob(data, mime) }),
    copy(text) {
      return new Promise((resolve) => {
        copyResolve = resolve;
        post({ usethiskit: 1, type: 'copy', text });
        setTimeout(() => { if (copyResolve === resolve) { copyResolve = null; resolve(false); } }, 2500);
      });
    },
    asset: (name) => assetEntry(name).promise,
    load(name, onProgress) {
      const entry = assetEntry(name);
      if (!loading.has(name)) {
        loading.set(name, (loaded, total) => onProgress?.(loaded, total));
        post({ usethiskit: 1, type: 'asset-request', name });
      }
      return entry.promise;
    },
    onFiles(handler) {
      filesHandler = handler;
      if (waitingFiles.length) {
        const files = waitingFiles;
        waitingFiles = [];
        handler(files);
      }
    },
    primary(next) {
      if (watcher && action && (!next || next.element !== action.element)) watcher.unobserve(action.element);
      const changedElement = !action || !next || next.element !== action.element;
      action = next;
      if (!next) actionVisible = true;
      else if (watcher && changedElement) watcher.observe(next.element);
      sendPrimary();
    },
    busy: (value) => post({ usethiskit: 1, type: 'busy', value }),
    reveal: () => post({ usethiskit: 1, type: 'reveal' }),
  };

  // Tell the shell how tall the content is, so the frame never scrolls on its own.
  const root = document.getElementById('app')!;
  let lastHeight = 0;
  const report = () => {
    const height = Math.ceil(root.getBoundingClientRect().height) + 4;
    if (height > 8 && height !== lastHeight) {
      lastHeight = height;
      post({ usethiskit: 1, type: 'size', height });
    }
  };
  // Measured one drawing after anything in the tool's screen changes. A ResizeObserver is not used: on a phone,
  // WebKit logged a "ResizeObserver loop" error about four times in ten while a list of pictures was redrawn,
  // even when the observer did nothing but ask for the next drawing.
  let asked = false;
  const soon = () => {
    if (asked) return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      report();
    });
  };
  new MutationObserver(soon).observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
  addEventListener('resize', soon);
  addEventListener('load', report);
  // A safety net for what changes the height without changing the screen's parts: a picture or a font that arrives late.
  setInterval(report, 400);

  post({ usethiskit: 1, type: 'ready' });
  return { host, whenInit };
}

/** Defence in depth: remove network-capable objects that the browser policy does not cover. */
function removeUncoveredNetworkObjects(): void {
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate', 'WebTransport']) {
    try {
      Object.defineProperty(globalThis, name, { value: undefined, configurable: false, writable: false });
    } catch {
      /* already locked */
    }
  }
}

/** Starts a tool's screen. Called once by the generated frame script. */
export function startFrame(mount: Mount, workerSource: string): void {
  removeUncoveredNetworkObjects();
  // The frame was built for one language (docs/ARCHITECTURE.md#languages). Its document says so already; this keeps the two in step.
  document.documentElement.lang = LANG;
  const { host, whenInit } = createHost();
  const root = document.getElementById('app')!;
  // Wait briefly for the shell's first message, so the screen can match the device.
  // The worker is created here too, not while the frame document is still loading:
  // Chromium fails to start a blob: worker that early inside a sandboxed frame.
  Promise.race([whenInit, new Promise((r) => setTimeout(r, 400))]).then(() => {
    mount({ root, host, engine: createEngine(workerSource) });
  });
}
