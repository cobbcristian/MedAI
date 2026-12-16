import assert from 'node:assert/strict';
import test from 'node:test';

import { buildBodyComposition } from './bodyComposition.ts';
import { displayBodyFatPercent } from './healthWindows.ts';

function reading(model: ReturnType<typeof buildBodyComposition>, label: string) {
  const row = model.readings.find((item) => item.label === label);
  if (!row) throw new Error(`missing ${label}`);
  return row;
}

test('an empty phone shows no invented body-composition numbers', () => {
  const model = buildBodyComposition({});
  assert.equal(model.hasAnyReading, false);
  assert.equal(model.fatShare, null);
  for (const row of model.readings) {
    assert.equal(row.present, false);
    assert.equal(row.display, '—');
  }
  assert.equal(model.segments.length, 5);
  for (const slot of model.segments) assert.equal(slot.present, false);
});

test('scale readings display in pounds and percent without estimating BMI', () => {
  const model = buildBodyComposition({
    summary: {
      weightKg: 90.492,
      bodyFatPercent: 22,
      leanBodyMassKg: 64.775,
      bmi: null,
    },
    metrics: [
      { id: 'HKQuantityTypeIdentifierHeight', latest: 1.8288, unit: 'm' },
      { id: 'HKQuantityTypeIdentifierWaistCircumference', latest: 0.9, unit: 'm' },
      { id: 'HKQuantityTypeIdentifierDietaryFatTotal', latest: 40, unit: 'g' },
    ],
    ageYears: 29,
  });

  assert.equal(reading(model, 'Weight').display, '199.5');
  assert.equal(reading(model, 'Weight').unit, 'lbs');
  assert.equal(reading(model, 'Body fat').display, '22.0');
  assert.equal(reading(model, 'Lean mass').display, '142.8');
  assert.equal(reading(model, 'BMI').present, false);
  assert.equal(reading(model, 'Height').display, `6' 0"`);
  assert.equal(reading(model, 'Waist').display, '35.4');
  assert.equal(reading(model, 'Age').display, '29');
  assert.equal(model.fatShare, 22);
  for (const slot of model.segments) assert.equal(slot.present, false);
});

test('a HealthKit body-fat fraction and per-second heart rate are shown in familiar units', () => {
  const model = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyFatPercentage',
        latest: 0.22,
        avg_7d: 0.221,
        avg_30d: 0.23,
        unit: '%',
        trend: 'down',
      },
      { id: 'HKQuantityTypeIdentifierHeartRate', latest: 1.3, unit: 'count/s' },
      { id: 'HKQuantityTypeIdentifierRestingHeartRate', latest: 62, unit: 'count/min' },
    ],
  });

  const fat = reading(model, 'Body fat');
  assert.equal(fat.display, '22.0');
  assert.match(fat.detail, /7-day 22.1%/);
  assert.match(fat.detail, /30-day 23\.0%/);
  assert.match(fat.detail, /lower than your 30-day window/);
  assert.equal(reading(model, 'Heart rate').display, '78');
  assert.equal(reading(model, 'Resting heart rate').display, '62');
  assert.equal(reading(model, 'Weight').present, false);
});

test('body fat display matches the HealthKit percent helper', () => {
  const samples = [
    [0.182, '%'],
    [21.4, '%'],
    [0.5, 'percent'],
  ] as const;
  for (const [value, unit] of samples) {
    const model = buildBodyComposition({
      metrics: [{ id: 'HKQuantityTypeIdentifierBodyFatPercentage', latest: value, unit }],
    });
    const expected = displayBodyFatPercent(value, unit);
    assert.equal(reading(model, 'Body fat').display, expected?.toFixed(1));
  }
});

test('a phone summary heart rate stored per second still shows beats per minute', () => {
  const model = buildBodyComposition({ summary: { heartRateLatest: 1.3 } });
  assert.equal(reading(model, 'Heart rate').display, '78');
  assert.equal(reading(model, 'Heart rate').unit, 'bpm');
});

test('stored context averages win over a phone summary that only has the latest value', () => {
  const model = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyMass',
        latest: 80,
        avg_7d: 81,
        avg_30d: 82,
        unit: 'kg',
        trend: 'flat',
      },
    ],
    summary: { weightKg: 70 },
  });
  const weight = reading(model, 'Weight');
  assert.equal(weight.display, (80 * 2.20462).toFixed(1));
  assert.match(weight.detail, /matches your 30-day window/);
});
