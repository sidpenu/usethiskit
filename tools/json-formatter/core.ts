// SPDX-License-Identifier: AGPL-3.0-or-later
// A JSON formatter that never changes the data (docs/ARCHITECTURE.md#data-tools).
// It walks the text token by token and copies every string and number exactly
// as written. Only the white space between tokens changes. It never calls
// JSON.parse on the document, so a 20-digit number stays a 20-digit number.

import { msg, t } from '@usethiskit/tool-sdk/i18n';

export interface FormatOptions {
  mode: 'format' | 'minify';
  indent: 2 | 4 | 'tab';
}

export interface JsonProblem {
  message: string;
  /** 1-based. */
  line: number;
  /** 1-based. */
  column: number;
  /** 0-based position in the text. */
  offset: number;
}

export interface JsonStats {
  objects: number;
  arrays: number;
  keys: number;
  strings: number;
  numbers: number;
  depth: number;
  /** Numbers that would change if they were read as ordinary JavaScript numbers. */
  exactNumbers: number;
  /** Keys that appear more than once in the same object. The first few names. */
  duplicateKeys: string[];
}

export type FormatOutcome = { ok: true; text: string; stats: JsonStats } | { ok: false; problem: JsonProblem };

const MAX_DEPTH = 5000;

class Stop extends Error {
  offset: number;
  constructor(message: string, offset: number) {
    super(message);
    this.offset = offset;
  }
}

function position(src: string, offset: number): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < src.length; i++) {
    if (src.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  return { line, column: offset - lineStart + 1 };
}

const isWs = (c: number) => c === 32 || c === 10 || c === 13 || c === 9;
const isDigit = (c: number) => c >= 48 && c <= 57;
const isHex = (c: number) => isDigit(c) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);

/** Reads a string token that starts at `i` (on the opening quote). Returns the index after the closing quote. */
function readString(src: string, i: number): number {
  const start = i;
  i++;
  for (;;) {
    if (i >= src.length) throw new Stop(t('A piece of text is missing its closing double quote.'), start);
    const c = src.charCodeAt(i);
    if (c === 34) return i + 1;
    if (c === 92) {
      const e = src.charCodeAt(i + 1);
      if (e === 117) {
        for (let k = 2; k < 6; k++) {
          if (!isHex(src.charCodeAt(i + k))) throw new Stop(t('\\u must be followed by four characters from 0-9 and a-f.'), i);
        }
        i += 6;
      } else if (e === 34 || e === 92 || e === 47 || e === 98 || e === 102 || e === 110 || e === 114 || e === 116) {
        i += 2;
      } else {
        throw new Stop(t('A backslash here must be followed by one of " \\ / b f n r t or u.'), i);
      }
    } else if (c < 32) {
      throw new Stop(c === 10 || c === 13 ? t('A piece of text runs over a line break. Close the quote, or write the break as \\n.') : t('A piece of text contains a hidden control character. Write a tab as \\t.'), i);
    } else {
      i++;
    }
  }
}

/** Reads a number token that starts at `i`. Returns the index after it. */
function readNumber(src: string, i: number): number {
  const start = i;
  if (src.charCodeAt(i) === 45) i++;
  const first = src.charCodeAt(i);
  if (first === 48) {
    i++;
    if (isDigit(src.charCodeAt(i))) throw new Stop(t('A number cannot start with 0 unless it is 0 itself or 0.something.'), start);
  } else if (first >= 49 && first <= 57) {
    while (isDigit(src.charCodeAt(i))) i++;
  } else {
    throw new Stop(t('A minus sign must be followed by a digit.'), start);
  }
  if (src.charCodeAt(i) === 46) {
    i++;
    if (!isDigit(src.charCodeAt(i))) throw new Stop(t('A decimal point must be followed by a digit.'), i - 1);
    while (isDigit(src.charCodeAt(i))) i++;
  }
  const e = src.charCodeAt(i);
  if (e === 101 || e === 69) {
    i++;
    const sign = src.charCodeAt(i);
    if (sign === 43 || sign === 45) i++;
    if (!isDigit(src.charCodeAt(i))) throw new Stop(t('The exponent of a number is missing its digits.'), i - 1);
    while (isDigit(src.charCodeAt(i))) i++;
  }
  return i;
}

