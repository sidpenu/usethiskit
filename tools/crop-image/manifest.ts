// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, PNG, WEBP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'crop-image',
  name: 'Crop Image',
  family: 'image',
  icon: 'crop',
  blurb: 'Cut a picture down to the part you want, free or to a shape such as 1:1 or 16:9.',
  title: 'Crop Image: cut a picture to any shape or ratio',
  description: 'Crop a JPG, PNG or WebP picture with a frame you drag on it. Free, or held to 1:1, 4:5, 4:3, 16:9 and more. Nothing is uploaded.',
  heading: 'Crop Image',
  lead: 'Drag a frame over the part of a picture you want to keep, free or held to a shape such as 1:1 or 16:9, and save just that part. Your picture never leaves this device.',
  accepts: [JPG, PNG, WEBP],
  produces: [JPG, PNG, WEBP],
  needs: { wasm: false, assets: [] },
  status: 'ready',
  // On a phone, once a picture is chosen, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  related: ['resize-image', 'image-studio', 'passport-photo', 'compress-image'],
  license: 'AGPL-3.0-or-later',
  credits: [],
});
