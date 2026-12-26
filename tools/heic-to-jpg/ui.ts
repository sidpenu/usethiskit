// SPDX-License-Identifier: AGPL-3.0-or-later
// HEIC to JPG's screen: the shared picture screen, set to change HEIC photos into JPG or PNG.
// A browser other than Safari cannot open HEIC, so every photo is opened by the tool's worker.
import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { mountImageTool } from '@usethiskit/tool-sdk/imagetool';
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
  // The decoder is asked for as soon as the tool opens, so it is here before the first photo is chosen
  // and the tool keeps working if the connection then drops. A failed download is tried again with the next photo.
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
  start().catch(() => {});

  mountImageTool(ctx, {
    mode: 'convert', shortName: t('HEIC to JPG'),
    name: t('HEIC to JPG'),
    accepts: manifest.accepts,
    dropHint: t('HEIC photos from an iPhone. They become JPG pictures that open anywhere.'),
    refused: (name) => t('"{name}" is not a HEIC photo, so it was not added. This tool takes HEIC and HEIF photos.', { name }),
    async open(file) {
      await start();
      const bytes = await file.arrayBuffer();
      const opened = await engine.call<Opened>('open', { bytes }, { transfer: [bytes] });
      return opened.bitmap ?? createImageBitmap(new ImageData(opened.rgba!, opened.width, opened.height));
    },
  });
}
