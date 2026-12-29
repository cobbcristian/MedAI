import { buildVisitTimeline, paymentLabel, reviewLabel } from './visitTimeline';

test('timeline never marks clinician review complete while status is pending', () => {
  const steps = buildVisitTimeline({
    submitted_at: '2026-12-29T15:00:00+00:00',
    payment_status: 'paid',
    clinician_status: 'pending_review',
    status: 'pending_review',
    pharmacy_name: 'Cost Plus Drugs',
  });
  expect(steps.find((step) => step.id === 'submitted').complete).toBe(true);
  expect(steps.find((step) => step.id === 'payment').complete).toBe(true);
  expect(steps.find((step) => step.id === 'review').complete).toBe(false);
  expect(steps.find((step) => step.id === 'review').detail).toMatch(/Pending clinician review/);
  expect(steps.find((step) => step.id === 'next').complete).toBe(false);
});

test('refunded payments are labeled Refunded', () => {
  expect(paymentLabel('refunded')).toBe('Refunded');
  expect(reviewLabel('pending_review', 'pending_review')).toBe('Pending clinician review');
});

test('pending payments are not labeled unpaid', () => {
  expect(paymentLabel('pending')).toBe('Payment pending');
});

test('prescribed visits mention the stored pharmacy', () => {
  const steps = buildVisitTimeline({
    submitted_at: '2026-12-29T15:00:00+00:00',
    payment_status: 'paid',
    clinician_status: 'prescribed',
    pharmacy_name: 'Cost Plus Drugs',
  });
  expect(steps.find((step) => step.id === 'next').detail).toMatch(/Cost Plus Drugs/);
  expect(steps.find((step) => step.id === 'review').complete).toBe(true);
});
