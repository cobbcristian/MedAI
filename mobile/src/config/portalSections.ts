export const CAREGIVER_PORTAL_PATH = '/caregiver';

export const PORTAL_SECTIONS = [
  { label: 'Health Hub', path: '/patient-dashboard' },
  { label: 'Caregiver', path: CAREGIVER_PORTAL_PATH },
  { label: 'Diagnostics', path: '/services/diagnostics' },
  { label: 'Imaging', path: '/services/imaging' },
  { label: 'Longevity', path: '/services/longevity' },
  { label: 'Memberships', path: '/memberships' },
  { label: 'Medication prices', path: '/meds' },
  { label: 'My medications', path: '/journal' },
  { label: 'Lab results', path: '/labs' },
] as const;
