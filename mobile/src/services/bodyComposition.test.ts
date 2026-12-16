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
  assert.equal(model.comparisons.length, 4);
  for (const row of model.comparisons) {
    assert.equal(row.sevenDay, null);
    assert.equal(row.thirtyDay, null);
    assert.equal(row.phrase, 'No 7-day or 30-day average in Apple Health.');
  }
  assert.equal(model.unavailable.some((row) => row.label === 'Metabolic age'), true);
  assert.equal(model.unavailable.some((row) => row.label === 'Health score'), true);
  assert.equal(JSON.stringify(model.unavailable).match(/\d/), null);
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
  assert.equal(reading(model, 'Body fat mass').display, '43.9');
  assert.equal(reading(model, 'Body fat mass').unit, 'lbs');
  assert.equal(reading(model, 'Body fat mass').detail, 'Calculated from weight and body fat.');
  assert.equal(reading(model, 'Lean mass %').display, '71.6');
  assert.equal(reading(model, 'Lean mass %').unit, '%');
  assert.equal(reading(model, 'Basal energy').present, false);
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
  const compared = model.comparisons.find((row) => row.label === 'Weight');
  assert.equal(compared?.sevenDay, `${(81 * 2.20462).toFixed(1)} lbs`);
  assert.equal(compared?.thirtyDay, `${(82 * 2.20462).toFixed(1)} lbs`);
  assert.match(compared?.phrase || '', /matches your 30-day window/);
  assert.equal('points' in (compared || {}), false);
});

test('a failed refresh keeps averages and lets the newer phone reading replace the latest value', () => {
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
    summary: { weightKg: 90.492 },
    preferSummaryLatest: true,
  });
  const weight = reading(model, 'Weight');
  assert.equal(weight.display, (90.492 * 2.20462).toFixed(1));
  assert.match(weight.detail, /7-day/);
  assert.match(weight.detail, /matches your 30-day window/);
});

test('a phone weight in kilograms does not relabel retained pound averages', () => {
  const model = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyMass',
        latest: 180,
        avg_7d: 181,
        avg_30d: 182,
        unit: 'lb',
        trend: 'flat',
      },
    ],
    summary: { weightKg: 90.492 },
    preferSummaryLatest: true,
  });
  const weight = reading(model, 'Weight');
  assert.equal(weight.display, '199.5');
  assert.equal(weight.unit, 'lbs');
  assert.match(weight.detail, /7-day 181\.0 lbs/);
  assert.match(weight.detail, /30-day 182\.0 lbs/);
});

test('a fresh dashboard reading wins over retained context and the phone cache', () => {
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
    extraMetrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyMass',
        latest: 70,
        avg_7d: 71,
        avg_30d: 72,
        unit: 'kg',
        trend: 'down',
      },
    ],
    summary: { weightKg: 90.492 },
    preferSummaryLatest: false,
    dashboardOverridesLatest: true,
  });
  const weight = reading(model, 'Weight');
  assert.equal(weight.display, (70 * 2.20462).toFixed(1));
  assert.match(weight.detail, /7-day/);
  assert.match(weight.detail, /lower than your 30-day window/);
});

test('a phone weight in kilograms still displays when the retained unit is grams', () => {
  const model = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyMass',
        latest: 80000,
        avg_7d: 81000,
        avg_30d: 82000,
        unit: 'g',
        trend: 'flat',
      },
    ],
    summary: { weightKg: 90.492 },
    preferSummaryLatest: true,
  });
  const weight = reading(model, 'Weight');
  assert.equal(weight.display, '199.5');
  assert.match(weight.detail, /7-day 178\.6 lbs/);
  assert.match(weight.detail, /30-day 180\.8 lbs/);
});

test('a dashboard unit does not relabel retained pound averages or an empty height row', () => {
  const model = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyMass',
        latest: 180,
        avg_7d: 181,
        avg_30d: 182,
        unit: 'lb',
        trend: 'up',
      },
      {
        id: 'HKQuantityTypeIdentifierHeight',
        latest: 70,
        unit: 'in',
      },
    ],
    extraMetrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyMass',
        latest: 70,
        avg_7d: 71,
        unit: 'kg',
        trend: 'unknown',
      },
      {
        id: 'HKQuantityTypeIdentifierHeight',
        latest: null,
        unit: 'm',
      },
    ],
    dashboardOverridesLatest: true,
  });
  const weight = reading(model, 'Weight');
  assert.equal(weight.display, (70 * 2.20462).toFixed(1));
  assert.match(weight.detail, /7-day 156\.5 lbs/);
  assert.match(weight.detail, /30-day 182\.0 lbs/);
  assert.match(weight.detail, /lower than your 30-day window/);
  const height = reading(model, 'Height');
  assert.equal(height.display, `5' 10"`);
});

test('a body-fat fraction and a percent average are compared on the same scale', () => {
  const model = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyFatPercentage',
        latest: 0.23,
        avg_30d: 0.23,
        unit: '%',
        trend: 'up',
      },
    ],
    extraMetrics: [
      {
        id: 'HKQuantityTypeIdentifierBodyFatPercentage',
        latest: 21.5,
        avg_7d: 21.5,
        unit: '%',
        trend: 'unknown',
      },
    ],
    dashboardOverridesLatest: true,
  });
  const fat = reading(model, 'Body fat');
  assert.equal(fat.display, '21.5');
  assert.match(fat.detail, /7-day 21\.5%/);
  assert.match(fat.detail, /30-day 23\.0%/);
  assert.match(fat.detail, /lower than your 30-day window/);
  const compared = model.comparisons.find((row) => row.label === 'Body fat');
  assert.match(compared?.phrase || '', /lower than your 30-day window/);
});

