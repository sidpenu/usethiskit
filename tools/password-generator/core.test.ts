// SPDX-License-Identifier: AGPL-3.0-or-later
// The Password Generator's promises, checked in Node: fair random choices, what a made password always
// holds, and what the strength estimate says about passwords people really use.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ToolError } from '@usethiskit/tool-sdk/protocol';
import { api } from './core.ts';
import { COMMON_PASSWORDS } from './common.ts';
import { KINDS, KIND_NAMES, LOOKALIKES, MAX_LENGTH, MIN_LENGTH, SEPARATORS, alphabets, makePassphrase, makePassword, parseWordList, type PasswordOptions } from './generate.ts';
import { pick, randomBelow, type Fill } from './random.ts';
import { GUESSES_A_SECOND, checkPassword, levelFor, poolSize, timeFor } from './strength.ts';

const wordFile = readFileSync(new URL('../../third-party/eff-wordlist/eff_large_wordlist.txt', import.meta.url));
const WORDS = parseWordList(wordFile.toString('utf8'));
const KNOWN = new Set(WORDS);
const ALL: PasswordOptions = { length: 20, upper: true, lower: true, digits: true, symbols: true, noLookalikes: false };
/** Hands out the given numbers in order, as the "random" draws. */
const feed = (...values: number[]): Fill & { used: () => number } => {
  let at = 0;
  const fill = ((numbers: Uint32Array<ArrayBuffer>) => {
    if (at >= values.length) throw new Error('more draws were taken than the test expected');
    numbers[0] = values[at++];
  }) as Fill & { used: () => number };
  fill.used = () => at;
  return fill;
};

// ---------- fair choices ----------

test('a draw from the uneven top of the range is thrown away, so no number is favoured', () => {
  // With 3 choices, 4,294,967,295 values divide evenly and one, the last, is left over.
  const top = 0xffff_ffff;
  const fill = feed(top, top, 7);
  assert.equal(randomBelow(3, fill), 7 % 3);
  assert.equal(fill.used(), 3, 'two draws were refused, the third was used');
  // The highest value that is kept maps to the last choice, not back to the first.
  assert.equal(randomBelow(3, feed(top - 1)), 2);
  // With 10 choices, the six values from 4,294,967,290 up are left over.
  assert.equal(randomBelow(10, feed(4_294_967_290, 4_294_967_289)), 9);
});

test('every value that is kept is used as it is: the choices come round evenly', () => {
  for (const n of [2, 3, 7, 10, 26, 71, 7776]) {
    const counts = new Array<number>(n).fill(0);
    for (let value = 0; value < n * 5; value++) counts[randomBelow(n, feed(value))]++;
    assert.ok(counts.every((c) => c === 5), `${n} choices`);
  }
});

test('one choice needs no draw, and nonsense is refused', () => {
  assert.equal(randomBelow(1, feed()), 0);
  for (const bad of [0, -1, 2.5, NaN, 2 ** 32 + 1]) assert.throws(() => randomBelow(bad), RangeError);
  assert.throws(() => pick(''), RangeError);
});

test('with the real source of randomness, a die comes up evenly', () => {
  const counts = new Array<number>(6).fill(0);
  for (let i = 0; i < 60_000; i++) counts[randomBelow(6)]++;
  // 10,000 each on average. A fair die stays within 500 of that all but one time in ten million.
  for (const c of counts) assert.ok(Math.abs(c - 10_000) < 500, counts.join(' '));
});

test('the tool never uses Math.random', () => {
  for (const file of ['random.ts', 'generate.ts', 'strength.ts', 'core.ts', 'ui.ts']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!/Math\s*\.\s*random/.test(source), file);
  }
  const original = Math.random;
  Math.random = () => {
    throw new Error('Math.random was called');
  };
  try {
    makePassword(ALL);
    makePassphrase({ words: 5, separator: '-', capitals: true, number: true }, WORDS);
  } finally {
    Math.random = original;
  }
});

// ---------- passwords ----------

/** Every way of switching the four kinds on, except all off. */
const choices = Array.from({ length: 15 }, (_, i) => ({ upper: !!((i + 1) & 1), lower: !!((i + 1) & 2), digits: !!((i + 1) & 4), symbols: !!((i + 1) & 8) }));

test('a password has exactly the length asked for, at every length', () => {
  for (let length = MIN_LENGTH; length <= MAX_LENGTH; length++) assert.equal(makePassword({ ...ALL, length })!.text.length, length);
  assert.equal(makePassword({ ...ALL, length: 3 })!.text.length, MIN_LENGTH, 'never shorter than the shortest offered');
  assert.equal(makePassword({ ...ALL, length: 900 })!.text.length, MAX_LENGTH, 'never longer than the longest offered');
});

