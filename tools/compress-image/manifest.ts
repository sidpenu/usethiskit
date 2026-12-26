// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, PNG, WEBP, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'compress-image',
  name: 'Compress Image',
  family: 'image',
  icon: 'arrows-in-simple',
  blurb: 'Make photos smaller in file size, and see the saving for each.',
  title: 'Compress images: smaller JPG, PNG and WebP files',
  description: 'Make JPG, PNG and WebP pictures smaller. Move one slider and see the new size and the saving for each picture. Nothing is uploaded.',
  heading: 'Compress Image',
  lead: 'Make pictures small enough to email, upload or put on a website. You see the new size and the saving for each one, and your pictures never leave this device.',
  accepts: [JPG, PNG, WEBP],
  produces: [JPG, WEBP, PNG, ZIP],
  needs: { wasm: false, assets: [] },
  status: 'ready',
  // On a phone, once a picture is chosen, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  related: ['image-studio', 'resize-image', 'heic-to-jpg', 'remove-photo-location', 'compress-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [],
});
