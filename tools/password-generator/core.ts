// SPDX-License-Identifier: AGPL-3.0-or-later
// The Password Generator's work, in the tool's worker: making passwords and passphrases, and estimating
// how hard a password is to guess. No password is kept: each call works on what it is given and forgets it.
import { ToolError } from '@usethiskit/tool-sdk/protocol';
import type { ToolApi } from '@usethiskit/tool-sdk/worker';
import { t } from '@usethiskit/tool-sdk/i18n';
import { makePassphrase, makePassword, parseWordList, type Made, type PassphraseOptions, type PasswordOptions } from './generate.ts';
import { checkPassword, levelFor, timeFor, type GuessTime, type Level, type Verdict } from './strength.ts';

let list: string[] = [];
let known: Set<string> = new Set();

/**
 * What the screen shows for a password that was just made: the text, and the level and the time to guess that
 * follow from the randomness that went into it, by the same scale as for a typed password.
 */
export interface MadeResult extends Made {
  level: Level;
  time: GuessTime;
}
const withLevel = (made: Made): MadeResult => ({ ...made, level: levelFor(made.bits), time: timeFor(made.bits) });

export const api: ToolApi = {
  /** Takes the word list the page handed over (third-party/eff-wordlist). */
  words({ bytes }: { bytes: ArrayBuffer }) {
    try {
      list = parseWordList(new TextDecoder().decode(bytes));
    } catch {
      throw new ToolError('words-unavailable', t('The word list did not arrive as it was built. Reload the page and try again.'));
    }
    known = new Set(list);
    return { words: list.length };
  },

  password(options: PasswordOptions): MadeResult {
    const made = makePassword(options);
    if (!made) throw new ToolError('no-kind', t('Choose at least one kind of character.'));
    return withLevel(made);
  },

  passphrase(options: PassphraseOptions): MadeResult {
    if (!list.length) throw new ToolError('words-unavailable', t('The word list is still loading. Try again in a moment.'));
    return withLevel(makePassphrase(options, list));
  },

  check({ password }: { password: string }): Verdict {
    return checkPassword(String(password ?? ''), known);
  },
};
