export const CAREGIVER_PORTAL_PATH = '/caregiver';

export const PORTAL_SECTIONS = [
  { label: 'Health Hub', path: '/patient-dashboard' },
  { label: 'Caregiver', path: CAREGIVER_PORTAL_PATH },
  { label: 'Diagnostics', path: '/services/diagnostics' },
  { label: 'Imaging', path: '/services/imaging' },
  { label: 'Longevity', path: '/services/longevity' },
  { label: 'Memberships', path: '/memberships' },
] as const;
