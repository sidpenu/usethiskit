// SPDX-License-Identifier: AGPL-3.0-or-later
// Turns a table saved as CSV into JSON, and JSON back into CSV, without changing the data.
//
// Two rules keep it honest:
//   - Text stays text. "007", a phone number or a 20-digit ID is never turned into a number
//     unless the number would be written back exactly the same way.
//   - JSON is read token by token. Its numbers are copied as they were written, so nothing is rounded.
//
// No library. CSV follows RFC 4180, with the separator worked out from the first line.

import { ToolError } from '@usethiskit/tool-sdk/protocol';
import { msg, t } from '@usethiskit/tool-sdk/i18n';

export type Separator = ',' | ';' | '\t' | '|';

export interface CsvTable {
  rows: string[][];
  separator: Separator;
}

/** Counts each candidate separator in the first line, outside quotes, and takes the most frequent. */
export function guessSeparator(text: string): Separator {
  const counts: Record<Separator, number> = { ',': 0, ';': 0, '\t': 0, '|': 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === '\n' || c === '\r')) break;
    else if (!quoted && c in counts) counts[c as Separator]++;
  }
  return (Object.keys(counts) as Separator[]).reduce((best, s) => (counts[s] > counts[best] ? s : best), ',' as Separator);
}

/** Reads CSV text into rows of cells. Quoted cells may hold separators, line breaks and doubled quotes. */
export function parseCsv(input: string, separator?: Separator): CsvTable {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const sep = separator ?? guessSeparator(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let i = 0;
  let line = 1;
  let touched = false;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
    touched = false;
  };
  while (i < text.length) {
    const c = text[i];
    if (c === '"' && cell === '') {
      // A quoted cell runs to the next quote that is not doubled.
      const startLine = line;
      i++;
      for (;;) {
        if (i >= text.length) throw new ToolError('open-quote', t('A quote opened on line {line} is never closed.', { line: startLine }));
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i += 2;
            continue;
          }
          i++;
          break;
        }
        if (text[i] === '\n') line++;
        cell += text[i++];
      }
      touched = true;
      // Anything between the closing quote and the next separator is kept, as spreadsheets do.
      continue;
    }
    if (c === sep) {
      endCell();
      touched = true;
      i++;
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      i++;
      line++;
      if (touched || cell !== '' || row.length) endRow();
    } else {
      cell += c;
      touched = true;
      i++;
    }
  }
  if (touched || cell !== '' || row.length) endRow();
  return { rows, separator: sep };
}

/** True when the text is a number that JSON would write back exactly as it is written here. */
export function isExactNumber(text: string): boolean {
  if (!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(text)) return false;
  return String(Number(text)) === text;
}

export interface ToJsonOptions {
  /** The first row holds the column names. */
  header: boolean;
  /** Write exact numbers, true, false and empty cells as values and not as text. */
  values: boolean;
  separator?: Separator;
}

export interface ToJsonResult {
  text: string;
  rows: number;
  columns: number;
  separator: Separator;
  /** Cells that look like numbers but were kept as text, because a number would not hold them exactly. */
  keptAsText: number;
  /** Column names that had to be made up or made unique. */
  renamed: string[];
}

export function csvToJson(input: string, options: ToJsonOptions): ToJsonResult {
  const table = parseCsv(input, options.separator);
  if (!table.rows.length) throw new ToolError('empty', t('There is no table here yet.'));
  const width = table.rows.reduce((w, r) => Math.max(w, r.length), 0);
  let keptAsText = 0;
  const value = (cell: string): string => {
    if (options.values) {
      if (cell === 'true' || cell === 'false') return cell;
      if (isExactNumber(cell)) return cell;
      if (/^[-+]?\d[\d.,]*$/.test(cell) || /^-?\d+(\.\d+)?[eE][-+]?\d+$/.test(cell)) keptAsText++;
    }
    return JSON.stringify(cell);
  };
  const renamed: string[] = [];
  const lines: string[] = [];
  if (options.header) {
    const seen = new Map<string, number>();
    const names: string[] = [];
    for (let c = 0; c < width; c++) {
      let name = (table.rows[0][c] ?? '').trim();
      if (!name) {
        name = `column ${c + 1}`;
        renamed.push(name);
      }
      const count = (seen.get(name) ?? 0) + 1;
      seen.set(name, count);
      if (count > 1) {
        name = `${name} (${count})`;
        renamed.push(name);
      }
      names.push(name);
    }
    for (const row of table.rows.slice(1)) {
      const parts = names.map((name, c) => `    ${JSON.stringify(name)}: ${value(row[c] ?? '')}`);
      lines.push(`  {\n${parts.join(',\n')}\n  }`);
    }
  } else {
    for (const row of table.rows) lines.push(`  [${Array.from({ length: width }, (_, c) => value(row[c] ?? '')).join(', ')}]`);
  }
  return { text: lines.length ? `[\n${lines.join(',\n')}\n]` : '[]', rows: options.header ? table.rows.length - 1 : table.rows.length, columns: width, separator: table.separator, keptAsText, renamed };
}

// ---------- JSON to CSV ----------

type Node = { kind: 'object'; entries: [string, Node][]; raw: string } | { kind: 'array'; items: Node[]; raw: string } | { kind: 'string'; value: string } | { kind: 'other'; raw: string };