test('every chosen kind of character appears at least once, and no other kind appears at all', () => {
  for (const choice of choices) {
    for (const noLookalikes of [false, true]) {
      for (const length of [MIN_LENGTH, 12, 40]) {
        for (let round = 0; round < 60; round++) {
          const options = { ...choice, noLookalikes, length };
          const { text } = makePassword(options)!;
          for (const kind of KIND_NAMES) {
            const present = [...text].some((c) => KINDS[kind].includes(c));
            assert.equal(present, options[kind], `${JSON.stringify(options)} gave ${text}`);
          }
          if (noLookalikes) for (const c of text) assert.ok(!LOOKALIKES.includes(c), `${text} holds the look-alike ${c}`);
        }
      }
    }
  }
});

test('look-alike characters are left out of every kind, and only they', () => {
  const sets = alphabets({ ...ALL, noLookalikes: true }).join('');
  for (const c of '0Oo1lI') assert.ok(!sets.includes(c), c);
  assert.equal(sets.length, [...Object.values(KINDS).join('')].filter((c) => !LOOKALIKES.includes(c)).length);
  assert.equal(alphabets(ALL).join(''), Object.values(KINDS).join(''));
});

test('with no kind chosen there is no password, and the tool says so in plain words', () => {
  assert.equal(makePassword({ ...ALL, upper: false, lower: false, digits: false, symbols: false }), null);
  assert.throws(() => api.password({ ...ALL, upper: false, lower: false, digits: false, symbols: false }, { progress() {} }), (error) => error instanceof ToolError && /at least one kind/.test(error.message));
});

test('every character of the chosen kinds can come up, about equally often', () => {
  const counts = new Map<string, number>();
  for (let i = 0; i < 4000; i++) for (const c of makePassword({ ...ALL, length: 40 })!.text) counts.set(c, (counts.get(c) ?? 0) + 1);
  const all = Object.values(KINDS).join('');
  assert.equal(counts.size, all.length, 'all 75 characters came up');
  const expected = (4000 * 40) / all.length;
  for (const [c, n] of counts) assert.ok(Math.abs(n - expected) < expected * 0.15, `${c} came up ${n} times, about ${Math.round(expected)} expected`);
});

test('two passwords are not the same, and the bits reported are the length times the bits of one character', () => {
  const seen = new Set(Array.from({ length: 500 }, () => makePassword(ALL)!.text));
  assert.equal(seen.size, 500);
  assert.ok(Math.abs(makePassword(ALL)!.bits - 20 * Math.log2(75)) < 1e-9);
  assert.ok(Math.abs(makePassword({ ...ALL, symbols: false, upper: false, length: 10 })!.bits - 10 * Math.log2(36)) < 1e-9);
});

// ---------- passphrases ----------

test('the word list is the 7,776 words it should be, and a wrong list is refused', () => {
  assert.equal(WORDS.length, 7776);
  assert.equal(WORDS[0], 'abacus');
  assert.equal(WORDS[7775], 'zoom');
  assert.throws(() => parseWordList('11111\tabacus\n11112\tabdomen\n'), RangeError);
  assert.throws(() => parseWordList(wordFile.toString('utf8').replace('abacus', 'abdomen')), RangeError, 'a doubled word');
});

test('a passphrase has the number of words asked for, all from the list, joined as asked', () => {
  for (const separator of SEPARATORS) {
    for (let words = 3; words <= 10; words++) {
      const { text, bits } = makePassphrase({ words, separator, capitals: false, number: false }, WORDS);
      // Four words of the list hold a hyphen themselves, so the words are found from the left rather than split.
      let rest = text;
      let found = 0;
      while (rest) {
        const word = WORDS.filter((w) => rest === w || rest.startsWith(w + separator)).sort((a, b) => b.length - a.length)[0];
        assert.ok(word, `"${rest}" does not start with a word of the list`);
        rest = rest.slice(word.length + separator.length);
        found++;
      }
      assert.equal(found, words, text);
      assert.ok(Math.abs(bits - words * Math.log2(7776)) < 1e-9);
    }
  }
});

