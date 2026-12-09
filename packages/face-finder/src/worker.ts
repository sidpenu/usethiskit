// SPDX-License-Identifier: AGPL-3.0-or-later
// The face finder's worker (docs/ARCHITECTURE.md#finding-faces). It is a second worker that Blur Image's frame starts
// only when the person presses "Find faces", from a script the shell fetched from this site.
//
// It runs ONNX Runtime Web, third-party code, so it runs here and nowhere else (docs/SECURITY-MODEL.md):
// a worker has no page, no navigation and no WebRTC, and it inherits the frame's policy, which
// allows no connection at all. The runtime is given its WebAssembly as bytes and told to use one
// thread, so it never tries to fetch a file or start a worker of its own. It would be refused if it did.

import * as ort from 'onnxruntime-web/wasm';
import { ToolError } from '@usethiskit/tool-sdk/protocol';
import type { ToolApi } from '@usethiskit/tool-sdk/worker';
import { INPUT, decode, toInput, type Face } from './yunet.ts';

let session: ort.InferenceSession | null = null;

export const api: ToolApi = {
  /** Loads the runtime and the model from the bytes the shell fetched. */
  async start({ wasm, model }: { wasm: ArrayBuffer; model: ArrayBuffer }) {
    if (session) return { ready: true };
    ort.env.wasm.wasmBinary = new Uint8Array(wasm);
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.logLevel = 'error';
    try {
      session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    } catch (error) {
      throw new ToolError('faces-unavailable', `The face finder could not start on this device (${error instanceof Error ? error.message : String(error)}). You can still tap each face.`);
    }
    const shape = (session.inputMetadata?.[0] as { shape?: unknown[] } | undefined)?.shape;
    if (shape && (shape[2] !== INPUT || shape[3] !== INPUT)) throw new ToolError('faces-unavailable', 'The face finder is not the one this page was built for. Reload the page.');
    return { ready: true };
  },

  /** Looks for faces in one square of 640 by 640 dots, given as red, green, blue and opacity for each dot. */
  async find({ rgba, threshold }: { rgba: Uint8ClampedArray; threshold: number }): Promise<Face[]> {
    if (!session) throw new ToolError('faces-unavailable', 'The face finder has not started. Reload the page.');
    const input = new ort.Tensor('float32', toInput(rgba), [1, 3, INPUT, INPUT]);
    const out = await session.run({ [session.inputNames[0]]: input });
    const tables: Record<string, Float32Array> = {};
    for (const [name, tensor] of Object.entries(out)) tables[name] = tensor.data as Float32Array;
    const faces = decode(tables, threshold);
    input.dispose();
    for (const tensor of Object.values(out)) tensor.dispose();
    return faces;
  },
};
