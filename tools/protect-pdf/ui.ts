// SPDX-License-Identifier: AGPL-3.0-or-later
// Protect PDF's screen: type a password twice and save a locked copy, or, for a PDF that
// was opened with its password, save a copy without one.
// The PDF work happens in the worker (the shared PDF engine).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, h, icon, iconButton, messageOf, notice, plural, resultCard, working } from '@usethiskit/tool-sdk/ui';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import { createPagePreview, createPhoneShell } from '@usethiskit/pdf-engine/phone-shell';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

const DOC = 'doc';
const MIME = 'application/pdf';

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;
  let baseName = 'document';
  let pages = 0;

  const problems = h('div', { class: 'locknotes' });
  const locked = h('div', { class: 'locklocked', hidden: true });
  const form = h('div', { class: 'lockform' });
  /** The form, in a box of its own: on a phone the box becomes the dark editor (phone-shell.ts). */
  const editor = h('div', { class: 'lockeditor', hidden: true }, form);
  const done = h('div', { class: 'lockdone', hidden: true });
  const zone = dropZone({
    title: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    hint: t('Lock it with a password, or remove the password from a PDF you can open.'),
    buttonLabel: t('Choose a PDF'),
    icon: 'lock-key',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => opener.open(files[0], rejected[0]),
  });
  const view = h('section', { class: 'work lockwork', 'aria-label': t('Protect PDF') }, problems, zone, locked, editor, done);
  root.append(view);

  // On a phone the editor is a dark screen: a page of the PDF in the middle, and the password as the slim line, shown as
  // it is typed, with an eye to hide it (docs/DESIGN.md). There is one field, so there is no second one to catch a
  // typo: that is why it shows. One press on Save makes and saves the locked copy.
  /** What Save makes: a locked copy, or, for a PDF opened with its password, a copy without one. */
  let job: 'protect' | 'unprotect' = 'protect';
  let phonePassword = '';
  let phoneShown = true;
  const phoneField = h('input', { class: 'pp__field', id: 'pp-password', type: 'text', autocomplete: 'new-password', spellcheck: 'false', autocapitalize: 'off', placeholder: t('Password'), 'aria-describedby': 'pp-password-problem' });
  const phoneEye = iconButton('eye', t('Hide the password'), () => {
    phoneShown = !phoneShown;
    phoneField.type = phoneShown ? 'text' : 'password';
    phoneEye.setAttribute('aria-pressed', String(!phoneShown));
  }, 20);
  phoneEye.setAttribute('aria-pressed', 'false');
  const phoneProblem = h('p', { class: 'pp__problem', id: 'pp-password-problem', role: 'status' });
  phoneField.addEventListener('input', () => {
    phonePassword = phoneField.value;
    phone.paint();
  });
  const preview = createPagePreview(ctx, DOC);
  const phone = createPhoneShell<{ what: 'protect' | 'unprotect'; bytes: Uint8Array }>({
    ctx,
    editor,
    name: t('Protect'),
    stage: preview.stage,
    pager: preview.pager,
    zoomCancel: () => {},
    menu: [{ label: t('Choose another PDF'), icon: 'open', run: () => reset() }],
    changed: () => job === 'protect' && phonePassword.length > 0,
    close: () => reset(),
    entries: () => {
      if (job === 'unprotect') phone.words('unlock', t('It opens with a password now. Save makes a copy without one.'));
      else {
        phone.line(
          'password',
          () => [h('label', { class: 'studio__slimlabel', for: 'pp-password', text: t('Password') }), phoneField, phoneEye, phoneProblem],
          () => (phoneProblem.textContent = phonePassword.includes(',') ? t('A password cannot contain a comma here.') : ''),
          true,
        );
      }
      return [];
    },
    save: {
      key: () => `${job}:${phonePassword}`,
      missing: () => (job === 'unprotect' ? '' : !phonePassword ? t('Type the password that will open the copy.') : phonePassword.includes(',') ? t('A password cannot contain a comma here.') : ''),
      make: async () => ({ what: job, bytes: (await engine.call<{ bytes: Uint8Array }>(job, job === 'protect' ? { id: DOC, password: phonePassword } : { id: DOC })).bytes }),
      file: (made) => ({ name: outNameOf(made.what), bytes: made.bytes, mime: MIME }),
      show: (made, saved) => showResult(made.what, made.bytes, saved),
      fail: (error) => problems.replaceChildren(notice('error', messageOf(error))),
      attend: () => phoneField.focus(),
    },
  });

  function show(mode: 'empty' | 'locked' | 'form' | 'done') {
    zone.hidden = mode !== 'empty';
    locked.hidden = mode !== 'locked';
    editor.hidden = mode !== 'form';
    done.hidden = mode !== 'done';
    host.busy(mode !== 'empty');
    if (mode === 'form') phone.sync();
  }
  function reset() {
    engine.call('reset').catch(() => {});
    problems.replaceChildren();
    form.replaceChildren();
    done.replaceChildren();
    phonePassword = '';
    phoneField.value = '';
    preview.clear();
    phone.reset();
    host.primary(null);
    show('empty');
    host.reveal();
  }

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
      pages = info.pages;
      const dot = file.name.lastIndexOf('.');
      baseName = dot > 0 ? file.name.slice(0, dot) : file.name;
      job = password === undefined ? 'protect' : 'unprotect';
      phone.reset();
      if (phone.wants()) void preview.open(info.pages, file.name, (w, hh) => phone.shape(w, hh));
      if (password === undefined) showLockForm(file.name);
      else showUnlockForm(file.name);
    },
  });
  acceptDrops(view, manifest.accepts, (files, rejected) => opener.open(files[0], rejected[0]));
  host.onFiles((files) => opener.open(files[0]));
  host.primary(null);

  const another = () => button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset });

  function showLockForm(name: string) {
    const first = h('input', { class: 'pwrow__input', id: 'lock-first', type: 'password', autocomplete: 'new-password', spellcheck: 'false' });
    const second = h('input', { class: 'pwrow__input', id: 'lock-second', type: 'password', autocomplete: 'new-password', spellcheck: 'false' });
    const reveal = h('input', { type: 'checkbox', id: 'lock-show' });
    const state = h('p', { class: 'lockstate', role: 'status', 'aria-live': 'polite' });
    const go = button(t('Lock this PDF'), { kind: 'primary', size: 'lg', icon: 'lock-key', onClick: () => produce('protect', first.value, go) });
    const check = () => {
      const a = first.value;
      const b = second.value;
      let text = t('Type the password twice.');
      let bad = false;
      if (a.includes(',')) [text, bad] = [t('A password cannot contain a comma here.'), true];
      else if (a && b && a !== b) [text, bad] = [t('The two passwords are not the same.'), true];
      else if (a && a === b) text = a.length < 10 ? t('They match. A longer password, such as four words, is much harder to guess.') : t('They match.');
      state.textContent = text;
      state.classList.toggle('is-bad', bad);
      const ready = a.length > 0 && a === b && !a.includes(',');
      go.disabled = !ready;
      if (!phone.on()) host.primary({ label: t('Lock this PDF'), enabled: ready, run: () => produce('protect', first.value, go), element: go });
    };
    first.addEventListener('input', check);
    second.addEventListener('input', check);
    second.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !go.disabled) produce('protect', first.value, go);
    });
    reveal.addEventListener('change', () => {
      first.type = second.type = reveal.checked ? 'text' : 'password';
    });
    form.replaceChildren(
      h('p', { class: 'lockname', text: name }),
      h('p', { class: 'lockhead', text: t('Choose the password that will be needed to open the copy.') }),
      h('div', { class: 'lockfield' }, h('label', { for: 'lock-first', text: t('Password') }), first),
      h('div', { class: 'lockfield' }, h('label', { for: 'lock-second', text: t('Type it again') }), second),
      h('label', { class: 'check', for: 'lock-show' }, reveal, h('span', { text: t('Show the password') })),
      state,
      h('div', { class: 'lockactions' }, go, another()),
      h('p', { class: 'lockline' }, icon('lock', 14), t('The file and the password stay on this device.')),
    );
    show('form');
    check();
    host.reveal();
    if (!phone.on()) first.focus();
  }

  function showUnlockForm(name: string) {
    const go = button(t('Remove the password'), { kind: 'primary', size: 'lg', icon: 'check-small', onClick: () => produce('unprotect', '', go) });
    form.replaceChildren(
      h('p', { class: 'lockname', text: name }),
      h('p', { class: 'lockhead', text: t('This PDF is locked, and you opened it with its password. You can save a copy that opens without one.') }),
      notice('warn', t('Anyone who gets the unlocked copy can read it. Keep it somewhere safe.')),
      h('div', { class: 'lockactions' }, go, another()),
      h('p', { class: 'lockline' }, icon('lock', 14), t('The file and the password stay on this device.')),
    );
    show('form');
    if (!phone.on()) host.primary({ label: t('Remove the password'), enabled: true, run: () => produce('unprotect', '', go), element: go });
    host.reveal();
  }

  async function produce(what: 'protect' | 'unprotect', password: string, go: HTMLButtonElement) {
    working(go, true);
    host.primary(null);
    problems.replaceChildren();
    try {
      const { bytes } = await engine.call<{ bytes: Uint8Array }>(what, what === 'protect' ? { id: DOC, password } : { id: DOC });
      showResult(what, bytes);
    } catch (error) {
      working(go, false);
      problems.replaceChildren(notice('error', messageOf(error)));
    }
  }

  const outNameOf = (what: 'protect' | 'unprotect') => cleanFileName(`${baseName}-${what === 'protect' ? 'locked' : 'unlocked'}.pdf`, 'document.pdf');

  /** The result. `saved` is true when the press on Save, on a phone, has already saved the file. */
  function showResult(what: 'protect' | 'unprotect', bytes: Uint8Array, saved = false) {
    {
      const outName = outNameOf(what);
      const save = () => host.save(outName, bytes, MIME);
      const card = resultCard({
        title: what === 'protect' ? (saved ? t('Your locked PDF is saved') : t('Your locked PDF is ready')) : saved ? t('Your unlocked PDF is saved') : t('Your unlocked PDF is ready'),
        meta: `${outName} · ${plural(pages, 'page')}`,
        size: { after: bytes.length },
        canShare: host.canShare,
        onDownload: save,
        onShare: () => host.share(outName, bytes, MIME),
        againLabel: t('Choose another PDF'),
        onAgain: reset,
      });
      done.replaceChildren(
        card.element,
        what === 'protect'
          ? h('p', { class: 'lockdone__note' }, h('strong', { text: t('The saved copy was opened again and checked: it refuses a wrong password and opens with yours.') }), ' ', t('A forgotten password cannot be recovered, so keep your original PDF. Send the password separately from the file.'))
          : h('p', { class: 'lockdone__note' }, h('strong', { text: t('The saved copy was opened again and checked: it opens without a password.') }), ' ', t('Anyone who gets it can read it.')),
      );
      if (saved) card.downloadButton.querySelector('span')!.textContent = t('Download again');
      form.replaceChildren();
      show('done');
      host.primary({ label: saved ? t('Download again') : t('Download'), enabled: true, run: save, element: card.downloadButton });
      host.reveal();
      card.downloadButton.focus();
    }
  }
}
