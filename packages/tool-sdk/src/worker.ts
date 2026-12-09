// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs inside the tool's worker. This is the only place third-party engines
// are allowed to run (docs/SECURITY-MODEL.md): a worker has no page, no navigation and
// no WebRTC, and inherits a policy that allows no network connection.

import { ToolError, type WorkerReply, type WorkerRequest } from './protocol.ts';
import { t } from './i18n.ts';

export interface WorkContext {
  /** Report progress. `fraction` runs from 0 to 1. */
  progress(fraction: number, note?: string): void;
}

/** A tool's processing functions. Each takes one argument object and returns a result. */
export type ToolApi = Record<string, (args: any, ctx: WorkContext) => unknown | Promise<unknown>>;

function transferables(value: unknown, found: Transferable[] = [], depth = 0): Transferable[] {
  if (depth > 4 || value === null || typeof value !== 'object') return found;
  if (value instanceof ArrayBuffer) found.push(value);
  else if (ArrayBuffer.isView(value)) {
    if (value.buffer instanceof ArrayBuffer && !found.includes(value.buffer)) found.push(value.buffer);
  } else if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) found.push(value);
  else if (Array.isArray(value)) for (const v of value) transferables(v, found, depth + 1);
  else if (!(typeof Blob !== 'undefined' && value instanceof Blob)) for (const v of Object.values(value)) transferables(v, found, depth + 1);
  return found;
}

/** Connects a tool's functions to the frame's page. Call once, at the end of the worker script. */
export function expose(api: ToolApi): void {
  const scope = self as unknown as { onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null; postMessage(message: WorkerReply, transfer?: Transferable[]): void };
  scope.onmessage = async (event) => {
    const { id, method, args } = event.data;
    const ctx: WorkContext = {
      progress: (fraction, note = '') => scope.postMessage({ id, kind: 'progress', fraction: Math.max(0, Math.min(1, fraction)), note }),
    };
    try {
      const fn = Object.prototype.hasOwnProperty.call(api, method) ? api[method] : undefined;
      if (!fn) throw new ToolError('unknown-method', `This tool has no "${method}" function.`);
      const result = await fn(args, ctx);
      scope.postMessage({ id, kind: 'done', result }, transferables(result));
    } catch (error) {
      const known = error instanceof ToolError;
      scope.postMessage({
        id,
        kind: 'error',
        code: known ? error.code : 'unexpected',
        message: known ? error.message : t('Something went wrong inside the tool: {detail}', { detail: error instanceof Error ? error.message : String(error) }),
      });
    }
  };
}
