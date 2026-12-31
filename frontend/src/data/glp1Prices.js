/** Manufacturer GLP-1 self-pay prices for MedAI cash-pay copy.
 *
 * Checked against the cited manufacturer pages in January 2027.
 * Do not invent a price: if a figure cannot be verified, use CHECK_MANUFACTURER_SITE.
 */

export const PRICE_AS_OF = 'Jan 2027';

export const CHECK_MANUFACTURER_SITE = 'check manufacturer site';

export const GLP1_SOURCES = {
  zepbound: 'https://www.lilly.com/lillydirect/zepbound',
  foundayo: 'https://www.lilly.com/lillydirect/foundayo',
  wegovy: 'https://www.novocare.com/obesity/products/wegovy.html',
  ozempic: 'https://www.novocare.com/delivery/ozempic/offer.html',
  glemway: 'https://www.novocare.com/patient/medicines/glemway.html',
};

/** Regular LillyDirect Zepbound 2.5 mg vial/KwikPen self-pay. Used as the calculator default. */
export const ZEPBOUND_DEFAULT_MONTHLY = 299;

export const SELF_PAY_PRICE_NOTES = [
  {
    id: 'zepbound',
    label: 'LillyDirect Zepbound vials',
    detail:
      'from $299/mo (2.5 mg); $399 (5 mg); $449 (7.5–15 mg with refill within 45 days). New self-pay patients: $199 (2.5 mg) or $299 (5 mg) for the first two fills through Mar 31, 2027',
    source: GLP1_SOURCES.zepbound,
  },
  {
    id: 'foundayo',
    label: 'Lilly Foundayo (oral)',
    detail:
      '$149/mo (0.8 mg); $149 (2.5 mg) and $199 (5.5 mg) temporarily reduced through Mar 31, 2027; $299 (9 mg, and 14.5/17.2 mg with refill within 45 days)',
    source: GLP1_SOURCES.foundayo,
  },
  {
    id: 'wegovy-pen',
    label: 'NovoCare Wegovy pen',
    detail:
      '$349/mo (0.25–2.4 mg); $399/mo for 7.2 mg. The $199 new-patient intro ended Dec 31, 2026',
    source: GLP1_SOURCES.wegovy,
  },
  {
    id: 'wegovy-pill',
    label: 'NovoCare Wegovy pill',
    detail: '$149 (1.5 mg) / $199 (4 mg) / $299 (9 mg and 25 mg) per month',
    source: GLP1_SOURCES.wegovy,
  },
  {
    id: 'ozempic-pen',
    label: 'NovoCare Ozempic pen',
    detail:
      '$349/mo (0.25/0.5/1 mg); $499/mo for 2 mg. The $199 new-patient intro ended Dec 31, 2026',
    source: GLP1_SOURCES.ozempic,
  },
  {
    id: 'glemway',
    label: 'NovoCare Glemway',
    detail:
      '$149 for the first fill of 0.25/0.25 mg or 0.5/0.5 mg, then $299/mo. Offer listed through Jun 30, 2027',
    source: GLP1_SOURCES.glemway,
  },
];
