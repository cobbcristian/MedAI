export const SITE_ORIGIN = 'https://medai-rho.vercel.app';

export const DEFAULT_DESCRIPTION =
  'No-membership online prescriptions for GLP-1, hair loss, ED, and acne in Florida. $49 visits, $39 refills, and you pay the pharmacy directly.';

const STATIC_ROUTES = {
  '/': {
    title: 'MedAI — Florida online prescriptions, no membership',
    description: DEFAULT_DESCRIPTION,
  },
  '/memberships': {
    title: 'Pricing — MedAI Florida async Rx',
    description:
      'Transparent MedAI pricing: $0 membership, $49 async visits, $39 refills, $69 multi-med bundles. Pay the pharmacy cash price directly.',
  },
  '/privacy': {
    title: 'Privacy notice — MedAI',
    description: 'How MedAI handles personal and health information for Florida async prescription visits.',
  },
  '/terms': {
    title: 'Terms of use — MedAI',
    description: 'Terms for using MedAI Florida async prescription visits, cash-pay routing, and optional Pass features.',
  },
  '/intake/glp1': {
    title: 'GLP-1 visit — MedAI Florida',
    description:
      'Start a $49 Florida async GLP-1 visit. If prescribed, route branded self-pay options such as LillyDirect or NovoCare and pay the pharmacy directly.',
  },
  '/intake/hair': {
    title: 'Hair loss visit — MedAI Florida',
    description: 'Start a $49 Florida async hair-loss visit for finasteride or minoxidil. No membership required.',
  },
  '/intake/ed': {
    title: 'ED visit — MedAI Florida',
    description: 'Start a $49 Florida async ED visit for tadalafil or sildenafil. No membership required.',
  },
  '/intake/acne': {
    title: 'Acne visit — MedAI Florida',
    description: 'Start a $49 Florida async acne visit for tretinoin. No membership required.',
  },
  '/intake/refill': {
    title: '90-day refill — MedAI Florida',
    description: 'Request a $39 Florida async refill for an existing prescription. No membership required.',
  },
  '/intake/multi-med': {
    title: 'Multi-medication visit — MedAI Florida',
    description: 'Start a $69 Florida async visit covering multiple medications. No membership required.',
  },
  '/meds': {
    title: 'Medication prices — MedAI',
    description:
      'Compare cash pharmacy prices including shipping with insurance formulary details. Coverage is never guaranteed.',
  },
};

const ROUTE_ALIASES = {
  '/intake/hair_loss': '/intake/hair',
  '/intake/multi_med': '/intake/multi-med',
};

const COMPARE_META = {
  hims: {
    title: 'MedAI vs Hims — Florida GLP-1 comparison',
    description:
      'Compare MedAI no-membership visits with Hims Care+ Weight Loss. Last reviewed Dec 2026. Confirm current competitor terms on Hims.',
  },
  ro: {
    title: 'MedAI vs Ro Body — Florida GLP-1 comparison',
    description:
      'Compare MedAI no-membership visits with the Ro Body membership. Last reviewed Dec 2026. Confirm current competitor terms on Ro.',
  },
  callondoc: {
    title: 'MedAI vs CallOnDoc — Florida async Rx comparison',
    description:
      'Compare MedAI $49 visits with CallOnDoc published visit pricing. Last reviewed Dec 2026.',
  },
  telyrx: {
    title: 'MedAI vs TelyRx — Florida async Rx comparison',
    description:
      'Compare MedAI Florida async Rx with TelyRx. Last reviewed Dec 2026. Confirm current TelyRx fees on their site.',
  },
};

function normalizePath(pathname) {
  if (!pathname) return '/';
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export function seoForPath(pathname) {
  const path = normalizePath(pathname);
  const canonicalPath = ROUTE_ALIASES[path] || path;
  if (STATIC_ROUTES[canonicalPath]) {
    return {
      ...STATIC_ROUTES[canonicalPath],
      canonical: `${SITE_ORIGIN}${canonicalPath === '/' ? '/' : canonicalPath}`,
      indexable: !ROUTE_ALIASES[path],
    };
  }

  const compareMatch = path.match(/^\/compare\/([a-z0-9-]+)$/);
  if (compareMatch && COMPARE_META[compareMatch[1]]) {
    return {
      ...COMPARE_META[compareMatch[1]],
      canonical: `${SITE_ORIGIN}${path}`,
      indexable: true,
    };
  }

  return {
    title: 'MedAI — Florida online prescriptions',
    description: DEFAULT_DESCRIPTION,
    canonical: `${SITE_ORIGIN}${path === '/' ? '/' : path}`,
    indexable: false,
  };
}

export const PUBLIC_SITEMAP_PATHS = [
  '/',
  '/memberships',
  '/privacy',
  '/terms',
  '/intake/glp1',
  '/intake/hair',
  '/intake/ed',
  '/intake/acne',
  '/intake/refill',
  '/meds',
  '/compare/hims',
  '/compare/ro',
  '/compare/callondoc',
  '/compare/telyrx',
];