test('capitals start each word, and the number is one digit after one word', () => {
  for (let round = 0; round < 50; round++) {
    const { text, bits } = makePassphrase({ words: 4, separator: ' ', capitals: true, number: true }, WORDS);
    const parts = text.split(' ');
    assert.equal(parts.length, 4);
    for (const part of parts) assert.match(part, /^[A-Z][a-z-]+\d?$/);
    assert.equal(text.replace(/\D/g, '').length, 1, text);
    assert.ok(Math.abs(bits - (4 * Math.log2(7776) + Math.log2(40))) < 1e-9);
  }
});

test('each word is drawn by itself from the whole list', () => {
  // The draws 0, 1 and 7775 give the first, the second and the last word.
  assert.equal(makePassphrase({ words: 3, separator: '-', capitals: false, number: false }, WORDS, feed(0, 1, 7775)).text, 'abacus-abdomen-zoom');
  assert.equal(makePassphrase({ words: 3, separator: '-', capitals: false, number: false }, WORDS, feed(5, 5, 5)).text.split('-').length, 3, 'a word may come up twice');
});

test('before the word list has arrived, a passphrase is refused in plain words; afterwards it is made', () => {
  const ctx = { progress() {} };
  assert.throws(() => api.passphrase({ words: 5, separator: '-', capitals: false, number: false }, ctx), (error) => error instanceof ToolError && error.code === 'words-unavailable');
  assert.throws(() => api.words({ bytes: new TextEncoder().encode('not the list').buffer }, ctx), ToolError);
  assert.deepEqual(api.words({ bytes: wordFile.buffer.slice(wordFile.byteOffset, wordFile.byteOffset + wordFile.byteLength) }, ctx), { words: 7776 });
  const made = api.passphrase({ words: 5, separator: '-', capitals: false, number: false }, ctx) as { text: string; level: number };
  assert.equal(made.level, 3, 'five random words are strong');
});

// ---------- the strength estimate ----------

const check = (password: string) => checkPassword(password, KNOWN);

test('the passwords people use most are very weak, with the reason', () => {
  for (const password of ['123456', 'password', 'qwerty', 'iloveyou', 'letmein', 'dragon', 'abc123', '111111']) {
    const verdict = check(password);
    assert.equal(verdict.level, 0, password);
    assert.ok(verdict.reasons.includes('common'), `${password}: ${verdict.reasons}`);
    assert.equal(verdict.time, 'instant', password);
  }
  for (const password of COMMON_PASSWORDS) assert.equal(check(password).level, 0, password);
});

test('a common password in disguise is still very weak: a capital, look-alike numbers, something on the end', () => {
  for (const password of ['Password', 'PASSWORD', 'P@ssw0rd', 'passw0rd!', 'Password1', 'Password123', 'password2024', 'Qwerty123!', 'iloveyou2', 'Dragon99', 'L3tm31n']) {
    const verdict = check(password);
    assert.equal(verdict.level, 0, `${password} got ${verdict.bits.toFixed(1)} bits`);
    assert.ok(verdict.reasons.includes('common') || verdict.reasons.includes('common-base'), `${password}: ${verdict.reasons}`);
  }
});

test('each weakness is named: a keyboard run, a run, a date, a repeat, a word, one kind, short', () => {
  const reasons = (password: string) => check(password).reasons;
  assert.ok(reasons('zxcvbnm,./').includes('common-base') || reasons('zxcvbnm,./').includes('keyboard'));
  assert.ok(reasons('poiuytre').includes('keyboard'));
  assert.ok(reasons('4rfvgy7').includes('keyboard'), 'down a column of keys');
  assert.ok(reasons('hgfedcba').includes('run'));
  assert.ok(reasons('x56789y').includes('run'));
  assert.ok(reasons('14/02/1987').includes('date'));
  assert.ok(reasons('mia14021987').includes('date'));
  assert.ok(reasons('tom1987').includes('date'), 'a year alone');
  assert.ok(reasons('1987-02-14').includes('date'));
  assert.ok(reasons('zzzzzzzz').includes('repeat'));
  assert.ok(reasons('abxabxabx').includes('repeat'));
  assert.ok(reasons('umbrella').includes('word'));
  assert.ok(reasons('umbrella-battery').includes('words'));
  assert.ok(reasons('83610472').includes('one-kind'));
  assert.ok(reasons('kqzvhwpd').includes('one-kind'));
  assert.ok(reasons('g7$Kp2').includes('short'));
  assert.equal(check('umbrella').level, 0);
  assert.equal(check('14/02/1987').level, 0);
  assert.equal(check('zzzzzzzz').level, 0);
});

