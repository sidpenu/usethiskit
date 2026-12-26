// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, ZIP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'remove-photo-location',
  name: 'Remove Photo Location',
  family: 'image',
  icon: 'map-pin-line',
  blurb: 'See what a photo gives away, and get a clean copy to share.',
  title: 'Remove location from a photo before you share it',
  description: 'See where and when a JPG photo says it was taken, and on which phone. Get a clean copy with all of it removed. The picture is not changed and never uploaded.',
  heading: 'Remove Photo Location',
  lead: 'A photo can say where you live. See what yours gives away, and get a clean copy to share. Your photos never leave this device.',
  accepts: [JPG],
  produces: [JPG, ZIP],
  needs: { wasm: false, assets: [] },
  status: 'ready',
  // On a phone, once a photo is chosen, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  related: ['heic-to-jpg', 'jpg-to-pdf', 'pdf-to-jpg'],
  license: 'AGPL-3.0-or-later',
  credits: [],
});
