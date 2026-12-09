// SPDX-License-Identifier: AGPL-3.0-or-later
// The words of the site's own pages in each language (docs/ARCHITECTURE.md#languages). Each language has one file,
// apps/web/src/i18n/<code>.json, keyed by the English text. What has no translation is shown in English.
import { makeTranslator, type Dictionary, type Translator } from '@usethiskit/tool-sdk/i18n-core';
import { DEFAULT_LANGUAGE, languageOf, localPath, type Language } from '../languages';

const files = import.meta.glob<Dictionary>('./*.json', { eager: true, import: 'default' });
const dictionaryOf = (code: string): Dictionary => files[`./${code}.json`] ?? {};

const cache = new Map<string, Translator>();

export interface PageWords extends Translator {
  language: Language;
  /** The address of a site page in this language. `path` is the English address. */
  href(path: string): string;
}

/** Everything a page needs to speak one language. */
export function useLang(code: string = DEFAULT_LANGUAGE): PageWords {
  let translator = cache.get(code);
  if (!translator) {
    translator = makeTranslator(code, code === DEFAULT_LANGUAGE ? {} : dictionaryOf(code));
    cache.set(code, translator);
  }
  const language = languageOf(code);
  if (!language) throw new Error(`Unknown language "${code}"`);
  return { ...translator, language, href: (path: string) => localPath(code, path) };
}
