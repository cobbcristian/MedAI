/** MedAI consumer membership tiers — Function / Hims / Prenuvo-style packaging */

export const MEMBERSHIP_TIER_IDS = ['free', 'basic', 'plus', 'complete', 'premier'];

const TIER_NAMES = {
  free: 'MedAI Free',
  basic: 'MedAI Basic',
  plus: 'MedAI Plus',
  complete: 'MedAI Complete',
  premier: 'MedAI Premier',
};

/** Signed-in members without a paid tier are on Free. Unknown values fall back there too. */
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

export const MEMBERSHIP_TIERS = [
  {
    id: 'free',
    name: 'MedAI Free',
    price: 0,
    interval: 'month',
    priceLabel: '$0',
    periodLabel: '/ month',
    priceCents: 0,
    description: 'The default plan. Apple Health, a simple overview, and starter questions.',
    features: [
      'Apple Health and Hume scale sync',
      'Basic Health Hub overview',
      'Starter AI wellness Q&A',
    ],
    cta: 'Start Free',
    highlighted: false,
  },
  {
    id: 'basic',
    name: 'MedAI Basic',
    price: 19,
    interval: 'month',
    priceLabel: '$19',
    periodLabel: '/ month',
    priceCents: 1900,
    description: 'Your health dashboard and AI assistant — always on.',
    features: [
      'Health dashboard',
      'MedAI Health Assistant',
      'Medical record uploads',
      'Wearable integration',
      'Long-term health tracking',
    ],
    cta: 'Start Basic',
    highlighted: false,
  },
  {
    id: 'plus',
    name: 'MedAI Plus',
    price: 399,
    interval: 'year',
    priceLabel: '$399',
    periodLabel: '/ year',
    priceCents: 39900,
    description: 'Defined bloodwork package with clinician-reviewed results.',
    features: [
      'Everything in Basic',
      'Defined bloodwork package',
      'Clinician-reviewed results',
      'Follow-up testing as specified',
      'Priority messaging',
    ],
    cta: 'Choose Plus',
    highlighted: true,
  },
  {
    id: 'complete',
    name: 'MedAI Complete',
    price: 799,
    interval: 'year',
    priceLabel: '$799',
    periodLabel: '/ year',
    priceCents: 79900,
    description: 'Expanded diagnostics and scheduled clinician consultations.',
    features: [
      'Everything in Plus',
      'Expanded diagnostics',
      'Scheduled clinician consultations',
      'Ongoing preventive health management',
      'Men’s & Women’s care pathways',
    ],
    cta: 'Choose Complete',
    highlighted: false,
  },
  {
    id: 'premier',
    name: 'MedAI Premier',
    price: 1999,
    interval: 'year',
    priceLabel: '$1,999',
    periodLabel: '/ year',
    priceCents: 199900,
    description: 'Comprehensive diagnostics plus imaging benefit where appropriate.',
    features: [
      'Everything in Complete',
      'Comprehensive diagnostics',
      'Additional consultations',
      'Imaging benefit when clinically appropriate',
      'Concierge care coordination',
    ],
    cta: 'Choose Premier',
    highlighted: false,
  },
];

export const SERVICES = [
  {
    id: 'diagnostics',
    path: '/services/diagnostics',
    title: 'MedAI Diagnostics',
    tagline: 'Function Health model',
    summary: 'Cholesterol, thyroid, liver, kidney, hormones, vitamins, metabolic health, and longitudinal bloodwork tracking.',
    cta: 'Explore bloodwork',
  },
  {
    id: 'imaging',
    path: '/services/imaging',
    title: 'MedAI Imaging',
    tagline: 'Prenuvo model',
    summary: 'MRI booking, radiologist-reviewed reports, body composition, targeted imaging, and historical scan comparisons.',
    cta: 'Explore scans',
  },
  {
    id: 'men',
    path: '/services/men',
    title: 'MedAI Men',
    tagline: 'Personalized clinical care',
    summary: 'Hair loss, erectile dysfunction, testosterone evaluation, weight management, skin care, and metabolic health.',
    cta: 'View men’s health',
  },
  {
    id: 'women',
    path: '/services/women',
    title: 'MedAI Women',
    tagline: 'Personalized clinical care',
    summary: 'Hormonal health, menopause, hair loss, skin care, weight management, and sexual health.',
    cta: 'View women’s health',
  },
  {
    id: 'longevity',
    path: '/services/longevity',
    title: 'MedAI Longevity',
    tagline: 'Wearables & trends',
    summary: 'Apple Health, Oura, Garmin, Fitbit, sleep, exercise, nutrition, and clinician-reviewed wellness plans.',
    cta: 'Explore longevity',
  },
];

export const BRAND = {
  name: 'MedAI',
  tagline: 'Know more. Live better. Stay ahead.',
  subtitle: 'Bloodwork. Medical imaging. Personalized treatments. AI-powered health insights.',
  heroLine: 'Your entire health journey. One platform.',
  position: 'YOUR PERSONAL HEALTH PLATFORM',
};
