// SPDX-License-Identifier: AGPL-3.0-or-later
// Every sentence a visitor reads while a tool gets ready for the first time, in one place so it can be
// translated (docs/DESIGN.md; docs/ARCHITECTURE.md#languages). Used by the ring in ui.ts
// and by Blur Image's face finder. The words are in the frame's own language, written in when it was built.
//
// Keep them true (docs/SECURITY-MODEL.md#the-offline-copy). "Once" and "without the internet" are said only when this browser
// keeps the site's offline copy, which holds the engine files. No promise of a time.

import { formatNumber, t } from './i18n.ts';

const mb = (bytes: number) => formatNumber(bytes / 1_000_000, 1);

export const READY_WORDS = {
  /** While a tool's engine is downloading. */
  get gettingTool() {
    return t('Getting this tool ready');
  },
  /** While Blur Image's face finder is downloading. */
  get gettingFaces() {
    return t('Getting the face finder ready');
  },
  /** How much has arrived, in megabytes. */
  size: (loaded: number, total: number) => t('{loaded} of {total} MB', { loaded: mb(loaded), total: mb(total) }),
  /** Said only when this browser keeps the offline copy. */
  get once() {
    return t('This happens once. After that it works without the internet, until you clear this site’s data in your browser.');
  },
  /** Said when it does not (a private window, an old browser). */
  get notKept() {
    return t('It comes from this site. Your files are not sent anywhere.');
  },
  get toolReady() {
    return t('Tool ready');
  },
  get facesReady() {
    return t('Face finder ready');
  },
  /** For screen readers, once at the start and once at the end. */
  announceStart: (what: string, total: number, keeps: boolean) =>
    keeps ? t('{what}, {size} MB. This happens once.', { what, size: mb(total) }) : t('{what}, {size} MB.', { what, size: mb(total) }),
};