test('what makes a password strong is length and randomness, and the levels follow', () => {
  assert.equal(check('g7$Kp2').level, 1, 'six random characters of every kind: weak');
  assert.equal(check('g7$Kp2xQ').level, 2, 'eight: fair');
  assert.equal(check('g7$Kp2xQ!mZ4').level, 3, 'twelve: strong');
  assert.equal(check('g7$Kp2xQ!mZ4vB9&').level, 4, 'sixteen: very strong');
  assert.deepEqual(check('g7$Kp2xQ!mZ4vB9&').reasons, []);
  // Longer is never weaker, for the same kind of password.
  let before = 0;
  for (let length = 1; length <= 40; length++) {
    const bits = check('kq7zvh2wpd9x4mrt6byn8csg3jfa5ue1KQZVHWPD'.slice(0, length)).bits;
    assert.ok(bits >= before, `length ${length}`);
    before = bits;
  }
});

test('passwords and passphrases made here get the level their randomness earns', () => {
  // Twelve random characters now and then hold a pattern by chance ("5678", "BB"). The checker sees it and
  // says Fair, which is right for what it was shown. So: never below Fair, and Strong nearly every time.
  let strongTwelves = 0;
  for (let round = 0; round < 200; round++) {
    assert.equal(check(makePassword(ALL)!.text).level, 4, 'twenty characters of every kind');
    const twelve = makePassword({ ...ALL, length: 12 })!;
    assert.ok(check(twelve.text).level >= 2, twelve.text);
    if (check(twelve.text).level >= 3) strongTwelves++;
    assert.ok(check(makePassphrase({ words: 5, separator: '-', capitals: false, number: false }, WORDS).text).level >= 3, 'five words');
    assert.equal(check(makePassphrase({ words: 7, separator: ' ', capitals: true, number: true }, WORDS).text).level, 4, 'seven words');
    assert.ok(check(makePassphrase({ words: 3, separator: '-', capitals: false, number: false }, WORDS).text).level <= 2, 'three words are not yet strong');
  }
  assert.ok(strongTwelves >= 180, `${strongTwelves} of 200 twelve-character passwords were rated strong`);
});

test('a passphrase is counted by its words, not by its length', () => {
  const phrase = 'correct-umbrella-battery-staple';
  const verdict = check(phrase);
  assert.ok(verdict.bits < 4 * Math.log2(7776) + 12, `${verdict.bits}`);
  assert.ok(verdict.bits < (phrase.length * Math.log2(poolSize(phrase))) / 2);
  assert.equal(verdict.pieces.filter((p) => p.kind === 'word').length, 4);
});

test('the estimate never says more than plain random characters would earn', () => {
  for (const password of ['a', 'aB', 'pässwörd-ñ', '日本語のパスワード', '   ', 'Tr0ub4dor&3', 'x'.repeat(300), '🙂🙂🙂🙂']) {
    const verdict = check(password);
    assert.ok(verdict.bits <= password.length * Math.log2(poolSize(password)) + 1e-9, password.slice(0, 20));
    assert.ok(verdict.bits >= 0 && Number.isFinite(verdict.bits));
    assert.equal(verdict.level, levelFor(verdict.bits));
  }
  assert.deepEqual(check(''), { level: 0, bits: 0, length: 0, reasons: [], time: 'instant', pieces: [] });
});

test('the time to guess follows from the bits, at ten billion guesses a second', () => {
  assert.equal(GUESSES_A_SECOND, 1e10);
  const second = Math.log2(GUESSES_A_SECOND) + 1; // the bits that take one second on average
  assert.equal(timeFor(second - 0.01), 'instant');
  assert.equal(timeFor(second + 0.01), 'seconds');
  assert.equal(timeFor(second + Math.log2(60) + 0.01), 'minutes');
  assert.equal(timeFor(second + Math.log2(31_557_600) + 0.01), 'years');
  const times = ['g7', 'g7$Kp2', 'g7$Kp2xQ', 'g7$Kp2xQ!m', 'g7$Kp2xQ!mZ4', 'g7$Kp2xQ!mZ4vB9&'].map((p) => check(p));
  assert.equal(times[0].time, 'instant');
  assert.ok(times[0].bits < second);
  assert.equal(times[5].time, 'millions');
  const order = ['instant', 'seconds', 'minutes', 'hours', 'days', 'months', 'years', 'centuries', 'thousands', 'millions'];
  for (let i = 1; i < times.length; i++) assert.ok(order.indexOf(times[i].time) >= order.indexOf(times[i - 1].time));
});

test('a very long password is answered at once', () => {
  const started = performance.now();
  check('correct horse battery staple '.repeat(40));
  check('aA1!'.repeat(64));
  assert.ok(performance.now() - started < 1500);
});
