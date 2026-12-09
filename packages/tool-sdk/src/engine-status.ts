// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs in the frame. How far the tool's engine has got, for the "getting this tool ready" ring (ui.ts).
//
// The shell reports progress for an engine file only when it is not already on this device and the
// download takes a noticeable time (shell.ts). So a tool whose engine is already here, and a tool with
// no engine at all, never leave "idle", and the ring never appears.

export type EngineState =
  | { phase: 'idle' }
  | { phase: 'loading'; loaded: number; total: number }
  | { phase: 'ready' }
  | { phase: 'failed' };

const listeners = new Set<(state: EngineState) => void>();
const files = new Map<string, { loaded: number; total: number; done: boolean }>();
let state: EngineState = { phase: 'idle' };
let keeps = false;

function emit(next: EngineState): void {
  state = next;
  for (const listener of [...listeners]) listener(state);
}

/** True when this browser keeps the site's offline copy, so an engine is downloaded once (docs/SECURITY-MODEL.md#the-offline-copy). */
export const keepsCopy = (): boolean => keeps;
export function setKeepsCopy(value: boolean): void {
  keeps = value === true;
}

/** Progress for one of the engine files fetched with the page. */
export function engineProgress(name: string, loaded: number, total: number): void {
  if (!Number.isFinite(loaded) || !Number.isFinite(total) || total <= 0) return;
  files.set(name, { loaded: Math.min(loaded, total), total, done: false });
  let got = 0;
  let all = 0;
  for (const file of files.values()) {
    got += file.loaded;
    all += file.total;
  }
  emit({ phase: 'loading', loaded: got, total: all });
}

/** An engine file arrived. Only a file whose progress was shown leads to "ready". */
export function engineArrived(name: string): void {
  const file = files.get(name);
  if (!file) return;
  file.done = true;
  if ([...files.values()].every((f) => f.done)) emit({ phase: 'ready' });
}

export function engineFailed(name: string): void {
  if (files.has(name)) emit({ phase: 'failed' });
}

/** Hears the state now and every change. Returns a function that stops listening. */
export function onEngineState(listener: (state: EngineState) => void): () => void {
  listeners.add(listener);
  listener(state);
  return () => listeners.delete(listener);
}
