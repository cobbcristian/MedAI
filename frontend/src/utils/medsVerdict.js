/** Lowest-cost verdict. Never claims guaranteed insurance coverage. */

function cashRangeLabel(min, max) {
  return `$${min.toFixed(2)}–$${max.toFixed(2)} incl. shipping (varies by strength)`;
}

export function lowestCostVerdict({
  cashTotal,
  cashMin,
  cashMax,
  insuranceAmount,
  covered,
  estimateOnly,
  coverageAvailable,
}) {
  const cash = cashTotal == null ? null : Number(cashTotal);
  const min = cashMin == null ? null : Number(cashMin);
  const max = cashMax == null ? null : Number(cashMax);
  const hasRange = cash == null && Number.isFinite(min) && Number.isFinite(max);
  const insurance = insuranceAmount == null ? null : Number(insuranceAmount);

  if (hasRange) {
    const rangeLabel = cashRangeLabel(min, max);
    if (insurance == null || (!coverageAvailable && !estimateOnly)) {
      return `Cash price ${rangeLabel}. Can't compare with insurance because coverage cost data is missing.`;
    }
    if (estimateOnly) {
      if (insurance < min) {
        return `Lowest estimated cost: insurance estimate $${insurance.toFixed(2)}. Estimate only — coverage is not guaranteed.`;
      }
      if (insurance > max) {
        return `Lowest estimated cost: cash ${rangeLabel}. Estimate only — coverage is not guaranteed.`;
      }
      return `Cash price ${rangeLabel} overlaps the insurance estimate of $${insurance.toFixed(2)}. Estimate only — coverage is not guaranteed.`;
    }
    if (coverageAvailable && covered && insurance != null) {
      if (insurance < min) {
        return `Lowest estimated cost: insurance, estimated cost share $${insurance.toFixed(2)}. Listed as covered on this plan's formulary — not a guarantee of coverage.`;
      }
      if (insurance > max) {
        return `Lowest estimated cost: cash ${rangeLabel}.`;
      }
      return `Cash price ${rangeLabel} overlaps the insurance estimate of $${insurance.toFixed(2)}. Listed as covered on this plan's formulary — not a guarantee of coverage.`;
    }
    return `Lowest estimated cost: cash ${rangeLabel}.`;
  }

  if (cash == null && (insurance == null || !coverageAvailable)) {
    return "Can't compare: cash or insurance cost data is missing.";
  }
  if (estimateOnly) {
    if (cash != null && insurance != null) {
      const winner = cash <= insurance ? `cash at $${cash.toFixed(2)} (incl. shipping)` : `insurance estimate $${insurance.toFixed(2)}`;
      return `Lowest estimated cost: ${winner}. Estimate only — coverage is not guaranteed.`;
    }
    if (cash != null) {
      return `Lowest estimated cost: cash at $${cash.toFixed(2)} (incl. shipping). Insurance cost is estimate only.`;
    }
    return "Can't compare: employer-plan coverage is estimate only and cash price is missing.";
  }
  if (coverageAvailable && covered && insurance != null && cash != null) {
    if (cash < insurance) {
      return `Lowest estimated cost: cash at $${cash.toFixed(2)} (incl. shipping).`;
    }
    return `Lowest estimated cost: insurance, estimated cost share $${insurance.toFixed(2)}. Listed as covered on this plan's formulary — not a guarantee of coverage.`;
  }
  if (cash != null && (!coverageAvailable || !covered)) {
    return `Lowest estimated cost: cash at $${cash.toFixed(2)} (incl. shipping).`;
  }
  if (insurance != null && covered) {
    return `Lowest estimated cost: insurance, estimated cost share $${insurance.toFixed(2)}. Listed as covered on this plan's formulary — not a guarantee of coverage.`;
  }
  return "Can't compare: cash or insurance cost data is missing.";
}

export function coverageWording(coverage) {
  if (!coverage || coverage.covered == null) return 'Coverage could not be confirmed from a public formulary.';
  if (coverage.covered) return "Listed as covered on this plan's formulary.";
  return "Not listed as covered on this plan's formulary.";
}
