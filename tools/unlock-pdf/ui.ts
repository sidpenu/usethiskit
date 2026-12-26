// SPDX-License-Identifier: AGPL-3.0-or-later
// Unlock PDF's screen: choose a locked PDF, type its password once, and a copy without
// the password is made straight away. A PDF that opens without a password is told so.
// The PDF work happens in the worker (the shared PDF engine).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, h, messageOf, notice, plural, resultCard, spinner } from '@usethiskit/tool-sdk/ui';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import { createPagePreview, createPhoneShell } from '@usethiskit/pdf-engine/phone-shell';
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
  /** Only a phone shows this: the unlocked PDF's page, before the copy is saved (phone-shell.ts). */
  const editor = h('div', { class: 'unlockeditor', hidden: true });
  const view = h('section', { class: 'work unlockwork', 'aria-label': t('Unlock PDF') }, problems, zone, locked, state, editor, done);
  root.append(view);

  // On a phone, once the password was right, the editor shows a page of the PDF and a few words, and one press on Save
  // makes and saves the copy without a password (docs/DESIGN.md). A computer shows the result at once, as before.
  let openName = '';
  let openPages = 0;
  const preview = createPagePreview(ctx, DOC);
  const phone = createPhoneShell<Uint8Array>({
    ctx,
    editor,
    name: t('Unlock'),
    stage: preview.stage,
    pager: preview.pager,
    zoomCancel: () => {},
    menu: [{ label: t('Choose another PDF'), icon: 'open', run: () => reset() }],
    changed: () => false,
    close: () => reset(),
    entries: () => {
      phone.words('unlock', t('The password was right. Save makes a copy that opens without it.'));
      return [];
    },
    save: {
      key: () => openName,
      missing: () => '',
      make: async () => (await engine.call<{ bytes: Uint8Array }>('unprotect', { id: DOC })).bytes,
      file: (bytes) => ({ name: outNameOf(openName), bytes, mime: MIME }),
      show: (bytes, saved) => showResult(openName, openPages, bytes, saved),
      fail: (error) => problems.replaceChildren(notice('error', messageOf(error))),
    },
  });

  function show(mode: 'empty' | 'locked' | 'state' | 'edit' | 'done') {
    zone.hidden = mode !== 'empty';
    locked.hidden = mode !== 'locked';
    state.hidden = mode !== 'state';
    editor.hidden = mode !== 'edit';
    done.hidden = mode !== 'done';
    host.busy(mode !== 'empty');
    if (mode === 'edit') phone.sync();
  }
  function reset() {
    engine.call('reset').catch(() => {});
    problems.replaceChildren();
    state.replaceChildren();
    done.replaceChildren();
    preview.clear();
    phone.reset();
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
    onOpen: (file, info, password) => {
      if (password === undefined) return showFree(file.name);
      if (!phone.wants()) return unlock(file.name, info.pages);
      // A phone shows the unlocked page first, and saves the copy on Save.
      openName = file.name;
      openPages = info.pages;
      phone.reset();
      show('edit');
      host.reveal();
      return preview.open(info.pages, file.name, (w, hh) => phone.shape(w, hh));
    },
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
      showResult(name, pages, bytes);
    } catch (error) {
      state.replaceChildren(h('p', { class: 'unlockname', text: name }), h('div', { class: 'unlockactions' }, another()));
      problems.replaceChildren(notice('error', messageOf(error)));
    }
  }

  const outNameOf = (name: string) => {
    const dot = name.lastIndexOf('.');
    return cleanFileName(`${dot > 0 ? name.slice(0, dot) : name}-unlocked.pdf`, 'document.pdf');
  };

  /** The result. `saved` is true when the press on Save, on a phone, has already saved the file. */
  function showResult(name: string, pages: number, bytes: Uint8Array, saved = false) {
    {
      const outName = outNameOf(name);
      const save = () => host.save(outName, bytes, MIME);
      const card = resultCard({
        title: saved ? t('Your unlocked PDF is saved') : t('Your PDF now opens without a password'),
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
      if (saved) card.downloadButton.querySelector('span')!.textContent = t('Download again');
      state.replaceChildren();
      show('done');
      host.primary({ label: saved ? t('Download again') : t('Download'), enabled: true, run: save, element: card.downloadButton });
      host.reveal();
      card.downloadButton.focus();
    }
  }
}
