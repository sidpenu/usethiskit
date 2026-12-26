// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, HEIC, HEIF, JPG, PNG, WEBP, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'convert-image',
  name: 'Convert Image',
  family: 'image',
  icon: 'arrows-left-right',
  blurb: 'Change pictures between JPG, PNG and WebP, and open iPhone HEIC photos.',
  title: 'Convert Image: JPG, PNG, WebP and HEIC, on your device',
  description: 'Change pictures between JPG, PNG and WebP, and turn iPhone HEIC photos into any of them. One picture or many, at full size. Nothing is uploaded.',
  heading: 'Convert Image',
  lead: 'Change a picture into the kind a website, a print shop or a program asks for: JPG, PNG or WebP. iPhone HEIC photos open too. Your pictures never leave this device.',
  accepts: [JPG, PNG, WEBP, HEIC, HEIF],
  produces: [JPG, PNG, WEBP, ZIP],
  needs: {
    // The HEIC decoder is WebAssembly. It is fetched from this site the first time a HEIC photo is added here, and not before
    // (docs/ARCHITECTURE.md#opening-heic-photos). JPG, PNG and WebP are opened by the browser itself.
    wasm: true,
    assets: [{ name: 'heic-decoder', package: 'libheif-js', file: 'libheif-wasm/libheif.wasm', onDemand: true }],
  },
  status: 'ready',
  // On a phone, once a picture is chosen, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  related: ['heic-to-jpg', 'compress-image', 'resize-image', 'image-studio'],
  license: 'AGPL-3.0-or-later',
  credits: [
    { name: 'libheif', license: 'LGPL-3.0-or-later', url: 'https://github.com/strukturag/libheif' },
    { name: 'libde265', license: 'LGPL-3.0-or-later', url: 'https://github.com/strukturag/libde265' },
  ],
});