/** True when reading this number as a JavaScript number would lose digits. */
function needsExactness(raw: string): boolean {
  if (/[.eE]/.test(raw)) {
    const digits = raw.replace(/^-/, '').replace(/[eE].*$/, '').replace('.', '').replace(/^0+/, '');
    return digits.length > 17;
  }
  return raw.replace(/^-/, '').length > 15 && !Number.isSafeInteger(Number(raw));
}

function describe(src: string, i: number, expecting: string): Stop {
  if (i >= src.length) return new Stop(t('The JSON ends too early. {what} is missing at the end.', { what: t(expecting) }), Math.max(0, src.length - 1));
  const c = src[i];
  if (c === "'") return new Stop(t('JSON needs double quotes ("). Single quotes are not allowed.'), i);
  if (c === '/' && (src[i + 1] === '/' || src[i + 1] === '*')) return new Stop(t('JSON does not allow comments.'), i);
  if (/[A-Za-z_$]/.test(c)) {
    const word = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 40))![0];
    if (/^(true|false|null)$/i.test(word)) return new Stop(t('Write {word} in lower case.', { word: word.toLowerCase() }), i);
    if (word === 'None' || word === 'undefined' || word === 'NaN' || word === 'Infinity') return new Stop(t('{word} is not a JSON value. Use null, or a number.', { word }), i);
    return new Stop(t('"{word}" needs double quotes around it.', { word: word.slice(0, 24) }), i);
  }
  if (c === '+' || c === '.') return new Stop(t('A number cannot start with + or with a decimal point.'), i);
  return new Stop(c === '\n' ? t('{what} was expected here, but found a line break.', { what: t(expecting) }) : t('{what} was expected here, but found "{found}".', { what: t(expecting), found: c }), i);
}

// What may come next.
const VALUE = 0;
const VALUE_OR_CLOSE = 1;
const KEY_OR_CLOSE = 2;
const KEY = 3;
const COLON = 4;
const COMMA_OR_CLOSE = 5;
const END = 6;

interface Frame {
  object: boolean;
  count: number;
  keys: Set<string> | null;
}

