
import {
  PRICE_SET_BY_PHARMACY,
  brandedGlp1Estimate,
  buildVisitCostBreakdown,
  cashEstimateFromCostPlus,
  estimateForSelectedPharmacy,
} from './costBreakdown';

test('Cost Plus estimate uses the shipping-inclusive total', () => {
  const estimate = cashEstimateFromCostPlus(
    [
      {
        medication_name: 'finasteride',
        strength: '1mg',
        price_with_dispensing_fee: 8.1,
        price_total_with_shipping: 13.1,
        source: 'Mark Cuban Cost Plus Drugs',
      },
      {
        medication_name: 'finasteride',
        strength: '1mg',
        price_total_with_shipping: 18.4,
      },
    ],
    'finasteride 1 mg',
  );
  expect(estimate.available).toBe(true);
  expect(estimate.amount).toBe(13.1);
  expect(estimate.includesShipping).toBe(true);
  expect(estimate.display).toMatch(/incl\. shipping/);
});

test('multiple strengths without a selected strength show a range instead of the cheapest row', () => {
  const estimate = cashEstimateFromCostPlus([
    { strength: '1mg', price_total_with_shipping: 13.1 },
    { strength: '5mg', price_total_with_shipping: 18.4 },
  ]);
  expect(estimate.amount).toBeNull();
  expect(estimate.min).toBe(13.1);
  expect(estimate.max).toBe(18.4);
  expect(estimate.display).toMatch(/13\.10–\$18\.40/);
  expect(estimate.display).toMatch(/varies by strength/);
});

test('non-Cost Plus pharmacies do not inherit a Cost Plus cash estimate', () => {
  const estimate = estimateForSelectedPharmacy({
    category: 'hair_loss',
    medication: 'finasteride',
    pharmacyId: 'amazon',
    costPlusRows: [{ price_total_with_shipping: 13.1 }],
  });
  expect(estimate.display).toBe(PRICE_SET_BY_PHARMACY);
});

test('Cost Plus rows without shipping do not invent a shipping-inclusive price', () => {
  const estimate = cashEstimateFromCostPlus([
    {
      medication_name: 'finasteride',
      price_with_dispensing_fee: 8.1,
      price_total_with_shipping: null,
    },
  ]);
  expect(estimate.available).toBe(false);
  expect(estimate.amount).toBeNull();
  expect(estimate.display).toBe(PRICE_SET_BY_PHARMACY);
});

test('missing Cost Plus data shows Price set by pharmacy and a visit-plus-pharmacy total', () => {
  const breakdown = buildVisitCostBreakdown({
    visitFeeCents: 4900,
    discountCents: 0,
    medicationEstimate: cashEstimateFromCostPlus([]),
    pharmacyId: 'local',
  });
  expect(breakdown.medicationDisplay).toBe(PRICE_SET_BY_PHARMACY);
  expect(breakdown.firstMonthDisplay).toBe('$49.00 visit fee + pharmacy price');
  expect(breakdown.oneTimeLine).toMatch(/One-time charge of \$49\.00/);
  expect(breakdown.oneTimeLine).toMatch(/No membership\. No automatic renewal\./);
});

test('branded GLP-1 estimates come from dated self-pay notes and include dose tiers', () => {
  const estimate = brandedGlp1Estimate('semaglutide', 'novocare');
  expect(estimate.available).toBe(true);
  expect(estimate.asOf).toBe('Dec 2026');
  expect(estimate.display).toMatch(/Wegovy/i);
  expect(estimate.doseTiers.join(' ')).toMatch(/by dose|7\.2 mg/i);
});
