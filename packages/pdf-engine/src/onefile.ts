// SPDX-License-Identifier: AGPL-3.0-or-later
// For tool screens that work on one PDF at a time: starts the engine, opens the
// file the person chose, and asks for its password when it has one.
// Plain DOM. The styles of the password row are in workspace.css.

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { button, h, icon, messageOf, notice } from '@usethiskit/tool-sdk/ui';
import { t } from '@usethiskit/tool-sdk/i18n';
import type { PdfInfo } from './index.ts';

export interface OneFileOptions {
  ctx: FrameContext;
  /** The name the file is kept under in the engine. */
  id: string;
  /** Where problems are shown. */
  problems: HTMLElement;
  /** Where the password question is shown. The caller makes it visible in `onLocked`. */
  locked: HTMLElement;
  /** The file is about to be read: forget the one before it. */
  onStart: () => void;
  onLocked: () => void;
  /** The file is open. `password` is set when it needed one. */
  onOpen: (file: File, info: PdfInfo, password: string | undefined) => void | Promise<void>;
  /** The file could not be opened. The problem is already on screen. */
  onFail: () => void;
  onAnother: () => void;
}

export interface OneFile {
  open(file: File | undefined, rejected?: File): void;
  /** Resolves when the engine is ready. */
  ready: Promise<void>;
}

export function oneFile(options: OneFileOptions): OneFile {
  const { host, engine } = options.ctx;
  let turn = 0;
  const ready = (async () => {
    const wasm = await host.asset('mupdf');
    await engine.call('init', { wasm }, { transfer: [wasm] });
  })();
  ready.catch(() => {});

  async function load(file: File, password?: string) {
    options.problems.replaceChildren();
    options.onStart();
    const mine = ++turn;
    try {
      await ready;
      const bytes = await file.arrayBuffer();
      const info = await engine.call<PdfInfo>('open', { id: options.id, bytes, password }, { transfer: [bytes] });
      if (mine !== turn) return;
      if (info.needsPassword) {
        ask(file, false);
        return;
      }
      if (info.repaired) options.problems.replaceChildren(notice('warn', t('This file was damaged and has been repaired to open it. Check the result with extra care.')));
      await options.onOpen(file, info, password);
    } catch (error) {
      if (mine !== turn) return;
      if ((error as { code?: string }).code === 'wrong-password') {
        ask(file, true);
        return;
      }
      options.onFail();
      options.problems.replaceChildren(notice('error', `"${file.name}": ${messageOf(error)}`));
    }
  }

  function ask(file: File, wrong: boolean) {
    const input = h('input', { class: 'pwrow__input', type: 'password', autocomplete: 'off', placeholder: t('Password'), 'aria-label': t('Password for {name}', { name: file.name }) });
    const open = () => load(file, input.value);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') open();
    });
    options.locked.replaceChildren(
      h(
        'div',
        { class: 'pwrow' },
        h('span', { class: 'tile tile-sm' }, icon('lock-key', 20)),
        h('p', { class: 'pwrow__text' }, h('strong', { text: file.name }), ' ', wrong ? t('That password did not work. Try again.') : t('is locked with a password. It is checked on this device only.')),
        input,
        button(t('Open'), { kind: 'primary', size: 'sm', onClick: open }),
      ),
      button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: options.onAnother }),
    );
    options.onLocked();
    input.focus();
  }

  return {
    ready,
    open(file, rejected) {
      if (file) void load(file);
      else if (rejected) options.problems.replaceChildren(notice('error', t('"{name}" is not a PDF. This tool takes PDF files.', { name: rejected.name })));
    },
  };
}
