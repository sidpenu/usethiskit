// SPDX-License-Identifier: AGPL-3.0-or-later
// The language choice and the hint (docs/ARCHITECTURE.md#languages).
//
// A language picked from the list, or from the hint, is remembered in this browser's own storage, on
// this device, like the pinned tools. It is never sent anywhere. It does one thing: the hint offers that
// language, in place of the browser's own. Nobody is ever moved to another address without a click.
//
// What this script looks for on a page:
//   [data-lang-choice="<code>"]   a link to the page in a language; following it remembers the language
//   [data-langpick]               the <details> list, closed again by Escape or a click elsewhere
//   [data-langhint="{…}"]         the hint, with its words and link for each language it may offer

const CHOICE = 'usethiskit-lang';
const CLOSED = 'usethiskit-lang-hint-closed';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage can be switched off. The choice then lasts only for this page.
  }
};
const closedHints = (): string[] => {
  try {
    const value: unknown = JSON.parse(read(CLOSED) ?? '[]');
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
};

const here = document.documentElement.lang || 'en';

document.addEventListener('click', (event) => {
  const target = event.target as Element | null;
  const choice = target?.closest<HTMLElement>('[data-lang-choice]');
  if (choice?.dataset.langChoice) write(CHOICE, choice.dataset.langChoice);
  // A click outside the open list closes it.
  for (const pick of document.querySelectorAll<HTMLDetailsElement>('details[data-langpick][open]')) if (!pick.contains(target)) pick.open = false;
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  for (const pick of document.querySelectorAll<HTMLDetailsElement>('details[data-langpick][open]')) {
    pick.open = false;
    pick.querySelector('summary')?.focus();
  }
});

/** The visitor's language, if this site has it: the one they chose here before, or else their browser's. */
function wanted(offered: string[]): string | null {
  const chosen = read(CHOICE);
  if (chosen) return chosen;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = String(tag).toLowerCase().split('-')[0];
    if (code === here || offered.includes(code)) return code;
  }
  return null;
}

const hint = document.querySelector<HTMLElement>('[data-langhint]');
if (hint) {
  let hints: Record<string, { text: string; go: string; close: string; href: string }> = {};
  try {
    hints = JSON.parse(hint.dataset.langhint || '{}');
  } catch {
    /* no hint */
  }
  const code = wanted(Object.keys(hints));
  const words = code ? hints[code] : undefined;
  if (code && code !== here && words && !closedHints().includes(code)) {
    hint.querySelector('[data-langhint-text]')!.textContent = words.text;
    const go = hint.querySelector<HTMLAnchorElement>('[data-langhint-go]')!;
    go.textContent = words.go;
    go.href = words.href;
    go.lang = code;
    go.hreflang = code;
    go.dataset.langChoice = code;
    hint.lang = code;
    const close = hint.querySelector<HTMLButtonElement>('[data-langhint-close]')!;
    close.setAttribute('aria-label', words.close);
    close.addEventListener('click', () => {
      hint.hidden = true;
      write(CLOSED, JSON.stringify([...closedHints(), code]));
    });
    hint.hidden = false;
  }
}
