// SPDX-License-Identifier: AGPL-3.0-or-later
// The one inline script of a tool page (docs/ARCHITECTURE.md#full-screen). It runs in the page's head, before anything is drawn,
// and puts the page in full-screen mode if this device chose it, so the normal layout never flashes first.
// The page's security policy allows it by its hash, and only it: shellPolicy(seals, [EARLY_FULL_HASH]).
// Build time only: it uses node:crypto. The page's own script is src/scripts/fullscreen.ts.
import { createHash } from 'node:crypto';
import { FULL_KEY } from './fullscreen-key';

export const EARLY_FULL_SCRIPT = `try{if(localStorage.getItem('${FULL_KEY}')==='1')document.documentElement.classList.add('is-full')}catch(e){}`;
export const EARLY_FULL_HASH = createHash('sha256').update(EARLY_FULL_SCRIPT, 'utf8').digest('base64');
