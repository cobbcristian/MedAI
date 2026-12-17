import assert from 'node:assert/strict';
import test from 'node:test';

import { chartSummary, isDemoLabPanel, sampleGateFor } from './sampleRecords.js';

const demoPanel = {
  panel_name: 'Preventive Biomarker Panel',
  summary_note: 'Demo sample. Not pulled from Quest.',
  clinician_name: 'Demo sample — not a clinician',
};

test('a demo lab panel does not count as a chart and the sample stays up', () => {
  assert.equal(isDemoLabPanel(demoPanel), true);
  assert.equal(sampleGateFor('diagnostics', [demoPanel], {}, false), 'show');
  assert.equal(chartSummary('diagnostics', [demoPanel], {}), null);
});

test('a real lab panel hides the sample and lists the file', () => {
  const labs = [{ panel_name: 'Quest lipid panel', collected_at: '2026-10-28', status: 'ready', summary_note: 'Reviewed' }];
  assert.equal(sampleGateFor('diagnostics', labs, {}, false), 'hide');
  const summary = chartSummary('diagnostics', labs, {});
  assert.equal(summary.title, 'Your lab file');
  assert.equal(summary.items[0].label, 'Quest lipid panel');
  assert.match(summary.items[0].detail, /2026-10-28/);
  assert.equal(summary.href, '/patient-dashboard');
});

test('clinical labs, imaging studies, and VO2 max each replace their own sample', () => {
  assert.equal(sampleGateFor('diagnostics', [], { clinical: { labs: [{ name: 'ApoB' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Whole-body MRI', date: '2026-06-02' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Annual physical' }] } }, false), 'show');
  const imaging = chartSummary('imaging', [], { clinical: { procedures: [{ name: 'Whole-body MRI', date: '2026-06-02' }] } });
  assert.equal(imaging.items[0].label, 'Whole-body MRI');
  assert.equal(sampleGateFor('longevity', [], { metrics: [{ id: 'HKQuantityTypeIdentifierVO2Max', latest: 46 }] }, false), 'hide');
  const longevity = chartSummary('longevity', [], { metrics: [{ id: 'HKQuantityTypeIdentifierVO2Max', latest: 46 }] });
  assert.match(longevity.items[0].detail, /46/);
  assert.equal(sampleGateFor('longevity', [], { metrics: [{ id: 'HKQuantityTypeIdentifierBodyMass', latest: 80 }] }, false), 'show');
});

test('a failed chart request leaves the sample visible', () => {
  assert.equal(sampleGateFor('diagnostics', null, null, true), 'show');
  assert.equal(chartSummary('diagnostics', null, null), null);
});
