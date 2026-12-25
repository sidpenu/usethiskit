// SPDX-License-Identifier: AGPL-3.0-or-later
// Opens HEIC and HEIF photos (docs/ARCHITECTURE.md#opening-heic-photos). It wraps libheif with its HEVC decoder
// libde265 (both LGPL-3.0-or-later), compiled to WebAssembly and published as the npm package libheif-js.
// It has no screen code and no browser file features, so the same functions run in a tool's worker and
// in Node tests. Third-party code: it may only ever be imported by a tool's core.ts (docs/SECURITY-MODEL.md).

import makeLibheif from 'libheif-js/libheif-wasm/libheif.js';
import { photoKind, type PhotoKind } from './heif.ts';

/** One picture inside a file, as libheif-js offers it. */
interface HeifPicture {
  handle: unknown;
  is_primary(): boolean;
  free(): void;
}
/** One plane of a decoded picture. Its rows can be longer than the picture is wide (`stride`). */
interface HeifChannel {
  id: unknown;
  width: number;
  height: number;
  stride: number;
  data: Uint8Array;
}
interface Libheif {
  HeifDecoder: new () => { decoder: unknown; decode(bytes: Uint8Array): HeifPicture[] };
  heif_context_free(context: unknown): void;
  heif_get_version(): string;
  heif_image_handle_get_width(handle: unknown): number;
  heif_image_handle_get_height(handle: unknown): number;
  heif_js_decode_image2(handle: unknown, colorspace: unknown, chroma: unknown): Promise<{ code?: unknown; image: unknown; channels: HeifChannel[] } | null>;
  heif_image_release(image: unknown): void;
  heif_colorspace: { heif_colorspace_RGB: unknown };
  heif_chroma: { heif_chroma_interleaved_RGBA: unknown };
  heif_channel: { heif_channel_interleaved: unknown };
}

/** Why a photo could not be opened. The tool turns the code into a sentence for the person (tools/heic-to-jpg/core.ts). */
export type HeicProblemCode = 'not-ready' | 'not-heic' | 'unreadable' | 'too-large';
export class HeicProblem extends Error {
  code: HeicProblemCode;
  /** What the file really is, when it is not a HEIC photo. */
  kind: PhotoKind;
  constructor(code: HeicProblemCode, kind: PhotoKind = 'unknown') {
    super(code);
    this.name = 'HeicProblem';
    this.code = code;
    this.kind = kind;
  }
}

export interface OpenedPhoto {
  width: number;
  height: number;
  /** Red, green, blue and opacity for every dot, row by row, already turned upright. */
  rgba: Uint8ClampedArray<ArrayBuffer>;
}

/** The most dots a photo may have. Above this a phone's memory gives out before the picture is written. */
export const MAX_PHOTO_DOTS = 120_000_000;

let lib: Libheif | null = null;
/** The decoder's bytes, kept so that it can be started afresh after a photo that broke it. */
let kept: ArrayBuffer | Uint8Array | null = null;

/**
 * Starts the decoder from its WebAssembly bytes. A sealed tool frame may not fetch anything, so the page
 * hands the bytes over. The decoder is compiled at once, in this worker, with one thread.
 */
export function startDecoder(wasm: ArrayBuffer | Uint8Array): string {
  kept = wasm;
  if (!lib) {
    const quiet = () => {};
    lib = (makeLibheif as unknown as (settings: Record<string, unknown>) => Libheif)({ wasmBinary: wasm, print: quiet, printErr: quiet });
  }
  return lib.heif_get_version();
}

export const decoderStarted = (): boolean => lib !== null;

/**
 * Opens the main picture of a HEIC photo at its full size. The turn a phone records for a photo held
 * upright is applied, so the picture comes out the way it is shown on the phone. Nothing else in the file
 * is read out: the place, the camera and the time stay behind.
 */
export async function decodeHeic(bytes: Uint8Array): Promise<OpenedPhoto> {
  if (!lib && kept) startDecoder(kept);
  if (!lib) throw new HeicProblem('not-ready');
  const kind = photoKind(bytes);
  if (kind !== 'heic') throw new HeicProblem('not-heic', kind);
  const decoder = new lib.HeifDecoder();
  // The library writes a line to the console when a file cannot be read. The answer below says it already.
  const log = console.log;
  console.log = () => {};
  let pictures: HeifPicture[] = [];
  try {
    pictures = decoder.decode(bytes);
    const picture = pictures.find((p) => p.is_primary()) ?? pictures[0];
    if (!picture) throw new HeicProblem('unreadable');
    // The size is asked before any dot is decoded, so a photo too large for the device is turned away early.
    if (lib.heif_image_handle_get_width(picture.handle) * lib.heif_image_handle_get_height(picture.handle) > MAX_PHOTO_DOTS) throw new HeicProblem('too-large');
    // Asked for as red, green, blue and opacity. libheif applies the turn and the mirror the file records.
    const decoded = await lib.heif_js_decode_image2(picture.handle, lib.heif_colorspace.heif_colorspace_RGB, lib.heif_chroma.heif_chroma_interleaved_RGBA);
    if (!decoded || decoded.code) throw new HeicProblem('unreadable');
    try {
      const plane = decoded.channels.find((c) => c.id === lib!.heif_channel.heif_channel_interleaved);
      if (!plane || !(plane.width > 0 && plane.height > 0)) throw new HeicProblem('unreadable');
      const { width, height, stride, data } = plane;
      const rgba = new Uint8ClampedArray(width * height * 4);
      if (stride === width * 4) rgba.set(data.subarray(0, rgba.length));
      else for (let y = 0; y < height; y++) rgba.set(data.subarray(y * stride, y * stride + width * 4), y * width * 4);
      return { width, height, rgba };
    } finally {
      lib.heif_image_release(decoded.image);
    }
  } catch (error) {
    if (error instanceof HeicProblem) throw error;
    // The decoder ran out of memory or met a file it cannot follow. It is started afresh for the next photo.
    lib = null;
    throw new HeicProblem(error instanceof RangeError || /memory/i.test(String(error)) ? 'too-large' : 'unreadable');
  } finally {
    console.log = log;
    if (lib) {
      for (const picture of pictures) picture.free();
      if (decoder.decoder) lib.heif_context_free(decoder.decoder);
      decoder.decoder = null;
    }
  }
}
