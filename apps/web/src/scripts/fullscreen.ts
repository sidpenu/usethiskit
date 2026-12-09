// SPDX-License-Identifier: AGPL-3.0-or-later
// Full screen for tool pages (docs/ARCHITECTURE.md#full-screen): a layout mode of the page, not the browser's Fullscreen API,
// so it works the same in every browser, in the installed app and on iPhone. The tool takes the whole window,
// with one slim bar on top: Back, the tool's name, Exit full screen.
//
// The choice is kept in this browser's storage, on this device, and never sent anywhere. Once chosen, every
// tool page opens in full screen until Exit is pressed. The head of each tool page applies it before the first
// paint (src/lib/fullscreen.ts); this script handles the buttons.
//
// What it looks for:
//   [data-full-enter]   the Full screen button beside the tool's name
//   [data-full-exit]    Exit full screen, in the bar
//   [data-full-back]    Back, in the bar: a link to All tools, which goes back instead when this tab came from a site page
//   [data-full-status]  a status line, with the words to say in data-full-on and data-full-off
import { FULL_KEY } from '../lib/fullscreen-key';

const root = document.documentElement;
// The page this tab showed before this one, if it was a page of this site. Kept for this tab only.
const HERE = 'usethiskit-here';
let cameFromSite = false;
try {
  const before = sessionStorage.getItem(HERE);
  cameFromSite = !!before && before !== location.pathname;
  sessionStorage.setItem(HERE, location.pathname);
} catch {
  // Storage can be switched off. Back then always goes to All tools.
}

function remember(on: boolean): void {
  try {
    if (on) localStorage.setItem(FULL_KEY, '1');
    else localStorage.removeItem(FULL_KEY);
  } catch {
    // Storage can be switched off or full. The mode then lasts for this page only.
  }
}

function setFull(on: boolean): void {
  if (!document.querySelector('[data-full-enter]')) return;
  root.classList.toggle('is-full', on);
  remember(on);
  const status = document.querySelector<HTMLElement>('[data-full-status]');
  if (status) status.textContent = (on ? status.dataset.fullOn : status.dataset.fullOff) ?? '';
  // The button that was pressed is gone: the keyboard moves to the one that undoes it.
  document.querySelector<HTMLElement>(on ? '[data-full-exit]' : '[data-full-enter]')?.focus();
}

document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.closest('[data-full-enter]')) setFull(true);
  else if (target?.closest('[data-full-exit]')) setFull(false);
  else if (target?.closest('[data-full-back]') && cameFromSite && history.length > 1) {
    // Back to where the person came from on this site: the tool shelf, or the page before.
    event.preventDefault();
    history.back();
  }
});

document.addEventListener('keydown', (event) => {
  // Escape leaves full screen, unless something on the page uses it first. Inside the tool's frame, Escape
  // never reaches this page, so a dialog in the tool keeps it.
  if (event.key !== 'Escape' || event.defaultPrevented || !root.classList.contains('is-full')) return;
  if (document.querySelector('dialog[open]')) return;
  setFull(false);
});