export function formatJson(src: string, options: FormatOptions): FormatOutcome {
  const pretty = options.mode === 'format';
  const unit = options.indent === 'tab' ? '\t' : ' '.repeat(options.indent);
  const indents: string[] = ['\n'];
  const lineBreak = (depth: number) => {
    while (indents.length <= depth) indents.push(indents[indents.length - 1] + unit);
    return indents[depth];
  };

  const out: string[] = [];
  const stack: Frame[] = [];
  const stats: JsonStats = { objects: 0, arrays: 0, keys: 0, strings: 0, numbers: 0, depth: 0, exactNumbers: 0, duplicateKeys: [] };
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
  let expect = VALUE;

  try {
    const afterValue = () => {
      if (stack.length === 0) expect = END;
      else {
        stack[stack.length - 1].count++;
        expect = COMMA_OR_CLOSE;
      }
    };
    const close = (bracket: string) => {
      const frame = stack.pop()!;
      if (pretty && frame.count > 0) out.push(lineBreak(stack.length));
      out.push(bracket);
      afterValue();
    };
    const open = (object: boolean, at: number) => {
      if (stack.length >= MAX_DEPTH) throw new Stop(t('This JSON is nested more than {n} levels deep, which is more than UseThisKit handles.', { n: MAX_DEPTH.toLocaleString('en') }), at);
      stack.push({ object, count: 0, keys: object ? new Set() : null });
      if (stack.length > stats.depth) stats.depth = stack.length;
      if (object) stats.objects++;
      else stats.arrays++;
      out.push(object ? '{' : '[');
      expect = object ? KEY_OR_CLOSE : VALUE_OR_CLOSE;
    };
    const literal = (word: string) => {
      if (src.startsWith(word, i)) {
        const after = src.charCodeAt(i + word.length);
        if (!(after >= 48 && after <= 57) && !(after >= 65 && after <= 90) && !(after >= 97 && after <= 122) && after !== 95) {
          out.push(word);
          i += word.length;
          return;
        }
      }
      throw describe(src, i, msg('A value'));
    };

    for (;;) {
      while (i < src.length && isWs(src.charCodeAt(i))) i++;
      if (i >= src.length) {
        if (expect === END) break;
        if (stack.length === 0) throw new Stop(src.trim() === '' || src === '﻿' ? t('There is nothing here yet. Paste or open some JSON.') : t('The JSON ends too early. A value is missing.'), Math.max(0, src.length - 1));
        throw new Stop(t('The JSON ends too early. A closing {bracket} is missing.', { bracket: stack[stack.length - 1].object ? '}' : ']' }), Math.max(0, src.length - 1));
      }
      const c = src.charCodeAt(i);

      if (expect === END) throw new Stop(t('The JSON value is complete, but more text follows it. Remove the extra text, or wrap the values in [ ].'), i);

      if (expect === COMMA_OR_CLOSE) {
        const frame = stack[stack.length - 1];
        if (c === 44) {
          out.push(',');
          i++;
          expect = frame.object ? KEY : VALUE;
        } else if (c === 93 && !frame.object) {
          i++;
          close(']');
        } else if (c === 125 && frame.object) {
          i++;
          close('}');
        } else if (c === 93 || c === 125) {
          throw new Stop(frame.object ? t('This object was opened with \u007b and must close with \u007d.') : t('This list was opened with [ and must close with ].'), i);
        } else {
          throw new Stop(frame.object ? t('A comma is missing between two entries.') : t('A comma is missing between two values.'), i);
        }
        continue;
      }

      if (expect === COLON) {
        if (c !== 58) throw describe(src, i, msg('A colon (:) after the key'));
        out.push(pretty ? ': ' : ':');
        i++;
        expect = VALUE;
        continue;
      }

      if (expect === KEY_OR_CLOSE || expect === KEY) {
        if (c === 125) {
          if (expect === KEY) throw new Stop(t('There is a comma before this closing }. JSON does not allow a comma after the last entry.'), i);
          i++;
          close('}');
          continue;
        }
        if (c !== 34) throw describe(src, i, msg('A key in double quotes'));
        const end = readString(src, i);
        const raw = src.slice(i, end);
        const frame = stack[stack.length - 1];
        if (frame.keys) {
          if (frame.keys.has(raw)) {
            if (stats.duplicateKeys.length < 5) stats.duplicateKeys.push(raw.slice(1, -1));
          } else if (frame.keys.size < 20000) frame.keys.add(raw);
        }
        if (pretty) out.push(lineBreak(stack.length));
        out.push(raw);
        stats.keys++;
        i = end;
        expect = COLON;
        continue;
      }

      // A value is expected.
      const inArray = stack.length > 0 && !stack[stack.length - 1].object;
      if (c === 93 && inArray) {
        if (expect === VALUE) throw new Stop(t('There is a comma before this closing ]. JSON does not allow a comma after the last value.'), i);
        i++;
        close(']');
        continue;
      }
      if (pretty && inArray) out.push(lineBreak(stack.length));
      if (c === 123) {
        open(true, i);
        i++;
      } else if (c === 91) {
        open(false, i);
        i++;
      } else if (c === 34) {
        const end = readString(src, i);
        out.push(src.slice(i, end));
        stats.strings++;
        i = end;
        afterValue();
      } else if (c === 45 || isDigit(c)) {
        const end = readNumber(src, i);
        const raw = src.slice(i, end);
        out.push(raw);
        stats.numbers++;
        if (raw.length > 15 && needsExactness(raw)) stats.exactNumbers++;
        i = end;
        afterValue();
      } else if (c === 116) {
        literal('true');
        afterValue();
      } else if (c === 102) {
        literal('false');
        afterValue();
      } else if (c === 110) {
        literal('null');
        afterValue();
      } else {
        throw describe(src, i, msg('A value'));
      }
    }
  } catch (error) {
    if (error instanceof Stop) return { ok: false, problem: { message: error.message, offset: error.offset, ...position(src, error.offset) } };
    throw error;
  }
  return { ok: true, text: out.join(''), stats };
}

export interface RepairOutcome {
  text: string;
  /** What was changed, in plain words. Empty when nothing needed fixing. */
  fixes: string[];
}

