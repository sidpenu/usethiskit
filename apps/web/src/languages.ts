// SPDX-License-Identifier: AGPL-3.0-or-later
// The languages of the site (docs/ARCHITECTURE.md#languages). English is the default and keeps the plain addresses
// (/merge-pdf/). Every other language lives under its own code (/es/merge-pdf/).
//
// Two switches per language:
//   built    its pages and tool frames are made at all.
//   checked  a person who speaks it has read the translations. Only then are its pages
//            indexable, in the sitemap, and named in the hreflang links of other pages.
// Read by the site (Astro) and by the tool build (packages/tool-sdk/src/build.mjs).

export interface Language {
  /** BCP 47 code, used in <html lang>, hreflang and the address. */
  code: string;
  /** The language's name in itself, as shown in the language choice. */
  name: string;
  /** The language's name in English, for documents and the build's report. */
  english: string;
  built: boolean;
  /**
   * Open to search engines. On 10 December 2026 the maintainer opened all five translated languages
   * before a speaker had read them, accepting that machine-made wording may read oddly.
   */
  checked: boolean;
  /** A person who speaks the language has read its pages. Until then each page says it was translated by a computer. */
  reviewed: boolean;
}

export const DEFAULT_LANGUAGE = 'en';

export const languages: Language[] = [
  { code: 'en', name: 'English', english: 'English', built: true, checked: true, reviewed: true },
  { code: 'es', name: 'Español', english: 'Spanish', built: true, checked: true, reviewed: false },
  { code: 'fr', name: 'Français', english: 'French', built: true, checked: true, reviewed: false },
  { code: 'hi', name: 'हिन्दी', english: 'Hindi', built: true, checked: true, reviewed: false },
  { code: 'ru', name: 'Русский', english: 'Russian', built: true, checked: true, reviewed: false },
  { code: 'ja', name: '日本語', english: 'Japanese', built: true, checked: true, reviewed: false },
];

/** Languages whose pages are made, English first. */
export const builtLanguages = languages.filter((l) => l.built);
/** Built languages other than English. Each has its own folder of pages. */
export const otherLanguages = builtLanguages.filter((l) => l.code !== DEFAULT_LANGUAGE);
export const languageOf = (code: string): Language | undefined => languages.find((l) => l.code === code);

/** The address of a page in a language. `path` is the English address, starting and ending with a slash. */
export const localPath = (code: string, path: string): string => (code === DEFAULT_LANGUAGE ? path : `/${code}${path}`);
