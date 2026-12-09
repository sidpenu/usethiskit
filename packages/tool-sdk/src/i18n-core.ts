// SPDX-License-Identifier: AGPL-3.0-or-later
// Words in other languages (docs/ARCHITECTURE.md#languages). Every string is keyed by its English
// text. What has no translation is shown in English.
//
// This file has no imports and touches no browser feature but Intl, so the same
// code runs in the site's build (Astro), in a tool's frame and in its worker.

/** Plural forms, as Intl.PluralRules names them. A language gives only the ones it uses. */
export type PluralForms = Partial<Record<'zero' | 'one' | 'two' | 'few' | 'many' | 'other', string>>;

/** One language's words for one part of the code. */
export interface Dictionary {
  /** English text to translation. */
  strings?: Record<string, string>;
  /** English singular noun to the full phrases, with {n} for the number. */
  plurals?: Record<string, PluralForms>;
}

export type Params = Record<string, string | number>;

/**
 * Puts values into {name} places. A number in a sentence is written as it is (1800, not 1,800), as the
 * English screens always wrote it. A number that needs the language's own way, such as a size, is passed
 * already written, with number() or bytes().
 */
function fill(text: string, params: Params | undefined): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => {
    const value = params[key];
    if (value === undefined) return whole;
    return String(value);
  });
}

export interface Translator {
  lang: string;
  /** The translation of an English string, or the English itself. */
  t(english: string, params?: Params): string;
  /** "3 pages", in the language's own plural form. */
  plural(n: number, one: string, many?: string): string;
  /** A number written the language's way. */
  number(n: number, digits?: number): string;
  /** A file size, such as "1.4 MB" or "1,4 Mo". */
  bytes(n: number): string;
}

/** Joins dictionaries. A later one wins where both translate the same string. */
export function mergeDictionaries(...parts: (Dictionary | undefined)[]): Dictionary {
  const out: Required<Dictionary> = { strings: {}, plurals: {} };
  for (const part of parts) {
    if (!part) continue;
    Object.assign(out.strings, part.strings ?? {});
    Object.assign(out.plurals, part.plurals ?? {});
  }
  return out;
}

export function makeTranslator(lang: string, dictionary: Dictionary = {}): Translator {
  const strings = dictionary.strings ?? {};
  const plurals = dictionary.plurals ?? {};
  let rules: Intl.PluralRules | null = null;
  const formats = new Map<number, Intl.NumberFormat>();
  const number = (n: number, digits = 0): string => {
    let format = formats.get(digits);
    if (!format) {
      format = new Intl.NumberFormat(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
      formats.set(digits, format);
    }
    return format.format(n);
  };
  const t = (english: string, params?: Params): string => {
    const own = strings[english];
    return fill(typeof own === 'string' && own ? own : english, params);
  };
  const plural = (n: number, one: string, many = one + 's'): string => {
    const forms = plurals[one];
    if (forms) {
      rules ??= new Intl.PluralRules(lang);
      const form = forms[rules.select(n)] ?? forms.other;
      if (form) return fill(form, { n: number(n) });
    }
    return `${number(n)} ${n === 1 ? one : many}`;
  };
  const bytes = (n: number): string => {
    if (n < 1024) return `${number(n)} ${t('B')}`;
    if (n < 1024 * 1024) return `${number(Math.max(1, Math.round(n / 1024)))} ${t('KB')}`;
    if (n < 1024 * 1024 * 1024) return `${number(n / 1048576, n < 10 * 1048576 ? 1 : 0)} ${t('MB')}`;
    return `${number(n / 1073741824, 1)} ${t('GB')}`;
  };
  return { lang, t, plural, number, bytes };
}

/** Marks words kept in a data list as needing translation. Returns them unchanged. */
export const msg = (english: string): string => english;
