import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  classifyBucket,
  groupObservations,
  observationsFromPanels,
  questionsFor,
} from './labNextSteps.ts';

const here = dirname(fileURLToPath(import.meta.url));

test('nullable values and missing ranges stay in no_range instead of inventing a bucket', () => {
  assert.equal(classifyBucket({ value: null, reference_range: '70-99' }), 'no_range');
  assert.equal(classifyBucket({ value: '88', reference_range: null }), 'no_range');
  assert.equal(classifyBucket({ value: 'not-a-number', reference_range: '70-99' }), 'no_range');
  assert.equal(classifyBucket({ value: '88', reference_range: 'approx normal' }), 'no_range');
});

test('between, less-than, and greater-than ranges classify out-of-range, borderline, and in-range', () => {
  assert.equal(classifyBucket({ value: '110', reference_range: '70-99' }), 'out_of_range');
  assert.equal(classifyBucket({ value: '98', reference_range: '70-99' }), 'borderline');
  assert.equal(classifyBucket({ value: '85', reference_range: '70-99' }), 'in_range');

  assert.equal(classifyBucket({ value: '95', reference_range: '< 90' }), 'out_of_range');
  assert.equal(classifyBucket({ value: '90', reference_range: '< 90' }), 'out_of_range');
  assert.equal(classifyBucket({ value: '90', reference_range: '<= 90' }), 'borderline');
  assert.equal(classifyBucket({ value: '70', reference_range: '< 90' }), 'in_range');

  assert.equal(classifyBucket({ value: '40', reference_range: '> 40' }), 'out_of_range');
  assert.equal(classifyBucket({ value: '40', reference_range: '>= 40' }), 'borderline');
  assert.equal(classifyBucket({ value: '50', reference_range: '> 40' }), 'in_range');
});

test('panel biomarkers keep sample labels and coalesce null observation fields safely', () => {
  const rows = observationsFromPanels([
    {
      id: 'panel-1',
      panel_name: 'Metabolic',
      collected_at: '2026-12-01',
      summary_note: 'Sample biomarker summary.',
      clinician_name: 'Demo clinician',
      biomarkers: [
        {
          name: 'Fasting Glucose',
          value: '88',
          unit: 'mg/dL',
          reference_range: '70-99',
          status: 'normal',
        },
      ],
    },
    {
      id: 'panel-2',
      panel_name: 'Lipids',
      created_at: '2026-11-01',
      summary_note: 'Quest results',
      biomarkers: [
        {
          name: 'LDL',
          value: '160',
          reference_range: '< 100',
          status: 'high',
        },
      ],
    },
  ]);

  assert.equal(rows.length, 2);
  assert.equal(rows[0].sample, true);
  assert.equal(rows[0].observed_at, '2026-12-01');
  assert.equal(rows[1].sample, false);
  assert.equal(rows[1].observed_at, '2026-11-01');

  const grouped = groupObservations(rows);
  assert.equal(grouped.in_range.length, 1);
  assert.equal(grouped.out_of_range.length, 1);
  assert.equal(grouped.in_range[0].name, 'Fasting Glucose');
  assert.equal(grouped.out_of_range[0].name, 'LDL');
});

test('clinician questions tolerate null name/value/range without diagnosis language', () => {
  const questions = questionsFor({
    value: null,
    reference_range: null,
  });
  assert.equal(questions.length, 2);
  assert.match(questions[0], /this marker/);
  assert.match(questions[0], /the reported value/);
  assert.match(questions[0], /the listed range/);
  assert.equal(questions.join(' ').toLowerCase().includes('diagnos'), false);
});

test('api.ts keeps a single getLabObservationsApi export so Metro does not fail the iOS bundle', () => {
  const apiSource = readFileSync(join(here, 'api.ts'), 'utf8');
  const matches = apiSource.match(/export async function getLabObservationsApi\b/g) || [];
  assert.equal(matches.length, 1);
  assert.match(apiSource, /\/api\/labs\/observations/);
});
