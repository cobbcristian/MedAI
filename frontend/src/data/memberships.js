/** MedAI Florida Zero-Membership Async Rx Router — transparent cash-pay pricing */

export const MEMBERSHIP_TIER_IDS = ['free', 'pass'];

const TIER_NAMES = {
  free: 'Zero Membership',
  pass: 'MedAI Pass',
};

export function resolveActiveTier(user) {
  if (!user || typeof user !== 'object') return null;
  const raw = String(user.membershipTier || user.membership_tier || '').toLowerCase();
  if (MEMBERSHIP_TIER_IDS.includes(raw)) return raw;
  return 'free';
}

export function tierDisplayName(id) {
  return TIER_NAMES[id] || TIER_NAMES.free;
}

export function tierRank(id) {
  const index = MEMBERSHIP_TIER_IDS.indexOf(id);
  return index === -1 ? 0 : index;
}

export const ASYNC_RX_PRICING = {
  glp1: {
    id: 'glp1',
    name: 'GLP-1 Weight Loss',
    price: 49,
    priceCents: 4900,
    description: 'Branded Self-Pay GLP-1 async visit (LillyDirect Zepbound, NovoCare Wegovy)',
    medications: ['Semaglutide', 'Tirzepatide'],
  },
  hair_loss: {
    id: 'hair_loss',
    name: 'Hair Loss',
    price: 49,
    priceCents: 4900,
    description: 'Finasteride or Minoxidil async visit',
    medications: ['Finasteride', 'Minoxidil'],
  },
  ed: {
    id: 'ed',
    name: 'Erectile Dysfunction',
    price: 49,
    priceCents: 4900,
    description: 'Tadalafil or Sildenafil async visit',
    medications: ['Tadalafil', 'Sildenafil'],
  },
  acne: {
    id: 'acne',
    name: 'Acne Treatment',
    price: 49,
    priceCents: 4900,
    description: 'Tretinoin async visit',
    medications: ['Tretinoin'],
  },
  refill: {
    id: 'refill',
    name: '90-Day Maintenance Refill',
    price: 39,
    priceCents: 3900,
    description: 'Simple refill for existing prescriptions',
    medications: [],
  },
  multi_med: {
    id: 'multi_med',
    name: 'Multi-Medication Bundle',
    price: 69,
    priceCents: 6900,
    description: 'Bundle multiple medications in one visit',
    medications: [],
  },
};

export const CASH_PHARMACIES = [
  { id: 'costplus', name: 'Cost Plus Drugs', description: "Mark Cuban's transparent pharmacy pricing" },
  { id: 'amazon', name: 'Amazon Pharmacy / RxPass', description: '$5/month for eligible generics' },
  { id: 'healthwarehouse', name: 'HealthWarehouse', description: 'Licensed, low-cost online pharmacy' },
  { id: 'lillydirect', name: 'LillyDirect Zepbound', description: 'Direct from Lilly for branded GLP-1 vials' },
  { id: 'novocare', name: 'NovoCare Wegovy', description: 'Novo Nordisk patient savings program' },
  { id: 'local', name: 'Local Florida Pharmacy', description: 'Your preferred local pharmacy' },
];

export const MEDAI_PASS = {
  id: 'pass',
  name: 'MedAI Pass',
  price: 9,
  priceCents: 900,
  interval: 'month',
  priceLabel: '$9',
  periodLabel: '/ month',
  cancelPolicy: '1-click cancel anytime',
  description: 'Optional AI-powered health insights and care coordination.',
  features: [
    'AI lab interpretation',
    'Apple Health & Hume scale sync',
    'Refill reminders',
    'Caregiver sharing',
    'Priority support',
  ],
};

