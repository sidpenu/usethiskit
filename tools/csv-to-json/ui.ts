// SPDX-License-Identifier: AGPL-3.0-or-later
// CSV to JSON's screen. Paste on the left, read the result on the right, in either direction.
// All processing happens in the worker (core.ts).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { acceptDrops, button, cleanFileName, fileInput, formatBytes, h, icon, messageOf, plural, replaceExtension } from '@usethiskit/tool-sdk/ui';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import manifest from './manifest.ts';
import type { ToCsvResult, ToJsonResult } from './core.ts';

type Direction = 'to-json' | 'to-csv';
const SAMPLE_CSV = 'name,postcode,order id,price,paid\n"Rao, Asha",01234,12345678901234567890,4.50,true\nBen Okoro,90210,12345678901234567891,12,false\n';
const SAMPLE_JSON = '[\n  {"name": "Rao, Asha", "postcode": "01234", "order id": 12345678901234567890, "paid": true},\n  {"name": "Ben Okoro", "postcode": "90210", "order id": 12345678901234567891, "paid": false}\n]';
const SEPARATORS: Record<string, string> = { ',': msg('commas'), ';': msg('semicolons'), '\t': msg('tabs'), '|': msg('upright bars') };
/** Above this size the result is only rebuilt when a button is pressed, not on every keystroke. */
const LIVE_LIMIT = 1_500_000;

