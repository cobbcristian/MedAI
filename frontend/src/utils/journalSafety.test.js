import { needsUrgentCareNote, URGENT_CARE_NOTE } from './journalSafety';

test('severity 5 or a severe symptom triggers the urgent-care note', () => {
  expect(needsUrgentCareNote({ severity: 5, sideEffects: [] })).toBe(true);
  expect(needsUrgentCareNote({ severity: 2, sideEffects: ['trouble breathing'] })).toBe(true);
  expect(needsUrgentCareNote({ severity: 2, sideEffects: ['nausea'] })).toBe(false);
  expect(URGENT_CARE_NOTE).toMatch(/Call 911/);
  expect(URGENT_CARE_NOTE.toLowerCase()).not.toMatch(/increase your dose|stop taking/);
});
