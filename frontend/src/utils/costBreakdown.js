/** All-in visit cost helpers. Never invent a pharmacy price. */

import { CASH_PHARMACIES } from '../data/memberships';
import { PRICE_AS_OF, SELF_PAY_PRICE_NOTES } from './savingsCalculator';

export const PRICE_SET_BY_PHARMACY = 'Price set by pharmacy';
export const ONE_TIME_CHARGE_COPY = 'No membership. No automatic renewal.';

export function pharmacyName(pharmacyId) {
  const match = CASH_PHARMACIES.find((item) => item.id === pharmacyId);
  return match ? match.name : '';
}

export function formatUsdFromCents(cents) {
  const value = Number(cents);
  if (!Number.isFinite(value)) return '$0.00';
  return `$${(value / 100).toFixed(2)}`;
}

export function formatUsd(amount) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return null;
  return `$${value.toFixed(2)}`;
}

function normalizeStrength(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\s+/g, '');
}

function strengthFromQuery(query) {
  const match = String(query || '').match(/(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|%)/i);
  return match ? normalizeStrength(`${match[1]}${match[2]}`) : '';
}

/** Prefer Cost Plus totals that include shipping. Ignore rows that omit shipping. */
export function cashEstimateFromCostPlus(costPlusRows, query = '') {
  const rows = Array.isArray(costPlusRows) ? costPlusRows : [];
  const withShipping = rows.filter(
    (row) => row && row.price_total_with_shipping != null && Number.isFinite(Number(row.price_total_with_shipping)),
  );
  const wanted = strengthFromQuery(query);
  const scoped = wanted
    ? withShipping.filter((row) => normalizeStrength(row.strength) === wanted)
    : withShipping;
  const usable = scoped.length ? scoped : withShipping;
  if (!usable.length) {
    return {
      available: false,
      amount: null,
      includesShipping: false,
      display: PRICE_SET_BY_PHARMACY,
      source: null,
    };
  }
  const strengths = [...new Set(usable.map((row) => normalizeStrength(row.strength)).filter(Boolean))];
  const amounts = usable.map((row) => Number(row.price_total_with_shipping));
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  const best = usable.reduce((lowest, row) =>
    Number(row.price_total_with_shipping) < Number(lowest.price_total_with_shipping) ? row : lowest,
  );
  if (!wanted && strengths.length > 1 && min !== max) {
    return {
      available: true,
      amount: null,
      includesShipping: true,
      display: `${formatUsd(min)}–${formatUsd(max)} incl. shipping (varies by strength)`,
      source: best.source || 'Mark Cuban Cost Plus Drugs',
      medicationName: best.medication_name || null,
      strength: null,
      min,
      max,
    };
  }
  return {
    available: true,
    amount: min,
    includesShipping: true,
    display: `${formatUsd(min)} incl. shipping`,
    source: best.source || 'Mark Cuban Cost Plus Drugs',
    medicationName: best.medication_name || null,
    strength: best.strength || null,
  };
}

export function estimateForSelectedPharmacy({ category, medication, pharmacyId, costPlusRows }) {
  if (isBrandedGlp1Category(category)) {
    return brandedGlp1Estimate(medication, pharmacyId);
  }
  if (pharmacyId && pharmacyId !== 'costplus') {
    return {
      available: false,
      amount: null,
      display: PRICE_SET_BY_PHARMACY,
      source: pharmacyName(pharmacyId) || null,
    };
  }
  const estimate = cashEstimateFromCostPlus(costPlusRows, medication);
  if (estimate.available) {
    return {
      ...estimate,
      display: `${estimate.display} at Cost Plus Drugs`,
    };
  }
  return estimate;
}

function notesForGlp1(medication, pharmacyId) {
  const med = String(medication || '').toLowerCase();
  const pharmacy = String(pharmacyId || '').toLowerCase();
  if (pharmacy === 'lillydirect' || med.includes('tirzepatide') || med.includes('zepbound')) {
    return SELF_PAY_PRICE_NOTES.filter((note) => /zepbound|foundayo|lilly/i.test(note.label));
  }
  if (pharmacy === 'novocare' || med.includes('semaglutide') || med.includes('wegovy') || med.includes('glemway')) {
    return SELF_PAY_PRICE_NOTES.filter((note) => /wegovy|glemway|novo/i.test(note.label));
  }
  return SELF_PAY_PRICE_NOTES;
}

export function brandedGlp1Estimate(medication, pharmacyId) {
  const notes = notesForGlp1(medication, pharmacyId);
  if (!notes.length) {
    return {
      available: false,
      amount: null,
      display: PRICE_SET_BY_PHARMACY,
      asOf: PRICE_AS_OF,
      notes: [],
      doseTiers: [],
    };
  }
  const doseTiers = notes
    .filter((note) => /dose|mg|\$\d+\s*\/\s*\$\d+|\$\d+\s*\/\s*\$\d+\s*\/\s*\$\d+/i.test(`${note.label} ${note.detail}`))
    .map((note) => `${note.label}: ${note.detail}`);
  return {
    available: true,
    amount: null,
    display: notes.map((note) => `${note.label} ${note.detail}`).join('; '),
    asOf: PRICE_AS_OF,
    notes,
    doseTiers,
    source: notes[0].source,
  };
}

export function buildVisitCostBreakdown({
  visitFeeCents,
  discountCents = 0,
  medicationEstimate,
  pharmacyId,
} = {}) {
  const dueTodayCents = Math.max(0, Number(visitFeeCents || 0) - Number(discountCents || 0));
  const pharmacy = pharmacyName(pharmacyId);
  const estimate = medicationEstimate || {
    available: false,
    amount: null,
    display: PRICE_SET_BY_PHARMACY,
  };
  let firstMonthDisplay;
  if (estimate.available && estimate.amount != null) {
    firstMonthDisplay = formatUsd(dueTodayCents / 100 + Number(estimate.amount));
  } else if (estimate.available && estimate.display && !String(estimate.display).startsWith(PRICE_SET_BY_PHARMACY)) {
    firstMonthDisplay = `${formatUsdFromCents(dueTodayCents)} visit fee + pharmacy estimate (${estimate.display})`;
  } else {
    firstMonthDisplay = `${formatUsdFromCents(dueTodayCents)} visit fee + pharmacy price`;
  }
  return {
    dueTodayCents,
    dueTodayDisplay: formatUsdFromCents(dueTodayCents),
    medicationDisplay: estimate.available ? estimate.display : PRICE_SET_BY_PHARMACY,
    medicationAvailable: Boolean(estimate.available),
    firstMonthDisplay,
    pharmacyName: pharmacy,
    oneTimeLine: `One-time charge of ${formatUsdFromCents(dueTodayCents)}. ${ONE_TIME_CHARGE_COPY}`,
  };
}

export function isBrandedGlp1Category(category) {
  return category === 'glp1';
}

export function medicationSearchTerm(category, medicationCategory, refillName) {
  if (medicationCategory) return String(medicationCategory);
  if (refillName) return String(refillName);
  if (category === 'acne') return 'tretinoin';
  return '';
}
