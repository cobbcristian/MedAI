import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;

export const ENV = {
  API_URL:
    (process.env.EXPO_PUBLIC_API_URL || extra.apiUrl || 'https://medai-fl-api.azurewebsites.net').replace(/\/$/, ''),
  WEB_URL:
    (process.env.EXPO_PUBLIC_WEB_URL || extra.webUrl || 'https://medai-rho.vercel.app').replace(/\/$/, ''),
  REGION: extra.region || 'Florida',
};

export const COLORS = {
  primary: '#0F3D38',
  primaryDark: '#0F1C1A',
  primaryLight: '#1A5C54',
  mint: '#D7EFE6',
  sun: '#F4C95D',
  bg: '#F4F7F6',
  cream: '#FBF8F2',
  card: '#FFFFFF',
  ink: '#10201D',
  muted: '#5A6B66',
  border: '#DCE4E1',
  danger: '#B3341D',
  dangerBg: '#FCEEEB',
  success: '#14574D',
};

export const NON_MEDICAL_DISCLAIMER =
  'MedAI provides educational wellness tracking only and does not diagnose, treat, cure, or prevent any disease. Consult a licensed healthcare professional for clinical advice. For medical emergencies, call 911.';
