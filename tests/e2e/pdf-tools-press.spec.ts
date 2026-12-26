// SPDX-License-Identifier: AGPL-3.0-or-later
// The PDF tools' phone editor takes every press, on WebKit (Safari's engine): a phone, and a narrow desktop window with
// a mouse. A press on a button of the bars made as soon as the button can be pressed, after a file was opened, must do
// its job. A press can be lost when the bar moves under the pointer between press and release, which it would do if
// the editor were drawn before it had its height (packages/pdf-engine/src/phone-height.ts), or when the pointer is on
// a picture or word inside the button that is redrawn meanwhile (workspace.css). Each tool is pressed on twenty fresh
// loads, and every press must show within three seconds.
import { expect, test, type FrameLocator, type Locator } from '@playwright/test';
import { chooseFiles, openTool } from './helpers';

const LOADS = 20;
const opt = (frame: FrameLocator, id: string) => frame.locator(`.pp__bars .studio__opt[data-opt="${id}"]`);
const word = (frame: FrameLocator, text: string) => frame.locator('.pp__bars .studio__opt').filter({ hasText: text });
const pressed = (button: Locator, note: string) => expect(button, note).toHaveAttribute('aria-pressed', 'true', { timeout: 3_000 });
const shown = (thing: Locator, note: string) => expect(thing, note).toBeVisible({ timeout: 3_000 });

/**
 * What a button that could not be pressed was doing, for the failure's message: where it was at the start and half a
 * second later, what was at its middle, whether it and the editor were in sight, and whether the frame was being
 * given animation frames (the test tool waits for two of them before it presses).
 */
function state(button: Locator): Promise<string> {
  return button.evaluate(async (el) => {
    const box = () => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(',');
    };
    const first = box();
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const frames = await new Promise<number>((done) => {
      let count = 0;
      const tick = () => { count++; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      setTimeout(() => done(count), 500);
    });
    const editor = el.closest('.pp, .ppage') as HTMLElement | null;
    return JSON.stringify({
      box: first,
      boxLater: box(),
      atItsMiddle: at ? `${at.tagName.toLowerCase()}.${at.className}` : 'nothing',
      buttonVisibility: getComputedStyle(el).visibility,
      editorVisibility: editor ? getComputedStyle(editor).visibility : 'no editor',
      editorHeight: editor?.style.height ?? '',
      disabled: (el as HTMLButtonElement).disabled,
      inert: !!el.closest('[inert]'),
      framesInHalfASecond: frames,
      page: document.visibilityState,
      window: `${innerWidth}x${innerHeight}`,
    });
  }, undefined, { timeout: 5_000 }).catch((e: Error) => `The frame did not answer: ${e.message.split('\n')[0]}`);
}

interface Case {
  id: string;
  files: string[];
  /** What must be done before the editor is there (a password). */
  first?: (frame: FrameLocator) => Promise<void>;
  /** The button that is pressed. */
  button: (frame: FrameLocator) => Locator;
  /** What the press must have done. */
  did: (frame: FrameLocator, button: Locator, note: string) => Promise<void>;
}

