// SPDX-License-Identifier: AGPL-3.0-or-later
// Remove PDF Metadata's screen: shows what the PDF says about itself, and saves a copy without it.
// The PDF work happens in the worker (the shared PDF engine).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, dropZone, h, icon, messageOf, notice, plural, resultCard, working } from '@usethiskit/tool-sdk/ui';
import { oneFile } from '@usethiskit/pdf-engine/onefile';
import type { CleanReport, PdfDetails } from '@usethiskit/pdf-engine';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';

const DOC = 'doc';
const MIME = 'application/pdf';
const LABELS: [keyof PdfDetails, string][] = [['title', msg('Title')], ['author', msg('Author')], ['subject', msg('Subject')], ['keywords', msg('Keywords')], ['creator', msg('Written with')], ['producer', msg('Made into a PDF by')], ['created', msg('Created')], ['modified', msg('Last changed')]];

/** The details as rows of "what" and "value". */
function rows(d: PdfDetails): [string, string][] {
  const out: [string, string][] = [];
  for (const [key, label] of LABELS) if (d[key]) out.push([t(label), String(d[key])]);
  if (d.description) out.push([t('Longer description'), t('Present. It usually repeats the details above')]);
  if (d.previews) out.push([t('Stored page previews'), plural(d.previews, 'page')]);
  if (d.appData) out.push([t('Data private to the program'), t('Present')]);
  if (d.attachments.length) out.push([t('Attached files'), d.attachments.join(', ')]);
  return out;
}

export function mount(ctx: FrameContext): void {
  const { root, host, engine } = ctx;
  let outName = 'clean.pdf';
  let pages = 0;

  const problems = h('div', { class: 'metanotes' });
  const locked = h('div', { class: 'metalocked', hidden: true });
  const found = h('div', { class: 'metafound', hidden: true });
  const done = h('div', { class: 'metadone', hidden: true });
  const zone = dropZone({
    title: t('Drop a PDF here'),
    touchTitle: t('Choose a PDF'),
    hint: t('See who wrote it, with what and when. Save a copy without those details.'),
    buttonLabel: t('Choose a PDF'),
    icon: 'pdf',
    accepts: manifest.accepts,
    multiple: false,
    touch: host.touch,
    onFiles: (files, rejected) => opener.open(files[0], rejected[0]),
  });
  const view = h('section', { class: 'work metawork', 'aria-label': t('Remove PDF Metadata') }, problems, zone, locked, found, done);
  root.append(view);

  function show(mode: 'empty' | 'locked' | 'found' | 'done') {
    zone.hidden = mode !== 'empty';
    locked.hidden = mode !== 'locked';
    found.hidden = mode !== 'found';
    done.hidden = mode !== 'done';
    host.busy(mode !== 'empty');
  }
  function reset() {
    engine.call('reset').catch(() => {});
    problems.replaceChildren();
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
    onOpen: async (file, info) => {
      pages = info.pages;
      const dot = file.name.lastIndexOf('.');
      outName = cleanFileName(`${dot > 0 ? file.name.slice(0, dot) : file.name}-clean.pdf`, 'clean.pdf');
      showFound(file.name, await engine.call<PdfDetails>('details', { id: DOC }));
    },
  });
  acceptDrops(view, manifest.accepts, (files, rejected) => opener.open(files[0], rejected[0]));
  host.onFiles((files) => opener.open(files[0]));
  host.primary(null);

  function showFound(name: string, d: PdfDetails) {
    const list = rows(d);
    const other = button(t('Choose another PDF'), { kind: 'quiet', size: 'lg', onClick: reset });
    if (!list.length) {
      found.replaceChildren(h('p', { class: 'metaname', text: name }), notice('info', t('This PDF says nothing about itself: no author, no program names, no dates, no attached files. It is fine as it is.')), h('div', { class: 'metaactions' }, other));
      host.primary(null);
      show('found');
      return;
    }
    const keep = h('input', { type: 'checkbox', id: 'meta-attachments', checked: true });
    const go = button(t('Remove these details'), { kind: 'primary', size: 'lg', icon: 'check-small', onClick: () => produce(keep.checked, go) });
    found.replaceChildren(
      h('p', { class: 'metaname', text: name }),
      h('p', { class: 'metahead', text: t('This PDF says the following about itself. Anyone who has the file can read it.') }),
      h('dl', { class: 'metalist' }, ...list.map(([label, value]) => h('div', {}, h('dt', { text: label }), h('dd', { text: value })))),
      ...(d.attachments.length ? [h('label', { class: 'check', for: 'meta-attachments' }, keep, h('span', { text: t('Also remove the {files}', { files: plural(d.attachments.length, 'attached file') }) }))] : []),
      h('div', { class: 'metaactions' }, go, other),
      h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
    );
    host.primary({ label: t('Remove these details'), enabled: true, run: () => produce(keep.checked, go), element: go });
    show('found');
    host.reveal();
  }

  async function produce(attachments: boolean, go: HTMLButtonElement) {
    working(go, true);
    host.primary(null);
    problems.replaceChildren();
    try {
      const report = await engine.call<CleanReport>('cleanDetails', { id: DOC, attachments });
      const save = () => host.save(outName, report.bytes, MIME);
      const card = resultCard({
        title: t('Your PDF is ready'),
        meta: `${outName} · ${plural(pages, 'page')}`,
        size: { after: report.bytes.length },
        canShare: host.canShare,
        onDownload: save,
        onShare: () => host.share(outName, report.bytes, MIME),
        againLabel: t('Choose another PDF'),
        onAgain: reset,
      });
      const kept = report.after.attachments.length;
      const removedCount = rows(report.before).length - (kept ? 1 : 0);
      done.replaceChildren(
        card.element,
        h(
          'p',
          { class: 'metadone__note' },
          removedCount === 1 ? t('1 kind of detail was removed.') : t('{kinds} of detail were removed.', { kinds: plural(removedCount, 'kind') }),
          ' ',
          h('strong', { text: t('The saved copy was opened again and checked: none of them is left.') }),
          kept ? ' ' + (kept === 1 ? t('The {files} you chose to keep is still inside.', { files: plural(kept, 'attached file') }) : t('The {files} you chose to keep are still inside.', { files: plural(kept, 'attached file') })) : '',
        ),
        h('p', { class: 'metadone__note', text: t('The pages were not changed. Names written on a page or on a comment are still there.') }),
      );
      show('done');
      host.primary({ label: t('Download'), enabled: true, run: save, element: card.downloadButton });
      host.reveal();
      card.downloadButton.focus();
    } catch (error) {
      working(go, false);
      problems.replaceChildren(notice('error', messageOf(error)));
    }
  }
}
