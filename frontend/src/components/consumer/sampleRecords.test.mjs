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

test('only an imaging study replaces the imaging sample', () => {
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Whole-body MRI', date: '2026-06-02' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Renal ultrasound' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Carotid endarterectomy' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Ultrasound-guided liver biopsy' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Biopsy under ultrasound guidance' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT surgery' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT surgery consult' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Consult CT surgery' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Visit CT clinic' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'pre-op CT clinic' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'preop CT clinic' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'post-op CT clinic' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Outpatient CT clinic' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Cardiothoracic CT surgery' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT surgeon follow-up' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT clinic' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT service' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Biopsy under CT guidance' }] } }, false), 'show');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Chest CT clinic' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Shoulder CT clinic' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Soft tissue CT clinic' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Screening CT clinic' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Low dose CT clinic' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Shoulder CT', detail: 'clinic' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Shoulder CT', detail: 'service' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Shoulder CT', detail: 'team' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Cardiac CT service' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Chest CT prior to CT surgery' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT chest' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Chest CT' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT of the head' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT abdominal' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT coronary angiogram' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'PET CT' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT hip' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT enterography' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT soft tissue neck' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT with contrast head' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Liver CT' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'CT sinuses' }] } }, false), 'hide');
  assert.equal(sampleGateFor('imaging', [], { clinical: { procedures: [{ name: 'Annual physical' }] } }, false), 'show');
  const imaging = chartSummary('imaging', [], { clinical: { procedures: [{ name: 'Whole-body MRI', date: '2026-06-02' }] } });
  assert.equal(imaging.items[0].label, 'Whole-body MRI');
});

test('a watch VO2 max does not replace the longevity sample', () => {
  const context = { metrics: [{ id: 'HKQuantityTypeIdentifierVO2Max', latest: 46 }] };
  assert.equal(sampleGateFor('longevity', [], context, false), 'show');
  assert.equal(chartSummary('longevity', [], context), null);
  const report = { biological_age: '34 years', chronological_age: '41 years' };
  assert.equal(sampleGateFor('longevity', [], { longevity: report }, false), 'hide');
  const summary = chartSummary('longevity', [], { longevity: report });
  assert.equal(summary.title, 'Your longevity report');
  assert.equal(summary.items[0].label, 'biological age');
  assert.equal(summary.items[0].detail, '34 years');
});

test('a failed chart request leaves the sample visible', () => {
  assert.equal(sampleGateFor('diagnostics', null, null, true), 'show');
  assert.equal(chartSummary('diagnostics', null, null), null);
});
