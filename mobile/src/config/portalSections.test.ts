import assert from 'node:assert/strict';
import test from 'node:test';

import { CAREGIVER_PORTAL_PATH, PORTAL_SECTIONS } from './portalSections.ts';

test('portal chips include Caregiver Mode at /caregiver', () => {
  assert.equal(CAREGIVER_PORTAL_PATH, '/caregiver');
  assert.equal(
    PORTAL_SECTIONS.some((section) => section.path === CAREGIVER_PORTAL_PATH && section.label === 'Caregiver'),
    true,
  );
});

test('portal chips include medication prices, journal, and labs', () => {
  assert.equal(PORTAL_SECTIONS.some((section) => section.path === '/meds'), true);
  assert.equal(PORTAL_SECTIONS.some((section) => section.path === '/journal'), true);
  assert.equal(PORTAL_SECTIONS.some((section) => section.path === '/labs'), true);
});
