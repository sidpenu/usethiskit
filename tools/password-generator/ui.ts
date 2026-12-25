// SPDX-License-Identifier: AGPL-3.0-or-later
// The Password Generator's screen: make a password or a passphrase, and check a password of your own.
//
// What is typed into the checker goes to this tool's own worker and nowhere else. It is never put into a
// message to the page around the frame, never written to storage (a sealed frame has none), and the box is
// marked so that browsers neither offer to save it nor check its spelling. A password made here leaves the
// frame only when its Copy button is pressed, through the page's "copy" door (docs/SECURITY-MODEL.md#the-doors).

import type { FrameContext } from '@usethiskit/tool-sdk/frame';
import { button, h, icon, messageOf } from '@usethiskit/tool-sdk/ui';
import { msg, t } from '@usethiskit/tool-sdk/i18n';
import type { MadeResult } from './core.ts';
import { MAX_LENGTH, MAX_WORDS, MIN_LENGTH, MIN_WORDS } from './generate.ts';
import type { GuessTime, Level, Reason, Verdict } from './strength.ts';

const LEVELS: Record<Level, string> = { 0: msg('Very weak'), 1: msg('Weak'), 2: msg('Fair'), 3: msg('Strong'), 4: msg('Very strong') };
const TIMES: Record<GuessTime, string> = {
  instant: msg('At ten billion guesses a second, it would be found in under a second.'),
  seconds: msg('At ten billion guesses a second, it would be found within seconds.'),
  minutes: msg('At ten billion guesses a second, it would be found within minutes.'),
  hours: msg('At ten billion guesses a second, it would be found within hours.'),
  days: msg('At ten billion guesses a second, it would be found within days.'),
  months: msg('At ten billion guesses a second, it would be found within months.'),
  years: msg('At ten billion guesses a second, finding it would take years.'),
  centuries: msg('At ten billion guesses a second, finding it would take centuries.'),
  thousands: msg('At ten billion guesses a second, finding it would take thousands of years.'),
  millions: msg('At ten billion guesses a second, finding it would take millions of years or more.'),
};
const REASONS: Record<Reason, string> = {
  common: msg('It is one of the passwords attackers try first.'),
  'common-base': msg('It is built on a password attackers try first. Adding a capital, a number or a sign to it is tried too.'),
  word: msg('Most of it is one everyday word.'),
  words: msg('It is made of a few everyday words.'),
  keyboard: msg('It follows the keys of the keyboard, like "qwerty".'),
  run: msg('It holds a run such as "abc" or "123".'),
  date: msg('It holds a date or a year.'),
  repeat: msg('It repeats the same characters.'),
  'one-kind': msg('It uses only one kind of character.'),
  short: msg('It is short. Length adds the most strength.'),
};
const ADVICE: Record<Level, string> = {
  0: msg('Do not use this password. Use one made by this tool, or five random words.'),
  1: msg('Do not use this password. Use one made by this tool, or five random words.'),
  2: msg('To make it stronger, make it longer and leave out words, dates and runs. Sixteen random characters or five random words are strong.'),
  3: msg('A good password. Use it for one account only.'),
  4: msg('An excellent password. Use it for one account only.'),
};
const SEPARATOR_NAMES: [string, string][] = [['-', msg('Hyphen')], [' ', msg('Space')], ['.', msg('Dot')], ['_', msg('Underscore')]];

/** The five steps, the word and the sentence that say how strong a password is. */
function meter(): { element: HTMLElement; show(level: Level, time: GuessTime): void; hide(): void } {
  const word = h('strong', { class: 'pwmeter__word' });
  const time = h('span', { class: 'pwmeter__time' });
  const element = h('div', { class: 'pwmeter', hidden: true }, h('div', { class: 'pwmeter__bar', 'aria-hidden': 'true' }, ...[0, 1, 2, 3, 4].map(() => h('span', { class: 'pwmeter__step' }))), h('p', { class: 'pwmeter__line' }, word, time));
  return {
    element,
    show(level, guess) {
      element.hidden = false;
      element.dataset.level = String(level);
      word.textContent = t(LEVELS[level]);
      time.textContent = t(TIMES[guess]);
    },
    hide() {
      element.hidden = true;
    },
  };
}