/** Reads JSON without turning its numbers into JavaScript numbers. */
function readJson(src: string): Node {
  let i = 0;
  const fail = (what: string): never => {
    const before = src.slice(0, i);
    const line = before.split('\n').length;
    throw new ToolError('bad-json', t('This is not valid JSON: {what} on line {line}.', { what: t(what), line }));
  };
  const space = () => {
    while (i < src.length && (src[i] === ' ' || src[i] === '\n' || src[i] === '\r' || src[i] === '\t')) i++;
  };
  const string = (): string => {
    const start = i;
    i++;
    while (i < src.length && src[i] !== '"') i += src[i] === '\\' ? 2 : 1;
    if (i >= src.length) fail(msg('a text is never closed'));
    i++;
    try {
      return JSON.parse(src.slice(start, i)) as string;
    } catch {
      return fail(msg('a text holds a character that is not allowed'));
    }
  };
  const value = (depth: number): Node => {
    if (depth > 200) fail(msg('it is nested too deeply'));
    space();
    const start = i;
    const c = src[i];
    if (c === '{') {
      i++;
      const entries: [string, Node][] = [];
      space();
      if (src[i] === '}') i++;
      else {
        for (;;) {
          space();
          if (src[i] !== '"') fail(msg('a name in quotes was expected'));
          const key = string();
          space();
          if (src[i] !== ':') fail(msg('a colon was expected'));
          i++;
          entries.push([key, value(depth + 1)]);
          space();
          if (src[i] === ',') i++;
          else if (src[i] === '}') {
            i++;
            break;
          } else fail(msg('a comma or a closing } was expected'));
        }
      }
      return { kind: 'object', entries, raw: src.slice(start, i) };
    }
    if (c === '[') {
      i++;
      const items: Node[] = [];
      space();
      if (src[i] === ']') i++;
      else {
        for (;;) {
          items.push(value(depth + 1));
          space();
          if (src[i] === ',') i++;
          else if (src[i] === ']') {
            i++;
            break;
          } else fail(msg('a comma or a closing ] was expected'));
        }
      }
      return { kind: 'array', items, raw: src.slice(start, i) };
    }
    if (c === '"') return { kind: 'string', value: string() };
    const m = /^(true|false|null|-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?)/.exec(src.slice(i, i + 400));
    if (!m) return fail(i >= src.length ? msg('it ends too soon') : t('"{text}" is not a value', { text: src.slice(i, i + 10) }));
    i += m[0].length;
    return { kind: 'other', raw: m[0] };
  };
  const top = value(0);
  space();
  if (i < src.length) fail(msg('there is something after the end'));
  return top;
}

/** What a JSON value becomes in one cell. A list or an object inside a cell is kept as its JSON text. */
const cellOf = (node: Node | undefined): string => (!node ? '' : node.kind === 'string' ? node.value : node.kind === 'other' ? (node.raw === 'null' ? '' : node.raw) : node.raw);

function csvCell(text: string, separator: Separator): string {
  return text.includes('"') || text.includes(separator) || text.includes('\n') || text.includes('\r') || /^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export interface ToCsvResult {
  text: string;
  rows: number;
  columns: number;
  /** Cells that hold a list or an object, written as JSON text because a table cell cannot hold them. */
  nested: number;
}

export function jsonToCsv(input: string, separator: Separator = ','): ToCsvResult {
  if (input.trim() === '') throw new ToolError('empty', t('There is no JSON here yet.'));
  const top = readJson(input);
  const list = top.kind === 'array' ? top.items : top.kind === 'object' ? [top] : null;
  if (!list) throw new ToolError('not-a-table', t('This JSON is a single value. A table needs a list of records, such as [{"name": "Asha"}, {"name": "Ben"}].'));
  let nested = 0;
  const write = (cells: (Node | undefined)[]) =>
    cells
      .map((node) => {
        if (node && (node.kind === 'array' || node.kind === 'object')) nested++;
        return csvCell(cellOf(node), separator);
      })
      .join(separator);
  const lines: string[] = [];
  let columns = 0;
  if (list.every((item) => item.kind === 'object')) {
    const names: string[] = [];
    const seen = new Set<string>();
    for (const item of list) if (item.kind === 'object') for (const [key] of item.entries) if (!seen.has(key)) (seen.add(key), names.push(key));
    columns = names.length;
    lines.push(names.map((n) => csvCell(n, separator)).join(separator));
    for (const item of list) {
      if (item.kind !== 'object') continue;
      const byName = new Map(item.entries);
      lines.push(write(names.map((n) => byName.get(n))));
    }
    return { text: lines.join('\r\n') + '\r\n', rows: list.length, columns, nested };
  }
  if (list.every((item) => item.kind === 'array')) {
    for (const item of list) {
      if (item.kind !== 'array') continue;
      columns = Math.max(columns, item.items.length);
      lines.push(write(item.items));
    }
    return { text: lines.join('\r\n') + '\r\n', rows: list.length, columns, nested };
  }
  // A plain list of values becomes one column.
  if (list.every((item) => item.kind === 'string' || item.kind === 'other')) {
    for (const item of list) lines.push(write([item]));
    return { text: lines.join('\r\n') + '\r\n', rows: list.length, columns: 1, nested };
  }
  throw new ToolError('mixed', t('This list mixes records with other things, so it does not make a table. Every entry should be a record like {"name": "Asha"}.'));
}

export const api = {
  toJson: (args: { text: string; header: boolean; values: boolean }) => csvToJson(args.text, { header: args.header, values: args.values }),
  toCsv: (args: { text: string }) => jsonToCsv(args.text),
};
