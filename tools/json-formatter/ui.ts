// SPDX-License-Identifier: AGPL-3.0-or-later
// The JSON Formatter's screen. Paste on the left, read the result on the right.
// All processing happens in the worker (core.ts).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, fileInput, formatBytes, h, icon, messageOf, plural, replaceExtension } from '@usethiskit/tool-sdk/ui';
import { t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';
import type { FormatOutcome, JsonStats } from './core.ts';

type Mode = 'format' | 'minify';
type Indent = 2 | 4 | 'tab';

const SAMPLE = `{"order":{"id":12345678901234567890,"placed":"2026-12-07T09:30:00Z","paid":true,
"customer":{"name":"Asha Rao","email":"asha@example.com"},"items":[{"sku":"TEA-200","qty":2,"price":4.50},
{"sku":"MUG-01","qty":1,"price":12.00}],"note":null}}`;

/** Above this size the result is only rebuilt when a button is pressed, not on every keystroke. */
const LIVE_LIMIT = 1_500_000;

export function mount({ root, host, engine }: FrameContext): void {
  let mode: Mode = 'format';
  let indent: Indent = 2;
  let fileName = 'formatted.json';
  let result = '';
  let run = 0;
  let timer = 0;

  const input = h('textarea', {
    class: 'codearea',
    id: 'json-in',
    spellcheck: 'false',
    autocomplete: 'off',
    autocapitalize: 'off',
    rows: '14',
    placeholder: t('Paste JSON here, or open a file'),
    'aria-describedby': 'json-status',
  });
  const output = h('textarea', { class: 'codearea', id: 'json-out', readOnly: true, spellcheck: 'false', rows: '14', 'aria-label': t('Result') });
  const status = h('div', { class: 'jsonstatus', id: 'json-status', role: 'status', 'aria-live': 'polite' });
  const problemBox = h('div', { class: 'jsonproblem', hidden: true });

  const copyButton = button(t('Copy'), { kind: 'secondary', size: 'sm', icon: 'copy', onClick: copy });
  const saveButton = button(t('Download'), { kind: 'secondary', size: 'sm', icon: 'download', onClick: () => result && host.save(fileName, result, 'application/json') });
  const shareButton = host.canShare ? button(t('Share'), { kind: 'secondary', size: 'sm', icon: 'share', onClick: () => result && host.share(fileName, result, 'application/json') }) : null;

  const modeButtons = (['format', 'minify'] as Mode[]).map((m) =>
    h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(m === mode), onclick: () => setMode(m) }, icon(m === 'format' ? 'format' : 'minify', 16), m === 'format' ? t('Format') : t('Minify')),
  );
  const indentButtons = ([2, 4, 'tab'] as Indent[]).map((v) =>
    h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(v === indent), onclick: () => setIndent(v) }, v === 'tab' ? t('Tab') : t('{n} spaces', { n: v })),
  );
  const indentGroup = h('div', { class: 'segmented', role: 'group', 'aria-label': t('Indent') }, ...indentButtons);

  const open = fileInput(manifest.accepts, false, (files, rejected) => loadFile(files[0] ?? rejected[0]));

  const view = h(
    'section',
    { class: 'work jsonwork', 'aria-label': t('JSON Formatter') },
    h(
      'div',
      { class: 'toolbar' },
      h('div', { class: 'segmented', role: 'group', 'aria-label': t('What to do') }, ...modeButtons),
      indentGroup,
      h('span', { class: 'toolbar__gap' }),
      button(t('Open file'), { kind: 'secondary', size: 'sm', icon: 'open', onClick: () => open.click() }),
      button(t('Example'), { kind: 'quiet', size: 'sm', onClick: () => setText(SAMPLE, 'example.json') }),
      button(t('Clear'), { kind: 'quiet', size: 'sm', icon: 'clear', onClick: () => setText('', 'formatted.json') }),
      open,
    ),
    h(
      'div',
      { class: 'jsonpanes' },
      h('div', { class: 'jsonpane' }, h('label', { class: 'jsonpane__label', for: 'json-in', text: t('Your JSON') }), input),
      h('div', { class: 'jsonpane' }, h('div', { class: 'jsonpane__head' }, h('span', { class: 'jsonpane__label', text: t('Result') }), h('span', { class: 'toolbar__gap' }), copyButton, saveButton, shareButton), output, problemBox),
    ),
    status,
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  root.append(view);
  acceptDrops(view, manifest.accepts, (files, rejected) => loadFile(files[0] ?? rejected[0]));
  host.onFiles((files) => loadFile(files[0]));
  host.primary(null);

  input.addEventListener('input', () => {
    clearTimeout(timer);
    if (input.value.length > LIVE_LIMIT) {
      setStatus('info', t('Large input ({size}). Press Format or Minify to process it.', { size: formatBytes(input.value.length) }));
      return;
    }
    timer = setTimeout(process, 180) as unknown as number;
  });
  process();

  function setMode(next: Mode) {
    mode = next;
    modeButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((['format', 'minify'] as Mode[])[i] === mode)));
    indentGroup.hidden = mode === 'minify';
    process();
  }
  function setIndent(next: Indent) {
    indent = next;
    indentButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(([2, 4, 'tab'] as Indent[])[i] === indent)));
    process();
  }
  function setText(text: string, name: string) {
    input.value = text;
    fileName = name;
    process();
    input.focus();
  }

  async function loadFile(file: File | undefined) {
    if (!file) return;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      setText(text, cleanFileName(replaceExtension(file.name, 'json'), 'formatted.json'));
    } catch {
      setStatus('error', t('"{name}" is not a text file UseThisKit can read. JSON files must be saved as UTF-8 text.', { name: file.name }));
    }
  }

  function setStatus(kind: 'ok' | 'info' | 'error', text: string) {
    status.className = `jsonstatus jsonstatus-${kind}`;
    status.replaceChildren(icon(kind === 'ok' ? 'check' : kind === 'error' ? 'warning' : 'info', 18), h('span', { text }));
  }

  function setResult(text: string) {
    result = text;
    output.value = text;
    output.hidden = false;
    problemBox.hidden = true;
    for (const b of [copyButton, saveButton, shareButton]) if (b) b.disabled = !text;
  }

  function describeStats(stats: JsonStats, outLength: number): string {
    const parts = [plural(stats.keys, 'key'), plural(stats.objects, 'object'), plural(stats.arrays, 'list'), formatBytes(new Blob([result]).size)];
    void outLength;
    return t('Valid JSON. {details}.', { details: parts.join(', ') });
  }

  async function process() {
    const text = input.value;
    const mine = ++run;
    host.busy(text.trim() !== '');
    if (text.trim() === '') {
      setResult('');
      setStatus('info', t('Paste JSON on the left, or open a file. The result appears as you type.'));
      return;
    }
    let outcome: FormatOutcome;
    try {
      outcome = await engine.call<FormatOutcome>('format', { text, mode, indent });
    } catch (error) {
      if (mine === run) setStatus('error', messageOf(error));
      return;
    }
    if (mine !== run) return;
    if (outcome.ok) {
      setResult(outcome.text);
      setStatus('ok', describeStats(outcome.stats, outcome.text.length));
      const notes: string[] = [];
      if (outcome.stats.exactNumbers) {
        const numbers = plural(outcome.stats.exactNumbers, 'number');
        notes.push(outcome.stats.exactNumbers === 1 ? t('{numbers} here is too large or too precise for most formatters. UseThisKit kept it exactly as written.', { numbers }) : t('{numbers} here are too large or too precise for most formatters. UseThisKit kept them exactly as written.', { numbers }));
      }
      if (outcome.stats.duplicateKeys.length) notes.push(t('The key "{key}" appears more than once in the same object. Both were kept.', { key: outcome.stats.duplicateKeys[0] }));
      if (notes.length) status.append(h('span', { class: 'jsonstatus__note', text: notes.join(' ') }));
      return;
    }
    // Not valid: explain where, and offer the common fixes if they would work.
    const p = outcome.problem;
    result = '';
    for (const b of [copyButton, saveButton, shareButton]) if (b) b.disabled = true;
    output.hidden = true;
    problemBox.hidden = false;
    const lineText = text.split('\n')[p.line - 1] ?? '';
    const from = Math.max(0, p.column - 41);
    const excerpt = lineText.slice(from, from + 80);
    const show = button(t('Go to line {n}', { n: p.line }), { kind: 'secondary', size: 'sm', onClick: () => { input.focus(); input.setSelectionRange(p.offset, Math.min(text.length, p.offset + 1)); } });
    // The line is only shown when there is something on it. (An empty slot here would be drawn as the word "null".)
    const code = excerpt.trim() ? [h('pre', { class: 'jsonproblem__code' }, h('span', { text: excerpt }), '\n', h('span', { class: 'jsonproblem__caret', text: ' '.repeat(Math.max(0, p.column - 1 - from)) + '^' }))] : [];
    problemBox.replaceChildren(
      h('p', { class: 'jsonproblem__title' }, icon('warning', 20), h('span', { text: t('Line {line}, column {column}', { line: p.line, column: p.column }) })),
      h('p', { class: 'jsonproblem__text', text: p.message }),
      ...code,
      h('div', { class: 'jsonproblem__actions' }, show),
    );
    setStatus('error', t('This is not valid JSON yet.'));
    try {
      const repair = await engine.call<{ text: string; fixes: string[]; fixed: boolean }>('repair', { text });
      if (mine !== run || !repair.fixed) return;
      const fix = button(t('Fix it for me'), { kind: 'primary', size: 'sm', icon: 'repair', onClick: () => setText(repair.text, fileName) });
      problemBox.querySelector('.jsonproblem__actions')!.prepend(fix);
      problemBox.append(h('p', { class: 'jsonproblem__fixes', text: t('UseThisKit can fix this: it {fixes}. Your values stay the same.', { fixes: repair.fixes.map((fix) => t(fix)).join(', ') }) }));
    } catch {
      /* the explanation above is still shown */
    }
  }

  async function copy() {
    if (!result) return;
    const ok = await host.copy(result);
    const label = copyButton.querySelector('span')!;
    label.textContent = ok ? t('Copied') : t('Select and copy');
    if (!ok) {
      output.focus();
      output.select();
    }
    setTimeout(() => (label.textContent = t('Copy')), 1600);
  }
}