export function mount({ root, host, engine }: FrameContext): void {
  // ---------- make ----------
  let style: 'password' | 'passphrase' = 'password';
  let length = 20;
  let words = 5;
  let separator = '-';
  let current = '';
  let run = 0;
  let wordsReady: Promise<unknown> | null = null;

  const out = h('textarea', { class: 'pwout', id: 'pw-out', readOnly: true, rows: '2', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', 'aria-label': t('Your new password') });
  out.setAttribute('autocorrect', 'off');
  const madeMeter = meter();
  const problem = h('p', { class: 'pwproblem', role: 'alert' });
  const copyButton = button(t('Copy'), { kind: 'primary', size: 'lg', icon: 'copy', onClick: copy });
  const againButton = button(t('Make another'), { kind: 'secondary', size: 'lg', icon: 'rotate-right', onClick: () => void make() });

  const check = (id: string, label: string, checked: boolean) => {
    const input = h('input', { type: 'checkbox', id, checked });
    input.addEventListener('change', () => void make());
    return { input, element: h('label', { class: 'check', for: id }, input, h('span', { text: label })) };
  };
  const upper = check('pw-upper', t('Capital letters (A to Z)'), true);
  const lower = check('pw-lower', t('Small letters (a to z)'), true);
  const digits = check('pw-digits', t('Numbers (0 to 9)'), true);
  const symbols = check('pw-symbols', t('Symbols (such as ! ? # &)'), true);
  const noLookalikes = check('pw-clear', t('Leave out look-alikes (0 and O, 1, l and I)'), false);
  const capitals = check('pw-capitals', t('Start each word with a capital'), false);
  const number = check('pw-number', t('Add a number'), false);

  const lengthLabel = h('label', { class: 'pwsettings__label', for: 'pw-length' });
  const lengthSlider = h('input', { class: 'pwslider', id: 'pw-length', type: 'range', min: String(MIN_LENGTH), max: String(MAX_LENGTH), step: '1', value: String(length) });
  const wordsLabel = h('label', { class: 'pwsettings__label', for: 'pw-words' });
  const wordsSlider = h('input', { class: 'pwslider', id: 'pw-words', type: 'range', min: String(MIN_WORDS), max: String(MAX_WORDS), step: '1', value: String(words) });
  const describe = () => {
    lengthLabel.textContent = t('Length: {n} characters', { n: length });
    wordsLabel.textContent = t('Words: {n}', { n: words });
  };
  lengthSlider.addEventListener('input', () => {
    length = Number(lengthSlider.value);
    describe();
    void make();
  });
  wordsSlider.addEventListener('input', () => {
    words = Number(wordsSlider.value);
    describe();
    void make();
  });
  const separatorButtons = SEPARATOR_NAMES.map(([value, name]) =>
    h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === separator), onclick: () => { separator = value; separatorButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(SEPARATOR_NAMES[i][0] === separator))); void make(); } }, t(name)),
  );

  const passwordPart = h('div', { class: 'pwsettings__part' }, lengthLabel, lengthSlider, h('div', { class: 'pwchecks' }, upper.element, lower.element, digits.element, symbols.element, noLookalikes.element));
  const passphrasePart = h(
    'div',
    { class: 'pwsettings__part', hidden: true },
    wordsLabel,
    wordsSlider,
    h('div', { class: 'pwsettings__row' }, h('span', { class: 'pwsettings__hint', id: 'pw-sep', text: t('Between the words') }), h('div', { class: 'segmented', role: 'group', 'aria-labelledby': 'pw-sep' }, ...separatorButtons)),
    h('div', { class: 'pwchecks' }, capitals.element, number.element),
    h('p', { class: 'pwsettings__hint', text: t('The words are English, drawn from a list of 7,776. Easier to type and to remember than random characters.') }),
  );
  const styleButtons = (['password', 'passphrase'] as const).map((value) =>
    h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === style), onclick: () => { style = value; styleButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((['password', 'passphrase'] as const)[i] === style))); passwordPart.hidden = style !== 'password'; passphrasePart.hidden = style !== 'passphrase'; void make(); } }, value === 'password' ? t('Random characters') : t('Random words')),
  );
  const makePanel = h(
    'div',
    { class: 'pwpanel' },
    out,
    madeMeter.element,
    problem,
    h('div', { class: 'pwactions' }, copyButton, againButton),
    h('div', { class: 'pwsettings' }, h('div', { class: 'pwsettings__row' }, h('div', { class: 'segmented', role: 'group', 'aria-label': t('What the password is made of') }, ...styleButtons)), passwordPart, passphrasePart),
  );

  /** The word list, handed to the worker once. The page fetched it with the tool; the frame fetches nothing. */
  const loadWords = () =>
    (wordsReady ??= host
      .asset('words')
      .then((bytes) => engine.call('words', { bytes }))
      .catch((error) => {
        wordsReady = null;
        throw error;
      }));

  async function make() {
    const mine = ++run;
    try {
      let made: MadeResult;
      if (style === 'password') {
        made = await engine.call<MadeResult>('password', { length, upper: upper.input.checked, lower: lower.input.checked, digits: digits.input.checked, symbols: symbols.input.checked, noLookalikes: noLookalikes.input.checked });
      } else {
        await loadWords();
        made = await engine.call<MadeResult>('passphrase', { words, separator, capitals: capitals.input.checked, number: number.input.checked });
      }
      if (mine !== run) return;
      current = made.text;
      out.value = made.text;
      problem.textContent = '';
      madeMeter.show(made.level, made.time);
      copyButton.disabled = false;
    } catch (error) {
      if (mine !== run) return;
      current = '';
      out.value = '';
      madeMeter.hide();
      problem.textContent = messageOf(error);
      copyButton.disabled = true;
    }
    host.primary({ label: t('Copy'), enabled: !!current, run: copy, element: copyButton });
  }

  async function copy() {
    if (!current) return;
    const ok = await host.copy(current);
    const label = copyButton.querySelector('span')!;
    label.textContent = ok ? t('Copied') : t('Select and copy');
    if (!ok) {
      out.focus();
      out.select();
    }
    setTimeout(() => (label.textContent = t('Copy')), 1600);
  }

  // ---------- check ----------
  let checkRun = 0;
  const field = h('input', { class: 'pwfield__input', id: 'pw-check', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': 'pw-private' });
  // Asked of browsers and password managers in every way they listen to: do not save, fill or correct this box.
  for (const [name, value] of [['autocorrect', 'off'], ['data-lpignore', 'true'], ['data-1p-ignore', 'true'], ['data-bwignore', 'true'], ['data-form-type', 'other']]) field.setAttribute(name, value);
  const showButton = button(t('Show'), { kind: 'secondary', icon: 'eye', onClick: () => reveal(field.type === 'password') });
  showButton.setAttribute('aria-pressed', 'false');
  const checkMeter = meter();
  const reasons = h('ul', { class: 'pwreasons', hidden: true });
  const advice = h('p', { class: 'pwadvice', hidden: true });
  const verdictBox = h('div', { class: 'pwpanel', role: 'status', 'aria-live': 'polite' }, checkMeter.element, reasons, advice);
  const clearButton = button(t('Clear'), { kind: 'quiet', icon: 'clear', onClick: () => { field.value = ''; reveal(false); void judge(); field.focus(); } });
  const checkPanel = h(
    'div',
    { class: 'pwpanel', hidden: true },
    h('label', { class: 'pwlabel', for: 'pw-check', text: t('Password to check') }),
    h('div', { class: 'pwfield' }, field, showButton),
    h('p', { class: 'pwnote', id: 'pw-private', text: t('What you type stays in this box. It is not saved, not sent and not remembered.') }),
    verdictBox,
    h('p', { class: 'pwnote', text: t('This is an estimate. Ten billion guesses a second is what a fast attack on a stolen list of poorly protected passwords can reach.') }),
    h('div', { class: 'toolbar' }, clearButton),
  );

  function reveal(show: boolean) {
    field.type = show ? 'text' : 'password';
    showButton.setAttribute('aria-pressed', String(show));
    showButton.querySelector('span')!.textContent = show ? t('Hide') : t('Show');
  }

  async function judge() {
    const mine = ++checkRun;
    const password = field.value;
    clearButton.hidden = !password;
    if (!password) {
      checkMeter.hide();
      reasons.hidden = advice.hidden = true;
      return;
    }
    try {
      const verdict = await engine.call<Verdict>('check', { password });
      if (mine !== checkRun) return;
      checkMeter.show(verdict.level, verdict.time);
      reasons.replaceChildren(...verdict.reasons.map((reason) => h('li', { text: t(REASONS[reason]) })));
      reasons.hidden = verdict.reasons.length === 0;
      advice.textContent = t(ADVICE[verdict.level]);
      advice.hidden = false;
    } catch {
      if (mine !== checkRun) return;
      checkMeter.hide();
      reasons.hidden = advice.hidden = true;
    }
  }
  field.addEventListener('input', () => void judge());

  // ---------- the two halves ----------
  let half: 'make' | 'check' = 'make';
  const halfButtons = (['make', 'check'] as const).map((value) =>
    h('button', { class: 'segmented__item', type: 'button', 'aria-pressed': String(value === half), onclick: () => choose(value) }, value === 'make' ? t('Make a password') : t('Check a password')),
  );
  function choose(next: 'make' | 'check') {
    half = next;
    halfButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((['make', 'check'] as const)[i] === half)));
    makePanel.hidden = half !== 'make';
    checkPanel.hidden = half !== 'check';
    if (half === 'check') {
      host.primary(null);
      // The words of the passphrase list are also the everyday words the checker knows.
      loadWords().then(() => judge(), () => {});
    } else host.primary({ label: t('Copy'), enabled: !!current, run: copy, element: copyButton });
  }

  const view = h(
    'section',
    { class: 'work pwwork', 'aria-label': t('Password Generator') },
    h('div', { class: 'toolbar' }, h('div', { class: 'segmented', role: 'group', 'aria-label': t('Make a password or check one') }, ...halfButtons)),
    makePanel,
    checkPanel,
    h('p', { class: 'lockline' }, icon('lock', 14), t('Stays on this device. Never uploaded.')),
  );
  root.append(view);
  host.busy(false);
  describe();
  clearButton.hidden = true;
  void make();
  // Fetched with the page, so words are here before "Random words" is pressed, and with the connection off.
  loadWords().catch(() => {});
}