/**
 * Fixes the mistakes people most often paste in: comments, single quotes,
 * keys without quotes, a comma after the last entry, Python-style True/False/None,
 * curly "smart" quotes, and missing closing brackets at the end.
 * Everything it does not recognise is passed through untouched, so the strict
 * formatter still reports whatever is left.
 */
export function repairJson(src: string): RepairOutcome {
  const fixes = new Set<string>();
  const out: string[] = [];
  const open: string[] = [];
  let i = src.charCodeAt(0) === 0xfeff ? 1 : 0;
  // Index in `out` of the last comma, while only white space has followed it.
  let pendingComma = -1;
  const push = (text: string) => {
    out.push(text);
    pendingComma = -1;
  };

  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t') {
      out.push(c);
      i++;
    } else if (c === '/' && src[i + 1] === '/') {
      const end = src.indexOf('\n', i);
      i = end === -1 ? src.length : end;
      fixes.add(msg('removed comments'));
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      fixes.add(msg('removed comments'));
    } else if (c === '"' || c === "'" || c === '“' || c === '”' || c === '‘' || c === '’') {
      const closers = c === '"' ? '"' : c === "'" ? "'" : c === '“' || c === '”' ? '“”' : '‘’';
      let j = i + 1;
      let body = '';
      let closed = false;
      while (j < src.length) {
        const d = src[j];
        if (d === '\\') {
          // \' is not a JSON escape. Inside a converted string it is just an apostrophe.
          if (src[j + 1] === "'" && c !== '"') body += "'";
          else body += d + (src[j + 1] ?? '');
          j += 2;
        } else if (closers.includes(d)) {
          closed = true;
          j++;
          break;
        } else if (d === '\n' || d === '\r') {
          break;
        } else {
          body += d === '"' && c !== '"' ? '\\"' : d;
          j++;
        }
      }
      if (!closed) {
        push(src.slice(i));
        i = src.length;
        break;
      }
      if (c !== '"') fixes.add(c === "'" ? msg('changed single quotes to double quotes') : msg('changed curly quotes to straight quotes'));
      push('"' + body + '"');
      i = j;
    } else if (c === ',') {
      pendingComma = out.length;
      out.push(',');
      i++;
    } else if (c === '}' || c === ']') {
      if (pendingComma !== -1) {
        out[pendingComma] = '';
        fixes.add(msg('removed commas after the last entry'));
      }
      if (open[open.length - 1] === c) open.pop();
      push(c);
      i++;
    } else if (c === '{' || c === '[') {
      open.push(c === '{' ? '}' : ']');
      push(c);
      i++;
    } else if (/[A-Za-z_$]/.test(c)) {
      const word = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 200))![0];
      let k = i + word.length;
      while (k < src.length && (src[k] === ' ' || src[k] === '\t')) k++;
      if (src[k] === ':' && open[open.length - 1] === '}') {
        push('"' + word + '"');
        fixes.add(msg('added double quotes around keys'));
      } else if (word === 'True' || word === 'TRUE') {
        push('true');
        fixes.add(msg('changed True/False/None to true/false/null'));
      } else if (word === 'False' || word === 'FALSE') {
        push('false');
        fixes.add(msg('changed True/False/None to true/false/null'));
      } else if (word === 'None' || word === 'NULL' || word === 'Null' || word === 'undefined') {
        push('null');
        fixes.add(msg('changed True/False/None to true/false/null'));
      } else {
        push(word);
      }
      i += word.length;
    } else {
      push(c);
      i++;
    }
  }
  if (open.length && out.join('').trim() !== '') {
    if (pendingComma !== -1) out[pendingComma] = '';
    out.push(open.reverse().join(''));
    fixes.add(msg('added missing closing brackets'));
  }
  return { text: out.join(''), fixes: [...fixes] };
}

export const api = {
  format: (args: { text: string; mode: FormatOptions['mode']; indent: FormatOptions['indent'] }) => formatJson(args.text, { mode: args.mode, indent: args.indent }),
  /** Tries the common fixes. `fixed` is true only when the result is valid JSON. */
  repair: (args: { text: string }) => {
    const repaired = repairJson(args.text);
    const check = formatJson(repaired.text, { mode: 'minify', indent: 2 });
    return { text: repaired.text, fixes: repaired.fixes, fixed: check.ok && repaired.fixes.length > 0 };
  },
};
