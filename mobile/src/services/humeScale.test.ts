import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BMI_ID,
  BODY_FAT_ID,
  BODY_LOOKBACK_DAYS,
  BODY_MASS_ID,
  LEAN_MASS_ID,
  applyHumeRead,
  bodyQueryWindow,
  isInBodyWindow,
  massToKg,
  priorBodyForHumeRead,
  shouldRequestBodyAuthorization,
} from './humeScale.ts';

const morning = new Date(2026, 11, 17, 7, 14, 0);
const afternoon = new Date(2026, 11, 17, 12, 27, 30);

test('mass conversion accepts kg, pounds, grams, and stone', () => {
  assert.equal(massToKg(80, 'kg'), 80);
  assert.ok(Math.abs((massToKg(180, 'lb') ?? 0) * 2.20462 - 180) < 0.02);
  assert.ok(Math.abs((massToKg(180, 'lbs') ?? 0) - (massToKg(180, 'pound') ?? 0)) < 1e-9);
  assert.equal(massToKg(81700, 'g'), 81.7);
  assert.ok(Math.abs((massToKg(12, 'st') ?? 0) - 12 * 6.35029318) < 1e-9);
  assert.equal(massToKg(0, 'kg'), null);
  assert.equal(massToKg(Number.NaN, 'lb'), null);
});

test('body authorization is requested only while HealthKit still says shouldRequest', () => {
  assert.equal(shouldRequestBodyAuthorization(1), true);
  assert.equal(shouldRequestBodyAuthorization(0), false);
  assert.equal(shouldRequestBodyAuthorization(2), false);
  assert.equal(shouldRequestBodyAuthorization(null), false);
  assert.equal(shouldRequestBodyAuthorization(undefined), false);
});

test('the lookback window includes this morning and a sample slightly ahead of the clock', () => {
  const window = bodyQueryWindow(afternoon);
  assert.ok(morning.getTime() >= window.startDate.getTime());
  assert.ok(morning.getTime() <= window.endDate.getTime());
  const ahead = new Date(afternoon.getTime() + 2 * 60 * 60 * 1000);
  assert.equal(isInBodyWindow({ id: BODY_MASS_ID, quantity: 80, startDate: ahead }, afternoon), true);
  const tooFar = new Date(afternoon.getTime() + 50 * 60 * 60 * 1000);
  assert.equal(isInBodyWindow({ id: BODY_MASS_ID, quantity: 80, startDate: tooFar }, afternoon), false);
  const ancient = new Date(afternoon.getFullYear(), afternoon.getMonth(), afternoon.getDate() - (BODY_LOOKBACK_DAYS + 2));
  assert.equal(isInBodyWindow({ id: BODY_MASS_ID, quantity: 80, startDate: ancient }, afternoon), false);
});

test('sync handler converts a morning Hume weigh-in into lb, percent, and a visible result', () => {
  const applied = applyHumeRead(
    { weightKg: null, bodyFatPercent: null, leanBodyMassKg: null, bmi: null },
    {
      ok: true,
      samples: [
        { id: BODY_MASS_ID, quantity: 180, unit: 'lb', startDate: morning },
        { id: BODY_FAT_ID, quantity: 0.182, unit: '%', startDate: morning },
        { id: LEAN_MASS_ID, quantity: 147.2, unit: 'lb', startDate: morning },
        { id: BMI_ID, quantity: 24.1, unit: 'count', startDate: morning },
        { id: BODY_MASS_ID, quantity: 182, unit: 'lb', startDate: new Date(2026, 11, 16, 7, 0, 0) },
      ],
    },
    afternoon,
  );

  assert.ok(Math.abs((applied.weightKg ?? 0) * 2.20462 - 180) < 0.05);
  assert.equal(applied.bodyFatPercent, 18.2);
  assert.ok(Math.abs((applied.leanBodyMassKg ?? 0) * 2.20462 - 147.2) < 0.05);
  assert.equal(applied.bmi, 24.1);
  assert.equal(applied.bodyAccessMissing, false);
  assert.equal(applied.bodySampleCounts.weight, 2);
  assert.equal(applied.bodySampleCounts.bodyFat, 1);
  assert.match(applied.humeMessage, /Weight 180\.0 lb/);
  assert.match(applied.humeMessage, /Body fat 18\.2%/);
  assert.match(applied.humeMessage, /Lean mass 147\.2 lb/);
  assert.match(applied.humeMessage, /Dec 17, 2026, 7:14 AM/);
  assert.equal(applied.metricRows.find((row) => row.id === BODY_FAT_ID)?.latest, 18.2);
  assert.equal(applied.metricRows.find((row) => row.id === BODY_FAT_ID)?.unit, '%');
});

