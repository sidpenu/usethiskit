// SPDX-License-Identifier: AGPL-3.0-or-later
// Unlock PDF's screen: choose a locked PDF, type its password once, and a copy without
// the password is made straight away. A PDF that opens without a password is told so.
// The PDF work happens in the worker (the shared PDF engine).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, h, messageOf, notice, plural, resultCard, spinner } from '@usethiskit/tool-sdk/ui';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

const DOC = 'doc';
const MIME = 'application/pdf';

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;

  const problems = h('div', { class: 'unlocknotes' });
  const locked = h('div', { class: 'locklocked', hidden: true });
  const state = h('div', { class: 'unlockstate', hidden: true });
  const done = h('div', { class: 'unlockdone', hidden: true });
  const zone = dropZone({
    title: t('Drop a locked PDF here'),
    touchTitle: t('Choose a locked PDF'),
    hint: t('You type its password once, and save a copy that opens without it.'),
    buttonLabel: t('Choose a PDF'),
    icon: 'lock-key-open',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => opener.open(files[0], rejected[0]),
  });
  const view = h('section', { class: 'work unlockwork', 'aria-label': t('Unlock PDF') }, problems, zone, locked, state, done);
  root.append(view);

  function show(mode: 'empty' | 'locked' | 'state' | 'done') {
    zone.hidden = mode !== 'empty';
    locked.hidden = mode !== 'locked';
    state.hidden = mode !== 'state';
    done.hidden = mode !== 'done';
    host.busy(mode !== 'empty');
  }
  function reset() {
    engine.call('reset').catch(() => {});
    problems.replaceChildren();
    state.replaceChildren();
    done.replaceChildren();
    host.primary(null);
    show('empty');
    host.reveal();
  }
  const another = () => button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset });

  const opener = oneFile({
    ctx,
    id: DOC,
    problems,
    locked,
    onStart: () => host.primary(null),
    onLocked: () => show('locked'),
    onFail: () => show('empty'),
    onAnother: reset,
    onOpen: (file, info, password) => (password === undefined ? showFree(file.name) : unlock(file.name, info.pages)),
  });
  acceptDrops(view, manifest.accepts, (files, rejected) => opener.open(files[0], rejected[0]));
  host.onFiles((files) => opener.open(files[0]));
  host.primary(null);

  /** The PDF opened without a password: there is nothing to remove, and no copy is made. */
  function showFree(name: string) {
    state.replaceChildren(
      h('p', { class: 'unlockname', text: name }),
      notice('info', t('This PDF has no password to open it. It already opens freely, so there is nothing to remove.')),
      h('div', { class: 'unlockactions' }, another()),
    );
    show('state');
    host.reveal();
  }

  async function unlock(name: string, pages: number) {
    state.replaceChildren(h('p', { class: 'unlockname', text: name }), h('p', { class: 'unlockbusy', role: 'status' }, spinner('sm'), t('Removing the password…')));
    show('state');
    try {
      const { bytes } = await engine.call<{ bytes: Uint8Array }>('unprotect', { id: DOC });
      const dot = name.lastIndexOf('.');
      const outName = cleanFileName(`${dot > 0 ? name.slice(0, dot) : name}-unlocked.pdf`, 'document.pdf');
      const save = () => host.save(outName, bytes, MIME);
      const card = resultCard({
        title: t('Your PDF now opens without a password'),
        meta: `${outName} · ${plural(pages, 'page')}`,
        size: { after: bytes.length },
        canShare: host.canShare,
        onDownload: save,
        onShare: () => host.share(outName, bytes, MIME),
        againLabel: t('Unlock another PDF'),
        onAgain: reset,
      });
      done.replaceChildren(
        card.element,
        h('p', { class: 'unlockdone__note' }, h('strong', { text: t('The copy was opened again and checked: it opens with no password and has every page.') }), ' ', t('Anyone who gets this copy can read it, so keep it somewhere safe. Your locked original is unchanged.')),
      );
      state.replaceChildren();
      show('done');
      host.primary({ label: t('Download'), enabled: true, run: save, element: card.downloadButton });
      host.reveal();
      card.downloadButton.focus();
    } catch (error) {
      state.replaceChildren(h('p', { class: 'unlockname', text: name }), h('div', { class: 'unlockactions' }, another()));
      problems.replaceChildren(notice('error', messageOf(error)));
    }
  }
}