test('a per-second heart-rate average is compared in beats per minute', () => {
  const model = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierHeartRate',
        latest: 1.3,
        avg_30d: 1.1,
        unit: 'count/min',
        trend: 'down',
      },
    ],
    extraMetrics: [
      {
        id: 'HKQuantityTypeIdentifierHeartRate',
        latest: 72,
        avg_7d: 72,
        unit: 'count/min',
        trend: 'unknown',
      },
    ],
    dashboardOverridesLatest: true,
  });
  const heart = reading(model, 'Heart rate');
  assert.equal(heart.display, '72');
  assert.match(heart.detail, /7-day 72 bpm/);
  assert.match(heart.detail, /30-day 66 bpm/);
  assert.match(heart.detail, /higher than your 30-day window/);
  const compared = model.comparisons.find((row) => row.label === 'Heart rate');
  assert.match(compared?.phrase || '', /higher than your 30-day window/);
});

test('a height trend stays on the tile when the display is feet and inches', () => {
  const named = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierHeight',
        latest: 1.8288,
        avg_7d: 1.8288,
        avg_30d: 1.8,
        unit: 'm',
        trend: 'up',
      },
    ],
  });
  const namedHeight = reading(named, 'Height');
  assert.match(namedHeight.detail, /7-day/);
  assert.match(namedHeight.detail, /30-day/);
  assert.match(namedHeight.detail, /higher than your 30-day window/);

  const compared = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierHeight',
        latest: 1.778,
        avg_7d: 1.778,
        avg_30d: 1.8288,
        unit: 'm',
        trend: 'unknown',
      },
    ],
  });
  assert.match(reading(compared, 'Height').detail, /lower than your 30-day window/);
});

test('body fat mass and lean mass percentage stay empty unless both inputs exist', () => {
  const weightOnly = buildBodyComposition({ summary: { weightKg: 90.492, bodyFatPercent: null, leanBodyMassKg: null } });
  assert.equal(reading(weightOnly, 'Body fat mass').present, false);
  assert.equal(reading(weightOnly, 'Lean mass %').present, false);

  const heavierLean = buildBodyComposition({
    summary: { weightKg: 60, leanBodyMassKg: 70, bodyFatPercent: 22 },
  });
  assert.equal(reading(heavierLean, 'Lean mass %').present, false);
  assert.equal(reading(heavierLean, 'Body fat mass').display, (60 * 0.22 * 2.20462).toFixed(1));
});

test('basal energy is shown in kilocalories and is not a metabolic estimate', () => {
  const model = buildBodyComposition({
    metrics: [
      {
        id: 'HKQuantityTypeIdentifierBasalEnergyBurned',
        latest: 1955,
        avg_7d: 1900,
        avg_30d: 1880,
        unit: 'kcal',
        trend: 'up',
      },
    ],
  });
  const energy = reading(model, 'Basal energy');
  assert.equal(energy.display, '1955');
  assert.equal(energy.unit, 'kcal');
  assert.match(energy.detail, /7-day 1900 kcal/);
  assert.match(energy.detail, /30-day 1880 kcal/);
  assert.equal(energy.detail.toLowerCase().includes('metabolic age'), false);
  assert.equal(
    model.readings.some((row) => row.label === 'Metabolic age'),
    false,
  );
  assert.equal(model.unavailable.find((row) => row.label === 'Metabolic age')?.label, 'Metabolic age');

  const fromKj = buildBodyComposition({
    metrics: [{ id: 'HKQuantityTypeIdentifierBasalEnergyBurned', latest: 1955 * 4.184, unit: 'kJ' }],
  });
  assert.equal(reading(fromKj, 'Basal energy').display, '1955');
});

test('window comparisons use 7-day and 30-day averages and do not invent a chart', () => {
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
      {
        id: 'HKQuantityTypeIdentifierHeartRate',
        latest: 1.3,
        avg_7d: 1.2,
        avg_30d: 1.1,
        unit: 'count/s',
        trend: 'up',
      },
      {
        id: 'HKQuantityTypeIdentifierLeanBodyMass',
        latest: 64,
        avg_7d: 64,
        unit: 'kg',
      },
    ],
  });
  const fat = model.comparisons.find((row) => row.label === 'Body fat');
  assert.equal(fat?.sevenDay, '22.1%');
  assert.equal(fat?.thirtyDay, '23.0%');
  assert.match(fat?.phrase || '', /lower than your 30-day window/);
  const heart = model.comparisons.find((row) => row.label === 'Heart rate');
  assert.equal(heart?.sevenDay, '72 bpm');
  assert.equal(heart?.thirtyDay, '66 bpm');
  assert.match(heart?.phrase || '', /higher than your 30-day window/);
  const lean = model.comparisons.find((row) => row.label === 'Lean mass');
  assert.match(lean?.sevenDay || '', /lbs/);
  assert.equal(lean?.thirtyDay, null);
  assert.match(lean?.phrase || '', /no 30-day average/i);
  assert.equal(model.comparisons.some((row) => 'samples' in row || 'points' in row), false);
});
