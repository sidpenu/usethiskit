// SPDX-License-Identifier: AGPL-3.0-or-later
// The worker of the tools that open HEIC photos (HEIC to JPG, Convert Image): it opens one photo and
// says in plain words why when it cannot. The decoder (libheif, third-party) runs here, in a tool's
// worker, and nowhere else. The browser itself then writes the new picture, in the tool's screen.
import { ToolError } from '@usethiskit/tool-sdk/protocol';
import type { ToolApi } from '@usethiskit/tool-sdk/worker';
import { t } from '@usethiskit/tool-sdk/i18n';
import { HeicProblem, decodeHeic, startDecoder, type OpenedPhoto } from './index.ts';

/** Opens one photo, and says in plain words why when it cannot. */
export async function openPhoto(bytes: Uint8Array): Promise<OpenedPhoto> {
  try {
    return await decodeHeic(bytes);
  } catch (error) {
    if (!(error instanceof HeicProblem)) throw error;
    if (error.code === 'not-ready') throw new ToolError('engine-not-ready', t('The HEIC opener is still loading. Try again in a moment.'));
    if (error.code === 'too-large') throw new ToolError('too-large', t('This photo is too large for this device to open.'));
    if (error.code === 'not-heic') {
      if (error.kind === 'jpeg') throw new ToolError('not-heic', t('This file is already a JPG, whatever its name says. It needs no converting.'));
      if (error.kind === 'png') throw new ToolError('not-heic', t('This file is a PNG picture, whatever its name says. It is not a HEIC photo.'));
      if (error.kind === 'avif') throw new ToolError('not-heic', t('This is an AVIF picture, not a HEIC photo. This tool does not open it.'));
      throw new ToolError('not-heic', t('This file is not a HEIC photo.'));
    }
    throw new ToolError('unreadable', t('This HEIC photo could not be opened. It may be damaged, or of a kind this tool does not read.'));
  }
}

export const api: ToolApi = {
  /** Starts the decoder from the bytes the page fetched. */
  start({ wasm }: { wasm: ArrayBuffer }) {
    try {
      return { version: startDecoder(wasm) };
    } catch (error) {
      throw new ToolError('engine-unavailable', t('The HEIC opener could not start on this device ({detail}).', { detail: error instanceof Error ? error.message : String(error) }));
    }
  },

  /**
   * Opens a photo and hands back a picture the screen can draw. Where the browser can make that picture
   * here, the dots are not copied a second time; otherwise the dots themselves go back.
   */
  async open({ bytes }: { bytes: ArrayBuffer }) {
    const photo = await openPhoto(new Uint8Array(bytes));
    if (typeof createImageBitmap === 'function' && typeof ImageData === 'function') {
      try {
        const bitmap = await createImageBitmap(new ImageData(photo.rgba, photo.width, photo.height));
        return { width: photo.width, height: photo.height, bitmap };
      } catch {
        /* the dots go back as they are */
      }
    }
    return photo;
  },
};
