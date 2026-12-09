// SPDX-License-Identifier: AGPL-3.0-or-later
// The quick tool search (components/ToolSearch.astro). It only shows and hides links that are already
// in the page. What is typed stays in this page: it is not stored and never sent anywhere.

/** Everyday words people type, and the words in the tools' own names and lines they mean. */
const MEANS: Record<string, string> = {
  join: 'merge',
  combine: 'merge',
  shrink: 'compress',
  smaller: 'compress',
  reduce: 'compress',
  photo: 'image',
  picture: 'image',
  pic: 'image',
  jpeg: 'jpg',
  cut: 'split',
  separate: 'split',
  remove: 'delete',
  turn: 'rotate',
  password: 'protect',
  lock: 'protect',
  hide: 'redact',
  blackout: 'redact',
  face: 'blur',
  faces: 'blur',
  gps: 'location',
  exif: 'location',
  visa: 'passport',
  id: 'passport',
  reorder: 'organize',
  arrange: 'organize',
  sign: 'edit',
  text: 'edit',
  spreadsheet: 'csv',
  excel: 'csv',
};

/** How many tools are shown at most. */
const MAX = 6;

const normal = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Each typed word must be found at the start of some word of the tool, directly or by what it means. */
function matches(haystack: string[], query: string[]): number {
  let score = 0;
  for (const word of query) {
    const meant = MEANS[word];
    const hit = (w: string) => haystack.some((h) => h.startsWith(w));
    if (hit(word)) score += 2;
    else if (meant && hit(meant)) score += 1;
    else return 0;
  }
  return score;
}

/** "3 tools found", in the page's language: the forms are written into the page (components/ToolSearch.astro). */
function countWords(root: HTMLElement, n: number): string {
  let forms: Record<string, string> = {};
  try {
    forms = JSON.parse(root.dataset.found ?? '{}');
  } catch {
    /* the English forms below */
  }
  const form = forms[new Intl.PluralRules(document.documentElement.lang || 'en').select(n)] ?? forms.other ?? '{n} tools found';
  return form.replace('{n}', String(n));
}

export function startToolSearch(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-toolsearch]')) {
    const input = root.querySelector<HTMLInputElement>('[data-toolsearch-input]');
    const list = root.querySelector<HTMLElement>('[data-toolsearch-results]');
    const none = root.querySelector<HTMLElement>('[data-toolsearch-none]');
    const status = root.querySelector<HTMLElement>('[data-toolsearch-status]');
    if (!input || !list || !none || !status) continue;
    const items = [...list.querySelectorAll<HTMLLIElement>('li[data-search]')].map((li, order) => ({
      li,
      order,
      words: normal(li.dataset.search ?? '').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean),
      name: normal(li.dataset.name ?? '').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean),
    }));

    const show = () => {
      const query = normal(input.value).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
      if (!query.length) {
        list.hidden = true;
        none.hidden = true;
        status.textContent = '';
        return;
      }
      // Names first: a tool whose name holds the word comes before one that only mentions it.
      const found = items
        .map((item) => ({ item, score: matches(item.words, query) + (matches(item.name, query) ? 10 : 0) }))
        .filter((f) => f.score > 0)
        .sort((a, b) => b.score - a.score || a.item.order - b.item.order)
        .slice(0, MAX);
      const shown = new Set(found.map((f) => f.item));
      for (const item of items) item.li.hidden = !shown.has(item);
      // Keep the order of the scores.
      for (const f of found) list.append(f.item.li);
      list.hidden = found.length === 0;
      none.hidden = found.length > 0;
      status.textContent = found.length ? countWords(root, found.length) : (root.dataset.foundNone ?? 'No tool found');
    };

    input.addEventListener('input', show);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        // Enter opens the first tool found.
        const first = list.querySelector<HTMLAnchorElement>('li:not([hidden]) a');
        if (first) {
          event.preventDefault();
          first.click();
        }
      } else if (event.key === 'Escape') {
        input.value = '';
        show();
      }
    });
    // A page restored by the Back button may keep what was typed.
    show();
  }
}
