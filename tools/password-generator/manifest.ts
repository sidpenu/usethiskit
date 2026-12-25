// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineTool } from '@usethiskit/tool-sdk/manifest';

export default defineTool({
  id: 'password-generator',
  name: 'Password Generator',
  family: 'data',
  icon: 'password',
  blurb: 'Make a strong password, or check how strong yours is.',
  title: 'Password Generator and strength checker, on your device',
  description: 'Make a strong random password or passphrase, and check how strong a password is. It all happens on your device. Nothing you type is sent or saved.',
  heading: 'Password Generator',
  lead: 'Make a strong password or a passphrase of random words, and see how strong your own password is. Nothing you make or type here leaves this device.',
  // The first tool that is not about a file: it opens none and saves none.
  accepts: [],
  produces: [],
  needs: {
    wasm: false,
    // The words a passphrase is drawn from: a data file, kept apart from our code under its own licence, fetched with the page.
    assets: [{ name: 'words', path: 'third-party/eff-wordlist/eff_large_wordlist.txt' }],
  },
  status: 'ready',
  related: ['protect-pdf', 'json-formatter'],
  license: 'AGPL-3.0-or-later',
  credits: [{ name: 'EFF Long Wordlist', license: 'CC-BY-4.0', url: 'https://www.eff.org/dice' }],
});
