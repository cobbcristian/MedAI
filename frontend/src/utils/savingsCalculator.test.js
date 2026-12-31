import {
  DEFAULT_CALCULATOR_INPUTS,
  PRICE_AS_OF,
  SELF_PAY_PRICE_NOTES,
  calculateAnnualCosts,
  membershipFeesForMonths,
} from './savingsCalculator';
import { PRICE_AS_OF as GLP1_PRICE_AS_OF } from '../data/glp1Prices';

describe('savings calculator math', () => {
  test('default branded GLP-1 scenario uses the same medication cost for every provider', () => {
    const result = calculateAnnualCosts(DEFAULT_CALCULATOR_INPUTS);

    expect(result.pharmacyCostPerMonth).toBe(299);
    expect(result.monthsOnMedication).toBe(12);
    expect(result.medicationCost).toBe(12 * 299);

    expect(result.providers.medai.medication).toBe(result.medicationCost);
    expect(result.providers.hims.medication).toBe(result.medicationCost);
    expect(result.providers.ro.medication).toBe(result.medicationCost);
    expect(result.providers.callondoc.medication).toBe(result.medicationCost);
  });

  test('default fees use MedAI visit/refill pricing and published competitor memberships', () => {
    const result = calculateAnnualCosts(DEFAULT_CALCULATOR_INPUTS);

    // 1 new visit ($49) + 3 quarterly 90-day refills ($39)
    expect(result.providers.medai.fees).toBe(49 + 3 * 39);
    expect(result.providers.medai.total).toBe(166 + 3588);

    // Care+ / Ro Body: $39 first month + 11 × $149
    expect(membershipFeesForMonths(12, 39, 149)).toBe(39 + 11 * 149);
    expect(result.providers.hims.fees).toBe(1678);
    expect(result.providers.ro.fees).toBe(1678);

    // 1 new visit + 3 refills at CallOnDoc's published $75 branded GLP-1 visit
    expect(result.providers.callondoc.fees).toBe(4 * 75);
  });

  test('default scenario does not show MedAI as the most expensive option', () => {
    const result = calculateAnnualCosts(DEFAULT_CALCULATOR_INPUTS);
    const totals = Object.values(result.providers).map((provider) => provider.total);
    const mostExpensive = Math.max(...totals);

    expect(result.providers.medai.total).toBeLessThan(mostExpensive);
    expect(result.providers.medai.total).toBeLessThan(result.providers.hims.total);
    expect(result.providers.medai.total).toBeLessThan(result.providers.ro.total);
    expect(result.vsHims).toBeGreaterThan(0);
    expect(result.vsRo).toBeGreaterThan(0);
  });

  test('self-pay notes come from the January 2027 GLP-1 price module', () => {
    expect(PRICE_AS_OF).toBe(GLP1_PRICE_AS_OF);
    expect(PRICE_AS_OF).toBe('Jan 2027');
    expect(SELF_PAY_PRICE_NOTES.some((note) => /Wegovy pen/.test(note.label))).toBe(true);
    expect(SELF_PAY_PRICE_NOTES.map((note) => note.detail).join(' ')).not.toMatch(
      /after the \$199 intro offer ends Dec 31 2026/,
    );
  });

  test('changing the pharmacy slider never changes the fee ranking by itself', () => {
    const low = calculateAnnualCosts({ ...DEFAULT_CALCULATOR_INPUTS, pharmacyCostPerMonth: 149 });
    const high = calculateAnnualCosts({ ...DEFAULT_CALCULATOR_INPUTS, pharmacyCostPerMonth: 449 });

    expect(low.providers.medai.fees).toBe(high.providers.medai.fees);
    expect(low.vsHims).toBe(high.vsHims);
    expect(high.medicationCost - low.medicationCost).toBe(12 * (449 - 149));
  });
});
