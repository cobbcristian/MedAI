/** Honest annual cost comparison for Florida cash-pay GLP-1 care.
 *
 * Medication cost is the same cash-pay basis for every provider. Platform fees
 * (membership vs per-visit) are broken out so the comparison is fee-to-fee.
 * Prices labeled "published" were checked against the cited public pages in Dec 2026.
 */

export const PRICE_AS_OF = 'Dec 2026';

export const MEDAI_FEES = {
  newVisit: 49,
  refill: 39,
  multiMedBundle: 69,
  membershipMonthly: 0,
};

export const DEFAULT_CALCULATOR_INPUTS = {
  monthsOnMedication: 12,
  refillVisits: 3,
  pharmacyCostPerMonth: 299,
};

export const SELF_PAY_PRICE_NOTES = [
  {
    label: 'LillyDirect Zepbound vials',
    detail: 'from $299/mo',
    source: 'https://www.lilly.com/lillydirect/zepbound',
  },
  {
    label: 'Lilly Foundayo (oral)',
    detail: '$149–$299/mo',
    source: 'https://www.lilly.com/lillydirect/foundayo',
  },
  {
    label: 'NovoCare Wegovy pen',
    detail: '$349/mo ($399 for 7.2 mg) after the $199 intro offer ends Dec 31 2026',
    source: 'https://www.novocare.com/obesity/products/wegovy.html',
  },
  {
    label: 'NovoCare Wegovy pill',
    detail: '$149 / $199 / $299 per month by dose',
    source: 'https://www.novocare.com/obesity/products/wegovy.html',
  },
  {
    label: 'Novo Glemway',
    detail: '$149 first fill, then $299/mo',
    source: 'https://ro.co/press/glemway/',
  },
];

export const COMPETITOR_FEE_NOTES = {
  hims: {
    name: 'Hims',
    firstMonth: 39,
    monthlyAfter: 149,
    sourceLabel: `published price as of ${PRICE_AS_OF}`,
    source: 'https://www.hims.com/weight-loss/glemway-pen',
    summary: 'Care+ Weight Loss required: $39 first month, then $149/mo. Medication billed separately.',
  },
  ro: {
    name: 'Ro Body',
    firstMonth: 39,
    monthlyAfter: 149,
    sourceLabel: `published price as of ${PRICE_AS_OF}`,
    source: 'https://ro.co/weight-loss/pricing/',
    summary: 'Membership $39 first month, then $149/mo on the monthly plan. Medication billed separately.',
  },
  callondoc: {
    name: 'CallOnDoc',
    visitFee: 75,
    sourceLabel: `published price as of ${PRICE_AS_OF}`,
    source: 'https://www.callondoc.com/en/medications/wegovy',
    summary: 'Branded GLP-1 visit listed at $75. Medication paid separately at the pharmacy.',
  },
};

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function membershipFeesForMonths(months, firstMonth, monthlyAfter) {
  if (months <= 0) return 0;
  if (months === 1) return firstMonth;
  return firstMonth + (months - 1) * monthlyAfter;
}

export function calculateAnnualCosts(inputs = DEFAULT_CALCULATOR_INPUTS) {
  const monthsOnMedication = clampNumber(inputs.monthsOnMedication, 1, 12, DEFAULT_CALCULATOR_INPUTS.monthsOnMedication);
  const refillVisits = clampNumber(inputs.refillVisits, 0, 12, DEFAULT_CALCULATOR_INPUTS.refillVisits);
  const pharmacyCostPerMonth = clampNumber(
    inputs.pharmacyCostPerMonth,
    50,
    800,
    DEFAULT_CALCULATOR_INPUTS.pharmacyCostPerMonth,
  );

  const medicationCost = monthsOnMedication * pharmacyCostPerMonth;
  const visitCount = 1 + refillVisits;

  const medaiFees = MEDAI_FEES.newVisit + refillVisits * MEDAI_FEES.refill;
  const himsFees = membershipFeesForMonths(
    monthsOnMedication,
    COMPETITOR_FEE_NOTES.hims.firstMonth,
    COMPETITOR_FEE_NOTES.hims.monthlyAfter,
  );
  const roFees = membershipFeesForMonths(
    monthsOnMedication,
    COMPETITOR_FEE_NOTES.ro.firstMonth,
    COMPETITOR_FEE_NOTES.ro.monthlyAfter,
  );
  const callondocFees = visitCount * COMPETITOR_FEE_NOTES.callondoc.visitFee;

  const providers = {
    medai: {
      name: 'MedAI',
      fees: medaiFees,
      medication: medicationCost,
      total: medaiFees + medicationCost,
    },
    hims: {
      name: 'Hims',
      fees: himsFees,
      medication: medicationCost,
      total: himsFees + medicationCost,
    },
    ro: {
      name: 'Ro Body',
      fees: roFees,
      medication: medicationCost,
      total: roFees + medicationCost,
    },
    callondoc: {
      name: 'CallOnDoc',
      fees: callondocFees,
      medication: medicationCost,
      total: callondocFees + medicationCost,
    },
  };

  return {
    monthsOnMedication,
    refillVisits,
    pharmacyCostPerMonth,
    medicationCost,
    visitCount,
    providers,
    vsHims: providers.hims.total - providers.medai.total,
    vsRo: providers.ro.total - providers.medai.total,
    vsCallondoc: providers.callondoc.total - providers.medai.total,
  };
}
