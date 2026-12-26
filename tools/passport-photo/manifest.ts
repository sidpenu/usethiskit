// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool, JPG, PNG, WEBP } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'passport-photo',
  name: 'Passport Photo',
  family: 'image',
  icon: 'identification-card',
  blurb: 'Cut a photo to the passport size a country asks for, and print copies.',
  title: 'Passport photo maker: the size each country asks for',
  description: 'Cut your photo to the passport photo size of India, the US, the UK, Germany, France, Russia or Japan, with a print sheet of copies. Nothing is uploaded.',
  heading: 'Passport Photo',
  lead: 'Choose a country, then place your photo in the frame. It is cut to the size that country asks for, on your own device.',
  accepts: [JPG, PNG, WEBP],
  produces: [JPG],
  needs: { wasm: false, assets: [] },
  status: 'ready',
  // On a phone, once a photo is chosen, only the editor shows, edge to edge (shell.ts).
  phoneEditor: true,
  related: ['resize-image', 'compress-image', 'remove-photo-location'],
  license: 'AGPL-3.0-or-later',
  credits: [],
});
