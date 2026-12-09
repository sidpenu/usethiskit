// SPDX-License-Identifier: AGPL-3.0-or-later
// The only messages that cross the wall between the site shell and a tool frame.
// Keep this list short: every message type is a door. See docs/SECURITY-MODEL.md.

/** Sent by the frame to the shell. */
export type FrameMessage =
  | { usethiskit: 1; type: 'ready' }
  | { usethiskit: 1; type: 'size'; height: number }
  /** Ask the shell to save a file to the device. Always the result of a click in the frame. */
  | { usethiskit: 1; type: 'save'; name: string; blob: Blob }
  /** Ask the shell to open the device's share sheet with a file. */
  | { usethiskit: 1; type: 'share'; name: string; blob: Blob }
  /** Ask the shell to put text on the clipboard. */
  | { usethiskit: 1; type: 'copy'; text: string }
  /** The tool's main action, so the shell can show it at the bottom of a phone screen. */
  | { usethiskit: 1; type: 'primary'; label: string; enabled: boolean; visible: boolean }
  /** True while the tool holds the user's files, so the shell can warn before leaving. */
  | { usethiskit: 1; type: 'busy'; value: boolean }
  /** The tool's screen changed a lot (a result, an error). Ask the shell to bring the tool back into view. */
  | { usethiskit: 1; type: 'reveal' }
  /**
   * Ask the shell to fetch one of this tool's on-demand engine files, by the name in its manifest.
   * Carries a name only. The shell fetches only files listed for this tool as on demand, from this
   * site, at most once per page unless the fetch failed, and checks each against its fingerprint.
   */
  | { usethiskit: 1; type: 'asset-request'; name: string };

/** Sent by the shell to the frame. */
export type ShellMessage =
  /** `keeps`: this browser keeps the site's offline copy, so an engine is downloaded once (docs/SECURITY-MODEL.md#the-offline-copy). */
  | { usethiskit: 1; type: 'init'; canShare: boolean; touch: boolean; keeps: boolean }
  /** A large engine file the shell fetched for the frame, which cannot fetch anything itself. */
  | { usethiskit: 1; type: 'asset'; name: string; buffer: ArrayBuffer }
  | { usethiskit: 1; type: 'asset-error'; name: string; message: string }
  /**
   * How much of an engine file has arrived, in bytes. For a file fetched with the page, sent only when it is
   * not already on this device and the download takes a noticeable time (the "getting ready" ring).
   */
  | { usethiskit: 1; type: 'asset-progress'; name: string; loaded: number; total: number }
  /** Files the user chose outside the frame, for example on the homepage. */
  | { usethiskit: 1; type: 'files'; files: File[] }
  /** The user pressed the main action in the shell's bottom bar. */
  | { usethiskit: 1; type: 'primary-click' }
  | { usethiskit: 1; type: 'copied'; ok: boolean };

export const isFrameMessage = (m: unknown): m is FrameMessage =>
  typeof m === 'object' && m !== null && (m as { usethiskit?: unknown }).usethiskit === 1 && typeof (m as { type?: unknown }).type === 'string';

/** Messages between the frame's page and its worker. */
export interface WorkerRequest {
  id: number;
  method: string;
  args: unknown;
}
export type WorkerReply =
  | { id: number; kind: 'done'; result: unknown }
  | { id: number; kind: 'error'; message: string; code: string }
  | { id: number; kind: 'progress'; fraction: number; note: string };

/** An error a tool raises on purpose, with a message written for the person using it. */
export class ToolError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
  }
}