test('body fat already stored as percent points is not multiplied again', () => {
  const applied = applyHumeRead(
    { weightKg: null, bodyFatPercent: null, leanBodyMassKg: null, bmi: null },
    { ok: true, samples: [{ id: BODY_FAT_ID, quantity: 21.4, unit: '%', startDate: morning }] },
    afternoon,
  );
  assert.equal(applied.bodyFatPercent, 21.4);
  assert.match(applied.humeMessage, /No Weight, Body Fat, Lean Mass sample was found|No Weight, Lean Mass/);
  assert.match(applied.humeMessage, /Body fat 21\.4%/);
});

test('a completed sync with zero samples says so instead of staying silent', () => {
  const applied = applyHumeRead(
    { weightKg: null, bodyFatPercent: null, leanBodyMassKg: null, bmi: null },
    { ok: true, samples: [] },
    afternoon,
  );
  assert.equal(applied.weightKg, null);
  assert.equal(applied.bodyFatPercent, null);
  assert.equal(applied.leanBodyMassKg, null);
  assert.equal(applied.bodyAccessMissing, true);
  assert.equal(applied.bodySampleCounts.weight, 0);
  assert.match(applied.humeMessage, /0 Weight, 0 Body Fat, and 0 Lean Mass samples found/);
  assert.match(applied.humeMessage, /Hume does not connect to MedAI directly/);
  assert.match(applied.humeMessage, /read access/);
  assert.equal(applied.metricRows.length, 0);
});

test('a failed re-read keeps the last values and explains the failure', () => {
  const applied = applyHumeRead(
    { weightKg: 82.5, bodyFatPercent: 19.4, leanBodyMassKg: 66, bmi: 25 },
    { ok: false, samples: [], error: 'HealthKit query failed' },
    afternoon,
  );
  assert.equal(applied.weightKg, 82.5);
  assert.equal(applied.bodyFatPercent, 19.4);
  assert.equal(applied.leanBodyMassKg, 66);
  assert.match(applied.humeMessage, /HealthKit query failed/);
  assert.match(applied.humeMessage, /last Apple Health values/);
  assert.equal(applied.bodyAccessMissing, false);
});

test('a failed sample query keeps the cached reading when statistics are empty', () => {
  const prior = priorBodyForHumeRead(
    { weightKg: null, bodyFatPercent: null, leanBodyMassKg: null, bmi: null },
    { ok: false, samples: [], error: 'HealthKit query failed' },
    { weightKg: 82.5, bodyFatPercent: 19.4, leanBodyMassKg: 66, bmi: 25 },
  );
  const applied = applyHumeRead(prior, { ok: false, samples: [], error: 'HealthKit query failed' }, afternoon);
  assert.equal(applied.weightKg, 82.5);
  assert.equal(applied.bodyFatPercent, 19.4);
  assert.equal(applied.leanBodyMassKg, 66);
  assert.match(applied.humeMessage, /last Apple Health values/);
});

test('a successful empty read does not revive a stale cache', () => {
  const prior = priorBodyForHumeRead(
    { weightKg: null, bodyFatPercent: null, leanBodyMassKg: null, bmi: null },
    { ok: true, samples: [] },
    { weightKg: 82.5, bodyFatPercent: 19.4, leanBodyMassKg: 66, bmi: 25 },
  );
  assert.equal(prior.weightKg, null);
  const applied = applyHumeRead(prior, { ok: true, samples: [] }, afternoon);
  assert.equal(applied.weightKg, null);
  assert.match(applied.humeMessage, /0 Weight, 0 Body Fat, and 0 Lean Mass/);
});

test('samples outside the lookback are ignored', () => {
  const old = new Date(2024, 0, 1, 8, 0, 0);
  const applied = applyHumeRead(
    { weightKg: null, bodyFatPercent: null, leanBodyMassKg: null, bmi: null },
    { ok: true, samples: [{ id: BODY_MASS_ID, quantity: 90, unit: 'kg', startDate: old }] },
    afternoon,
  );
  assert.equal(applied.weightKg, null);
  assert.equal(applied.bodySampleCounts.weight, 0);
  assert.match(applied.humeMessage, /0 Weight, 0 Body Fat, and 0 Lean Mass/);
});
