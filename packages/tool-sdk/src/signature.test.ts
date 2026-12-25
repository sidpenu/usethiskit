// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inkBounds } from './signature.ts';

test('the box around the drawn lines holds every point, and nothing drawn gives no box', () => {
  assert.equal(inkBounds([], 4), null);
  assert.equal(inkBounds([[]], 4), null);
  assert.deepEqual(inkBounds([[{ x: 10, y: 20 }, { x: 50, y: 5 }], [{ x: 30, y: 60 }]], 4), { x: 6, y: 1, w: 48, h: 63 });
  assert.deepEqual(inkBounds([[{ x: 7, y: 7 }]], 3), { x: 4, y: 4, w: 6, h: 6 });
});
