import assert from 'node:assert/strict';
import test from 'node:test';

import { hasHealthReadings, latestQuantity, overlapMinutes } from './healthWindows.ts';
import { claimCallback, resetClaimedCallbacks } from './oauthCallback.ts';

test('mindful minutes inside a window that started earlier are clipped', () => {
  const end = Date.parse('2026-12-03T12:00:00Z');
  const start7 = end - 7 * 86_400_000;
  const sessionStart = start7 - 30 * 60_000;
  const sessionEnd = start7 + 30 * 60_000;
  const clipped = overlapMinutes(new Date(sessionStart), new Date(sessionEnd), start7, end);
  assert.equal(clipped, 30);
  const outside = overlapMinutes(new Date(sessionStart), new Date(start7), start7, end);
  assert.equal(outside, null);
});

test('cumulative latest is the day total, not the last sample', () => {
  assert.equal(latestQuantity(true, 8420, 12), 8420);
  assert.equal(latestQuantity(true, null, 12), null);
  assert.equal(latestQuantity(false, null, 72), 72);
});

test('an empty health sync is not treated as a reading', () => {
  assert.equal(hasHealthReadings({ metrics: [] }), false);
  assert.equal(hasHealthReadings({ metrics: [{ id: 'steps' }] }), true);
});

test('the same OAuth callback is completed once', () => {
  resetClaimedCallbacks();
  const url = 'medai://records/callback?code=abc&state=xyz';
  assert.deepEqual(claimCallback(url), { code: 'abc', state: 'xyz' });
  assert.equal(claimCallback(url), null);
  assert.deepEqual(claimCallback('medai://records/callback?code=next&state=xyz'), {
    code: 'next',
    state: 'xyz',
  });
});
