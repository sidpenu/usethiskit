// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COUNTRIES } from './countries.ts';
import { FALLBACK, guessCountry } from './guess.ts';

test('the time zone chooses the country first', () => {
  assert.deepEqual(guessCountry('Asia/Kolkata', ['en-US']), { id: 'india', from: 'time zone' });
  assert.equal(guessCountry('Asia/Calcutta', []).id, 'india');
  assert.equal(guessCountry('Europe/London', ['en-US']).id, 'uk');
  assert.equal(guessCountry('Europe/Berlin', []).id, 'germany');
  assert.equal(guessCountry('Europe/Paris', []).id, 'france');
  assert.equal(guessCountry('Asia/Tokyo', []).id, 'japan');
  assert.equal(guessCountry('Europe/Moscow', []).id, 'russia');
  assert.equal(guessCountry('Asia/Vladivostok', []).id, 'russia');
  assert.equal(guessCountry('America/New_York', ['hi-IN']).id, 'usa');
  assert.equal(guessCountry('America/Indiana/Indianapolis', []).id, 'usa');
  assert.equal(guessCountry('Pacific/Honolulu', []).id, 'usa');
});

test('a time zone shared with other countries says nothing, so the language decides', () => {
  // Toronto and Mexico City are not in the United States.
  assert.deepEqual(guessCountry('America/Toronto', ['en-GB']), { id: 'uk', from: 'language' });
  assert.equal(guessCountry('America/Mexico_City', ['es-MX', 'fr-FR']).id, 'france');
  assert.equal(guessCountry(undefined, ['ja-JP']).id, 'japan');
  assert.equal(guessCountry('Asia/Dubai', ['en_IN']).id, 'india');
  // A language without a country, such as plain "en" or "de", says nothing either.
  assert.equal(guessCountry('Asia/Dubai', ['de', 'en']).id, FALLBACK);
});

test('with nothing to go on it is the United States, and every guess is a country the tool has', () => {
  assert.deepEqual(guessCountry('Pacific/Auckland', ['en-NZ']), { id: 'usa', from: 'nothing' });
  assert.equal(guessCountry(undefined, []).id, 'usa');
  const ids = new Set(COUNTRIES.map((c) => c.id));
  for (const zone of ['Asia/Kolkata', 'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'Asia/Tokyo', 'Europe/Moscow', 'America/Chicago', 'Nowhere/At_All']) {
    assert.ok(ids.has(guessCountry(zone, []).id), zone);
  }
});
