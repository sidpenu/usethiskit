// SPDX-License-Identifier: AGPL-3.0-or-later
// The words of a tool's screen and worker, in the one language its frame was
// built for (docs/ARCHITECTURE.md#languages). The build writes the language and the dictionary
// into the frame's script and the worker's script. Nothing is fetched and no
// message asks for it. In Node tests, and in an English frame, it is English.

import { makeTranslator, msg, type Dictionary, type Params } from './i18n-core.ts';

declare const __LANG__: string;
declare const __STRINGS__: Dictionary;

const translator = makeTranslator(typeof __LANG__ === 'string' ? __LANG__ : 'en', typeof __STRINGS__ === 'object' ? __STRINGS__ : {});

/** The language this frame was built for. */
export const LANG = translator.lang;
export const t = (english: string, params?: Params): string => translator.t(english, params);
export const plural = (n: number, one: string, many?: string): string => translator.plural(n, one, many);
export const formatNumber = (n: number, digits?: number): string => translator.number(n, digits);
export const formatSize = (n: number): string => translator.bytes(n);
export { msg };
