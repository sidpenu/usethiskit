// SPDX-License-Identifier: AGPL-3.0-or-later
// A phone editor's height, taken without the editor ever being seen in a temporary place (docs/DESIGN.md).
//
// The editor is as tall as the frame's window. That window grows a moment after the editor is shown, when the page
// hides its own bars for it, and a browser may tell the frame so late (Chromium was seen to wait 1.5 s). An editor
// drawn at once would first stand at the old height and then jump, and its bars would move under a finger that was
// already on its way down: the press would land on nothing. So the editor is kept out of sight until the window's
// height has stopped changing, which takes a fifth of a second, and only then shown, with its bars at their final place.

/** How long the window's height must stay the same before the editor is shown, and the longest it may stay hidden. */
const STILL = 200;
const LONGEST = 1500;

/**
 * Shows an editor at its final height. `fit` gives the editor the height the window allows. The editor is hidden
 * (it keeps its place, and nothing in it can be pressed) until the window's height has been still for a moment.
 * Afterwards the height is followed only when the window really changes size, as when the phone is turned.
 */
export function showAtFinalHeight(editor: HTMLElement, fit: () => void): void {
  editor.style.visibility = 'hidden';
  const began = performance.now();
  let height = -1;
  let since = began;
  const step = () => {
    if (!editor.isConnected) {
      editor.style.removeProperty('visibility');
      return;
    }
    const now = performance.now();
    if (innerHeight !== height) {
      height = innerHeight;
      since = now;
      fit();
    }
    if (now - since < STILL && now - began < LONGEST) {
      // A timer, not an animation frame: a page in the background gets no frames, and must not stay hidden.
      setTimeout(step, 16);
      return;
    }
    fit();
    editor.style.removeProperty('visibility');
    // A height that arrives later still (a slow device) is a real change of the window: it is followed.
    const until = now + 3000;
    const watch = setInterval(() => {
      if (innerHeight !== height) {
        height = innerHeight;
        fit();
      }
      if (performance.now() > until || !editor.isConnected) clearInterval(watch);
    }, 100);
  };
  step();
}
