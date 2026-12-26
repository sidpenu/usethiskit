// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, HEIC, HEIF, JPG, PNG, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'heic-to-jpg',
  name: 'HEIC to JPG',
  family: 'image',
  icon: 'swap',
  blurb: 'Turn iPhone HEIC photos into JPG pictures that open anywhere.',
  title: 'HEIC to JPG: convert iPhone photos on your device',
  description: 'Turn HEIC photos from an iPhone into JPG or PNG pictures that open anywhere. One photo or many, at full size and upright. Nothing is uploaded.',
  heading: 'HEIC to JPG',
  lead: 'Turn the HEIC photos an iPhone saves into JPG pictures that every phone, computer and website opens. Full size, upright, and your photos never leave this device.',
  accepts: [HEIC, HEIF],
  produces: [JPG, PNG, ZIP],
  needs: {
    // The HEIC decoder is WebAssembly. It is fetched from this site when this tool opens, and by no other page (docs/ARCHITECTURE.md#opening-heic-photos).
    wasm: true,
    assets: [{ name: 'heic-decoder', package: 'libheif-js', file: 'libheif-wasm/libheif.wasm', onDemand: true }],
  },
  status: 'ready',
  // On a phone, once a picture is chosen, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  related: ['convert-image', 'image-studio', 'compress-image', 'resize-image'],
  license: 'AGPL-3.0-or-later',
  credits: [
    { name: 'libheif', license: 'LGPL-3.0-or-later', url: 'https://github.com/strukturag/libheif' },
    { name: 'libde265', license: 'LGPL-3.0-or-later', url: 'https://github.com/strukturag/libde265' },
  ],
});