export function mount({ root, host, engine }: FrameContext): void {
  let direction: Direction = 'to-json';
  let baseName = 'table';
  let result = '';
  let run = 0;
  let timer = 0;

  const input = h('textarea', { class: 'codearea', id: 'csv-in', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', rows: '14', 'aria-describedby': 'csv-status' });
  const inputLabel = h('label', { class: 'jsonpane__label', for: 'csv-in' });
  const output = h('textarea', { class: 'codearea', id: 'csv-out', readOnly: true, spellcheck: 'false', rows: '14', 'aria-label': t('Result') });
  const status = h('div', { class: 'jsonstatus', id: 'csv-status', role: 'status', 'aria-live': 'polite' });
  const header = h('input', { type: 'checkbox', id: 'csv-header', checked: true });
  const values = h('input', { type: 'checkbox', id: 'csv-values', checked: true });
  const optionRow = h(
    'div',
    { class: 'csvoptions' },
    h('label', { class: 'check', for: 'csv-header' }, header, h('span', { text: t('The first row holds the column names') })),
    h('label', { class: 'check', for: 'csv-values' }, values, h('span', { text: t('Turn plain numbers, true and false into values') })),
  );
  const outName = () => cleanFileName(`${baseName}.${direction === 'to-json' ? 'json' : 'csv'}`, direction === 'to-json' ? 'table.json' : 'table.csv');
  const outMime = () => (direction === 'to-json' ? 'application/json' : 'text/csv');
  const copyButton = button(t('Copy'), { kind: 'secondary', size: 'sm', icon: 'copy', onClick: copy });
  const saveButton = button(t('Download'), { kind: 'secondary', size: 'sm', icon: 'download', onClick: () => result && host.save(outName(), result, outMime()) });
  const shareButton = host.canShare ? button(t('Share'), { kind: 'secondary', size: 'sm', icon: 'share', onClick: () => result && host.share(outName(), result, outMime()) }) : null;
  const directionButtons = (['to-json', 'to-csv'] as Direction[]).map((d) =>
    h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(d === direction), onclick: () => setDirection(d) }, d === 'to-json' ? t('CSV to JSON') : t('JSON to CSV')),
  );
  const open = fileInput(manifest.accepts, false, (files, rejected) => loadFile(files[0] ?? rejected[0]));

  const view = h(
    'section',
    { class: 'work jsonwork', 'aria-label': t('CSV to JSON') },
    h(
      'div',
      { class: 'toolbar' },
      h('div', { class: 'segmented', role: 'group', 'aria-label': t('Which way to convert') }, ...directionButtons),
      h('span', { class: 'toolbar__gap' }),
      button(t('Open file'), { kind: 'secondary', size: 'sm', icon: 'open', onClick: () => open.click() }),
      button(t('Example'), { kind: 'quiet', size: 'sm', onClick: () => setText(direction === 'to-json' ? SAMPLE_CSV : SAMPLE_JSON, 'example') }),
      button(t('Clear'), { kind: 'quiet', size: 'sm', icon: 'clear', onClick: () => setText('', 'table') }),
      open,
    ),
    optionRow,
    h(
      'div',
      { class: 'jsonpanes' },
      h('div', { class: 'jsonpane' }, inputLabel, input),
      h('div', { class: 'jsonpane' }, h('div', { class: 'jsonpane__head' }, h('span', { class: 'jsonpane__label', text: t('Result') }), h('span', { class: 'toolbar__gap' }), copyButton, saveButton, shareButton), output),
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
      setStatus('info', t('Large input ({size}). Press CSV to JSON or JSON to CSV to convert it.', { size: formatBytes(input.value.length) }));
      return;
    }
    timer = setTimeout(process, 180) as unknown as number;
  });
  header.addEventListener('change', process);
  values.addEventListener('change', process);
  setDirection('to-json');

  function setDirection(next: Direction) {
    direction = next;
    directionButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((['to-json', 'to-csv'] as Direction[])[i] === direction)));
    optionRow.hidden = direction !== 'to-json';
    inputLabel.textContent = direction === 'to-json' ? t('Your CSV') : t('Your JSON');
    input.placeholder = direction === 'to-json' ? t('Paste CSV here, or open a file') : t('Paste JSON here, or open a file');
    process();
  }
  function setText(text: string, name: string) {
    input.value = text;
    baseName = name;
    process();
    input.focus();
  }

  async function loadFile(file: File | undefined) {
    if (!file) return;
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const isJson = /\.json$/i.test(file.name) || file.type === 'application/json';
      baseName = replaceExtension(file.name, 'x').slice(0, -2);
      input.value = text;
      setDirection(isJson ? 'to-csv' : 'to-json');
    } catch {
      setStatus('error', t('"{name}" is not a text file UseThisKit can read. Save it as UTF-8 text and try again.', { name: file.name }));
    }
  }

  function setStatus(kind: 'ok' | 'info' | 'error', text: string, note = '') {
    status.className = `jsonstatus jsonstatus-${kind}`;
    status.replaceChildren(icon(kind === 'ok' ? 'check' : kind === 'error' ? 'warning' : 'info', 18), h('span', { text }));
    if (note) status.append(h('span', { class: 'jsonstatus__note', text: note }));
  }
  function setResult(text: string) {
    result = text;
    output.value = text;
    for (const b of [copyButton, saveButton, shareButton]) if (b) b.disabled = !text;
  }

  async function process() {
    const text = input.value;
    const mine = ++run;
    host.busy(text.trim() !== '');
    if (text.trim() === '') {
      setResult('');
      setStatus('info', direction === 'to-json' ? t('Paste a table on the left, or open a file. The result appears as you type.') : t('Paste JSON on the left, or open a file. The result appears as you type.'));
      return;
    }
    try {
      if (direction === 'to-json') {
        const out = await engine.call<ToJsonResult>('toJson', { text, header: header.checked, values: values.checked });
        if (mine !== run) return;
        setResult(out.text);
        const notes: string[] = [];
        if (out.keptAsText) {
          const cells = plural(out.keptAsText, 'cell');
          notes.push(out.keptAsText === 1 ? t('{cells} that looks like a number was kept as text, so that nothing is lost: leading zeros, long IDs and the like.', { cells }) : t('{cells} that look like numbers were kept as text, so that nothing is lost: leading zeros, long IDs and the like.', { cells }));
        }
        if (out.renamed.length) notes.push(t('Column names made up or made unique: {names}.', { names: out.renamed.join(', ') }));
        setStatus('ok', t('{rows}, {columns}. Separated by {separator}.', { rows: plural(out.rows, 'row'), columns: plural(out.columns, 'column'), separator: t(SEPARATORS[out.separator]) }), notes.join(' '));
      } else {
        const out = await engine.call<ToCsvResult>('toCsv', { text });
        if (mine !== run) return;
        setResult(out.text);
        const nested = out.nested ? (out.nested === 1 ? t('{cells} holds a list or a record, written as JSON text.', { cells: plural(out.nested, 'cell') }) : t('{cells} hold a list or a record, written as JSON text.', { cells: plural(out.nested, 'cell') })) : '';
        setStatus('ok', t('{rows}, {columns}.', { rows: plural(out.rows, 'row'), columns: plural(out.columns, 'column') }), nested);
      }
    } catch (error) {
      if (mine !== run) return;
      setResult('');
      setStatus('error', messageOf(error));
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
