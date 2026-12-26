// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, PNG, WEBP, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'resize-image',
  name: 'Resize Image',
  family: 'image',
  icon: 'frame-corners',
  blurb: 'Fit pictures to a size in dots, or crop one to an Instagram or YouTube size.',
  title: 'Resize images to a size in pixels or by percent',
  description: 'Resize pictures to a size in pixels or by percent, or crop one to an Instagram, Story or YouTube size with a frame. Your pictures never leave your device.',
  heading: 'Resize Image',
  lead: 'Make photos and screenshots fit a size, one or many at a time, or crop one to a social media or screen size. Your pictures never leave this device.',
  accepts: [JPG, PNG, WEBP],
  produces: [JPG, PNG, WEBP, ZIP],
  needs: { wasm: false, assets: [] },
  status: 'ready',
  // On a phone, once a picture is chosen, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  related: ['crop-image', 'image-studio', 'compress-image', 'heic-to-jpg', 'blur-image', 'jpg-to-pdf'],
  license: 'AGPL-3.0-or-later',
  credits: [],
});
