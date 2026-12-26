// SPDX-License-Identifier: AGPL-3.0-or-later
// Convert Image's screen: the shared picture screen, set to save each picture as JPG, PNG or WebP.
// The browser opens JPG, PNG and WebP by itself. A HEIC photo is opened by the tool's worker, and the
// decoder for it is fetched only when the first HEIC photo is added.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountImageTool } from '@usethiskit/tool-sdk/imagetool';
import { HEIC, HEIF, matchesKind } from '@usethiskit/tool-sdk/manifest';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

interface Opened {
  width: number;
  height: number;
  bitmap?: ImageBitmap;
  rgba?: Uint8ClampedArray<ArrayBuffer>;
}

export function mount(ctx: FrameContext): void {
  const { host, engine } = ctx;
  // A failed download is tried again with the next HEIC photo.
  let started: Promise<void> | null = null;
  const start = () =>
    (started ??= host
      .load('heic-decoder')
      .then((wasm) => engine.call('start', { wasm }, { transfer: [wasm] }))
      .then(() => undefined)
      .catch((error) => {
        started = null;
        throw error;
      }));

  mountImageTool(ctx, {
    mode: 'convert', shortName: t('Convert'),
    name: t('Convert Image'),
    accepts: manifest.accepts,
    kinds: ['image/jpeg', 'image/png', 'image/webp'],
    zipName: 'converted-pictures.zip',
    dropHint: t('JPG, PNG, WebP or iPhone HEIC. Each is saved as the kind you choose, at its full size.'),
    refused: (name) => t('"{name}" is not a picture this tool opens, so it was not added. It takes JPG, PNG, WebP and HEIC.', { name }),
    async open(file) {
      if (!matchesKind(file, [HEIC, HEIF])) return createImageBitmap(file);
      await start();
      const bytes = await file.arrayBuffer();
      try {
        const copy = bytes.slice(0);
        const opened = await engine.call<Opened>('open', { bytes: copy }, { transfer: [copy] });
        return opened.bitmap ?? createImageBitmap(new ImageData(opened.rgba!, opened.width, opened.height));
      } catch (error) {
        // A JPG or PNG that only has a HEIC name is a picture all the same: the browser opens it.
        if ((error as { code?: string }).code === 'not-heic') return createImageBitmap(new Blob([bytes]));
        throw error;
      }
    },
  });
}
