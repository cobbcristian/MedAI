/** Lowest-cost verdict. Never claims guaranteed insurance coverage. */

export function lowestCostVerdict({ cashTotal, insuranceAmount, covered, estimateOnly, coverageAvailable }) {
  const cash = cashTotal == null ? null : Number(cashTotal);
  const insurance = insuranceAmount == null ? null : Number(insuranceAmount);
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
