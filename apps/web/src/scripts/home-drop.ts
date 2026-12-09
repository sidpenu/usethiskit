// SPDX-License-Identifier: AGPL-3.0-or-later
// The homepage file box. It looks at the kind of file you chose, offers the
// tools that fit, and opens the tool you pick with that file. The file is
// never read here. It is passed along in memory: the tool's page replaces this
// one without a reload, so nothing has to be stored to carry the file over.

import { matchesKind, type FileKind } from '@usethiskit/tool-sdk/manifest';
import { clearHandoff, mountTool, putHandoff, type ToolSpec } from '@usethiskit/tool-sdk/shell';
import { makeTranslator } from '@usethiskit/tool-sdk/i18n-core';

/** True once a tool has been opened in place. The file box is gone by then. */
let toolOpen = false;

/**
 * Shows a tool's page in place of this one, and gives the tool the files.
 * Returns false when that is not possible, so the caller can fall back.
 */
async function openInPlace(href: string, files: File[]): Promise<boolean> {
  // A newer version of the site took over while this page was open (packages/tool-sdk/src/offline.ts).
  // The tool's page would come from the new version and this page from the old one, and this page's
  // security policy only knows the old tool frames. An ordinary page load keeps the two together.
  if (document.documentElement.dataset.offlineStale) return false;
  const response = await fetch(href);
  if (!response.ok) return false;
  const next = new DOMParser().parseFromString(await response.text(), 'text/html');
  const nextMain = next.querySelector('main');
  const main = document.querySelector('main');
  if (!nextMain || !main || !nextMain.querySelector('[data-tool-spec]')) return false;
  // This page starts the tool itself, below. The other page's own scripts must not start it a second time.
  for (const script of nextMain.querySelectorAll('script')) script.remove();

  // Style sheets the other page uses and this one has not loaded yet.
  const have = new Set(Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map((l) => l.getAttribute('href')));
  await Promise.all(
    Array.from(next.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
      .filter((l) => !have.has(l.getAttribute('href')))
      .map(
        (l) =>
          new Promise<void>((done) => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = l.getAttribute('href')!;
            link.onload = link.onerror = () => done();
            document.head.append(link);
          }),
      ),
  );

  const fresh = document.importNode(nextMain, true);
  history.pushState({ inPlace: true }, '', href);
  document.title = next.title;
  for (const [selector, attribute] of [['meta[name="description"]', 'content'], ['link[rel="canonical"]', 'href']] as const) {
    const value = next.querySelector(selector)?.getAttribute(attribute);
    if (value) document.querySelector(selector)?.setAttribute(attribute, value);
  }
  for (const link of document.querySelectorAll('.tabbar a, .a-top__nav a')) link.removeAttribute('aria-current');
  document.querySelector('.tabbar a[href$="/tools/"]')?.setAttribute('aria-current', 'page');
  main.replaceWith(fresh);
  toolOpen = true;
  scrollTo(0, 0);
  // Back and forward load real pages again.
  addEventListener('popstate', () => location.reload());
  const holder = fresh.querySelector<HTMLElement>('[data-tool-spec]')!;
  await mountTool(holder, JSON.parse(holder.dataset.toolSpec!) as ToolSpec, { files });
  return true;
}

interface Route {
  id: string;
  /** The tool's page in this page's language, or its English page. */
  href: string;
  name: string;
  blurb: string;
  family: string;
  accepts: FileKind[];
}

