import assert from 'node:assert/strict';
import test from 'node:test';

import { bodyFromMetrics, displayBodyFatPercent, hasHealthReadings, latestQuantity, overlapMinutes } from './healthWindows.ts';
import { isDemoLabPanel } from './labPanels.ts';
import { localDashboardGroups } from './localDashboard.ts';
import { claimCallback, resetClaimedCallbacks } from './oauthCallbackClaim.ts';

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

test('body fat stored as a HealthKit fraction displays as percent', () => {
  assert.equal(displayBodyFatPercent(0.182, '%'), 18.2);
  assert.equal(displayBodyFatPercent(21.4, '%'), 21.4);
  assert.equal(displayBodyFatPercent(null, '%'), null);
});

test('saved Hume metrics fill a blank welcome card', () => {
  const body = bodyFromMetrics([
    { id: 'HKQuantityTypeIdentifierBodyMass', latest: 79.4, unit: 'kg' },
    { id: 'HKQuantityTypeIdentifierBodyFatPercentage', latest: 0.214, unit: '%' },
    { id: 'HKQuantityTypeIdentifierLeanBodyMass', latest: 62.1, unit: 'kg' },
  ]);
  assert.equal(body.weightKg, 79.4);
  assert.equal(body.bodyFatPercent, 21.4);
  assert.equal(body.leanBodyMassKg, 62.1);
});

test('a preview biomarker panel is labeled as demo data', () => {
  assert.equal(isDemoLabPanel({ summary_note: 'Sample biomarker summary.', clinician_name: 'MedAI Florida Clinical Review Team' }), true);
  assert.equal(isDemoLabPanel({ summary_note: 'Demo sample. Not pulled from Quest.', clinician_name: 'Demo sample — not a clinician' }), true);
  assert.equal(isDemoLabPanel({ summary_note: 'Hemolyzed sample. Recollect.', clinician_name: 'Quest Diagnostics' }), false);
  assert.equal(isDemoLabPanel({ summary_note: 'Reviewed by the ordering clinician.', clinician_name: 'Quest Diagnostics' }), false);
});

test('a missing health chart falls back to phone readings', () => {
  const groups = localDashboardGroups({ weightKg: 80, bodyFatPercent: 21.4, leanBodyMassKg: 62, steps: 1000 });
  const body = groups.find((group) => group.id === 'body');
  assert.equal(body?.items.find((item) => item.label === 'Weight')?.present, true);
  assert.equal(body?.items.find((item) => item.label === 'Body fat')?.latest, 21.4);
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