export const MEMBERSHIP_TIERS = [
  {
    id: 'free',
    name: 'Zero Membership',
    price: 0,
    interval: 'month',
    priceLabel: '$0',
    periodLabel: '/ month required',
    priceCents: 0,
    description: 'Pay only when you need care. No subscription, no hidden fees.',
    features: [
      '$49 async Rx visits (GLP-1, Hair, ED, Acne)',
      '$39 simple 90-day refills',
      '$69 multi-medication bundle',
      'Routed to ultra-low-cost cash pharmacies',
      'Pick-your-own preventive labs',
    ],
    cta: 'Start Now',
    highlighted: true,
  },
  {
    id: 'pass',
    name: 'MedAI Pass',
    price: 9,
    interval: 'month',
    priceLabel: '$9',
    periodLabel: '/ month',
    priceCents: 900,
    description: 'Optional add-on for AI insights, sync, and reminders. 1-click cancel anytime.',
    features: [
      'AI lab interpretation',
      'Apple Health & Hume scale sync',
      'Refill reminders',
      'Caregiver sharing',
      'Priority support',
    ],
    cta: 'Add MedAI Pass',
    highlighted: false,
  },
];

export const SERVICES = [
  {
    id: 'glp1',
    path: '/intake/glp1',
    title: 'GLP-1 Weight Loss',
    tagline: 'Branded self-pay',
    summary: 'LillyDirect Zepbound vials, NovoCare Wegovy. $49 async visit, routed to the lowest-cost pharmacy.',
    cta: 'Start GLP-1 visit',
    price: 49,
  },
  {
    id: 'hair',
    path: '/intake/hair',
    title: 'Hair Loss',
    tagline: 'Finasteride & Minoxidil',
    summary: 'Prescription hair loss treatments. $49 async visit with Cost Plus or Amazon Pharmacy routing.',
    cta: 'Start hair loss visit',
    price: 49,
  },
  {
    id: 'ed',
    path: '/intake/ed',
    title: 'Erectile Dysfunction',
    tagline: 'Tadalafil & Sildenafil',
    summary: 'Generic ED medications at transparent prices. $49 async visit.',
    cta: 'Start ED visit',
    price: 49,
  },
  {
    id: 'acne',
    path: '/intake/acne',
    title: 'Acne Treatment',
    tagline: 'Tretinoin',
    summary: 'Prescription retinoid for acne. $49 async visit.',
    cta: 'Start acne visit',
    price: 49,
  },
  {
    id: 'refill',
    path: '/intake/refill',
    title: '90-Day Refill',
    tagline: 'Maintenance prescriptions',
    summary: 'Simple refill for existing prescriptions. $39 async visit.',
    cta: 'Request refill',
    price: 39,
  },
  {
    id: 'labs',
    path: '/services/diagnostics',
    title: 'Preventive Labs',
    tagline: 'Pick your own',
    summary: 'Unbundled preventive labs. No membership required. Order what you need.',
    cta: 'View labs',
    price: null,
  },
];

export const COMPETITOR_PRICING = {
  hims: {
    name: 'Hims',
    monthlyMembership: 149,
    glp1Monthly: 0,
    glp1Note: 'Medication billed separately; Care+ required ($39 first month, then $149/mo). Published price as of Dec 2026.',
    visitFee: 0,
    annualMembership: 1678,
  },
  ro: {
    name: 'Ro Body',
    monthlyMembership: 149,
    glp1Monthly: 0,
    glp1Note: 'Medication billed separately; membership $39 first month, then $149/mo monthly plan. Published price as of Dec 2026.',
    visitFee: 0,
    annualMembership: 1678,
  },
  callondoc: {
    name: 'CallOnDoc',
    monthlyMembership: 0,
    glp1Monthly: 0,
    visitFee: 75,
    glp1Note: '$75 branded GLP-1 visit + pharmacy cost. Published price as of Dec 2026.',
    annualMembership: 0,
  },
  medai: {
    name: 'MedAI',
    monthlyMembership: 0,
    glp1Monthly: 0,
    visitFee: 49,
    glp1Note: '$49 visit / $39 refill + cash pharmacy cost',
    annualMembership: 0,
  },
};

export const BRAND = {
  name: 'MedAI',
  tagline: '$0 membership. $49 visits. Cash pharmacy pricing.',
  subtitle: 'Florida-licensed async Rx routed to Cost Plus Drugs, Amazon Pharmacy, LillyDirect, and more.',
  heroLine: 'Skip the subscription. Pay only when you need care.',
  position: 'FLORIDA ZERO-MEMBERSHIP RX PLATFORM',
};
