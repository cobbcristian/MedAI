import {
  buildLabNextSteps,
  classifyObservation,
  copyQuestionsText,
  parseReferenceRange,
  trendForObservation,
} from './labNextSteps';

test('numeric, inequality, and missing ranges classify into the expected buckets', () => {
  expect(parseReferenceRange('70-99').kind).toBe('between');
  expect(parseReferenceRange('< 90').kind).toBe('lt');
  expect(parseReferenceRange('> 30').kind).toBe('gt');
  expect(classifyObservation({ value: '110', reference_range: '70-99' }).bucket).toBe('out_of_range');
  expect(classifyObservation({ value: '98', reference_range: '70-99' }).bucket).toBe('borderline');
  expect(classifyObservation({ value: '85', reference_range: '70-99' }).bucket).toBe('in_range');
  expect(classifyObservation({ value: '95', reference_range: '< 90' }).bucket).toBe('out_of_range');
  expect(classifyObservation({ value: '40', reference_range: '> 40' }).bucket).toBe('out_of_range');
  expect(classifyObservation({ value: '41', reference_range: '> 40' }).bucket).not.toBe('out_of_range');
  expect(classifyObservation({ value: '40', reference_range: '' }).bucket).toBe('no_range');
});

test('trend arrows appear only when a previous result exists', () => {
  const current = { name: 'LDL', loinc: '13457-7', value: '140', observed_at: '2026-12-01' };
  const previous = { name: 'LDL', loinc: '13457-7', value: '120', observed_at: '2026-06-01' };
  expect(trendForObservation(current, [current])).toBeNull();
  expect(trendForObservation(current, [current, previous])).toBe('up');
});

test('flagged markers get clinician questions and copy text includes all of them', () => {
  const plan = buildLabNextSteps([
    {
      name: 'LDL',
      value: '160',
      unit: 'mg/dL',
      reference_range: '< 100',
      observed_at: '2026-12-01',
      status: 'high',
    },
  ]);
  expect(plan.grouped.out_of_range).toHaveLength(1);
  expect(plan.grouped.out_of_range[0].questions.length).toBeGreaterThanOrEqual(2);
  expect(copyQuestionsText(plan.questions)).toMatch(/LDL/);
  expect(plan.hasDiagnosisLanguage).toBe(false);
  expect(plan.disclaimer).toMatch(/not a diagnosis/i);
});

test('sample observations stay labeled as sample', () => {
  const plan = buildLabNextSteps([
    {
      name: 'Fasting Glucose',
      value: '88',
      reference_range: '70-99',
      sample: true,
    },
  ]);
  expect(plan.grouped.in_range[0].sample).toBe(true);
});