const CASES: Case[] = [
  // The tools that show files or pages (workspace.ts).
  { id: 'merge-pdf', files: ['bravo.pdf', 'alpha.pdf'], button: (f) => opt(f, 'sort'), did: (f, _b, note) => expect(f.locator('.filerow__name'), note).toHaveText(['alpha.pdf', 'bravo.pdf'], { timeout: 3_000 }) },
  { id: 'split-pdf', files: ['alpha.pdf'], button: (f) => opt(f, 'make-each'), did: (_f, b, note) => pressed(b, note) },
  { id: 'organize-pdf', files: ['alpha.pdf'], button: (f) => opt(f, 'blank'), did: (f, _b, note) => shown(f.locator('.pagecard__label').filter({ hasText: 'Blank' }), note) },
  { id: 'delete-pdf-pages', files: ['alpha.pdf'], button: (f) => opt(f, 'ranges'), did: (_f, b, note) => pressed(b, note) },
  { id: 'add-pages-to-pdf', files: ['alpha.pdf'], button: (f) => opt(f, 'blank'), did: (f, _b, note) => shown(f.locator('.pagecard__label').filter({ hasText: 'Blank' }), note) },
  { id: 'rotate-pdf', files: ['alpha.pdf'], button: (f) => opt(f, 'arrange'), did: (f, _b, note) => shown(opt(f, 'done'), note) },
  { id: 'pdf-to-jpg', files: ['alpha.pdf'], button: (f) => opt(f, 'png'), did: (_f, b, note) => pressed(b, note) },
  { id: 'scan-to-pdf', files: ['page-1.png'], button: (f) => opt(f, 'paper'), did: (f, _b, note) => shown(opt(f, 'back'), note) },
  { id: 'jpg-to-pdf', files: ['photo-wide.jpg'], button: (f) => opt(f, 'paper'), did: (f, _b, note) => shown(opt(f, 'back'), note) },
  // The tools that show one page (phone-shell.ts).
  { id: 'edit-pdf', files: ['alpha.pdf'], button: (f) => word(f, 'White out'), did: (_f, b, note) => pressed(b, note) },
  { id: 'redact-pdf', files: ['alpha.pdf'], button: (f) => opt(f, 'oval'), did: (_f, b, note) => pressed(b, note) },
  { id: 'sign-pdf', files: ['alpha.pdf'], button: (f) => opt(f, 'type'), did: (f, _b, note) => shown(opt(f, 'back'), note) },
  { id: 'watermark-pdf', files: ['alpha.pdf'], button: (f) => word(f, 'Colour'), did: (f, _b, note) => shown(word(f, 'Red'), note) },
  // The tools with one setting (phone-shell.ts).
  { id: 'compress-pdf', files: ['scan.pdf'], button: (f) => opt(f, 'original'), did: (_f, b, note) => pressed(b, note) },
  { id: 'remove-pdf-metadata', files: ['details.pdf'], button: (f) => opt(f, 'details'), did: (_f, b, note) => pressed(b, note) },
  { id: 'pdf-to-text', files: ['alpha.pdf'], button: (f) => opt(f, 'one'), did: (_f, b, note) => pressed(b, note) },
  // Protect and Unlock have no bar of options: the press is on the menu in the bar on top.
  { id: 'protect-pdf', files: ['alpha.pdf'], button: (f) => f.locator('.pp__top .studio__menubtn'), did: (_f, b, note) => expect(b, note).toHaveAttribute('aria-expanded', 'true', { timeout: 3_000 }) },
  {
    id: 'unlock-pdf',
    files: ['locked.pdf'],
    first: async (f) => {
      await f.locator('.pwrow__input').fill('open-sesame');
      await f.locator('.pwrow__input').press('Enter');
    },
    button: (f) => f.locator('.pp__top .studio__menubtn'),
    did: (_f, b, note) => expect(b, note).toHaveAttribute('aria-expanded', 'true', { timeout: 3_000 }),
  },
];

test.describe('The PDF tools on a phone: the bars take every press, as soon as they show', () => {
  test.describe.configure({ timeout: 240_000 });
  test.beforeEach(async ({ browserName, isMobile, page }) => {
    test.skip(browserName !== 'webkit', 'Safari’s engine: a phone, and a narrow desktop window.');
    if (!isMobile) await page.setViewportSize({ width: 900, height: 700 });
  });

  for (const c of CASES) {
    test(`${c.id}: pressed at once on ${LOADS} fresh loads, the press counts every time`, async ({ page }) => {
      for (let n = 1; n <= LOADS; n++) {
        const frame = await openTool(page, c.id);
        await chooseFiles(frame, c.files);
        await c.first?.(frame);
        const button = c.button(frame);
        // No waiting for the pages: the press is made the moment the button can be pressed.
        await button.click({ timeout: 10_000 }).catch(async (error: Error) => {
          throw new Error(`load ${n}: the press in ${c.id} could not be made. ${await state(button)}\n${error.message}`);
        });
        await c.did(frame, button, `load ${n}: the press in ${c.id} did its job`);
      }
    });
  }
});