const card = document.querySelector<HTMLElement>('[data-dropcard]');
// A file chosen here earlier, for a tool page that was never reached, must not linger in the browser.
clearHandoff();
if (card) {
  const routes: Route[] = JSON.parse(card.dataset.routing || '[]');
  // The words this script shows, in the page's language (docs/ARCHITECTURE.md#languages).
  const words: Record<string, string> = { files: '{n} files', none: 'UseThisKit has no tool for {ext} files yet.', noneKind: 'this kind of', seeAll: 'See all tools', question: 'What would you like to do?', allTools: '/tools/', ...JSON.parse(card.dataset.words || '{}') };
  const local = makeTranslator(document.documentElement.lang || 'en');
  const zone = card.querySelector<HTMLElement>('[data-drop-zone]')!;
  const input = card.querySelector<HTMLInputElement>('[data-drop-input]')!;
  const panel = card.querySelector<HTMLElement>('[data-drop-choices]')!;
  const nameEl = card.querySelector<HTMLElement>('[data-drop-name]')!;
  const metaEl = card.querySelector<HTMLElement>('[data-drop-meta]')!;
  const question = card.querySelector<HTMLElement>('[data-drop-question]')!;
  const list = card.querySelector<HTMLElement>('[data-drop-list]')!;

  const size = (n: number) => (n > 1048576 ? `${local.number(n / 1048576, 1)} MB` : `${local.number(Math.max(1, Math.round(n / 1024)))} KB`);

  const open = async (route: Route, files: File[]) => {
    const fitting = files.filter((f) => matchesKind(f, route.accepts));
    try {
      if (await openInPlace(route.href, fitting)) return;
    } catch {
      /* fall through to an ordinary page load */
    }
    // Second way: keep the file in this browser for a moment and load the tool's page.
    try {
      await putHandoff(route.id, fitting);
    } catch {
      /* a private window may refuse to keep it: the tool page then simply starts empty */
    }
    location.href = route.href;
  };

  const reset = () => {
    panel.hidden = true;
    zone.hidden = false;
    input.value = '';
  };

  const choose = (files: File[]) => {
    if (!files.length) return;
    const first = files[0];
    const matches = routes.filter((r) => matchesKind(first, r.accepts));
    if (matches.length === 1) {
      open(matches[0], files);
      return;
    }
    nameEl.textContent = files.length === 1 ? first.name : words.files.replace('{n}', local.number(files.length));
    metaEl.textContent = size(files.reduce((sum, f) => sum + f.size, 0));
    list.replaceChildren();
    if (matches.length === 0) {
      const ext = first.name.includes('.') ? first.name.slice(first.name.lastIndexOf('.')) : words.noneKind;
      question.textContent = words.none.replace('{ext}', ext);
      const link = document.createElement('a');
      link.className = 'btn btn-secondary';
      link.href = words.allTools;
      link.textContent = words.seeAll;
      list.append(link);
    } else {
      question.textContent = words.question;
      for (const route of matches) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'choice';
        button.dataset.family = route.family;
        const text = document.createElement('span');
        const strong = document.createElement('strong');
        strong.textContent = route.name;
        const small = document.createElement('small');
        small.textContent = route.blurb;
        text.append(strong, small);
        const arrow = document.createElement('span');
        arrow.textContent = '→';
        arrow.setAttribute('aria-hidden', 'true');
        const dot = document.createElement('span');
        dot.className = 'tile tile-sm';
        dot.textContent = route.name.charAt(0);
        dot.style.fontWeight = '700';
        button.append(dot, text, arrow);
        button.addEventListener('click', () => open(route, files));
        list.append(button);
      }
    }
    zone.hidden = true;
    panel.hidden = false;
  };

  input.addEventListener('change', () => choose(Array.from(input.files ?? [])));
  card.querySelector('[data-drop-reset]')!.addEventListener('click', reset);

  let depth = 0;
  card.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; zone.classList.add('is-over'); });
  card.addEventListener('dragover', (e) => e.preventDefault());
  card.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) zone.classList.remove('is-over'); });
  card.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    zone.classList.remove('is-over');
    choose(Array.from(e.dataTransfer?.files ?? []));
  });
  // A file dropped anywhere else on the page should not make the browser open it.
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    // Once a tool is open, it takes dropped files itself.
    if (!toolOpen && !card.contains(e.target as Node)) choose(Array.from(e.dataTransfer?.files ?? []));
  });
}
