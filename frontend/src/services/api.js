import axios from 'axios';

const ALLOWED_API_ORIGINS = [
  'https://medai-fl-api.azurewebsites.net',
  'https://medai-production-45a2.up.railway.app',
];

function httpsOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    return url.origin;
  } catch (e) {
    return '';
  }
}

function allowedApiOrigins() {
  const origins = new Set(ALLOWED_API_ORIGINS);
  [process.env.REACT_APP_API_URL, process.env.REACT_APP_AI_BACKEND_URL].forEach((value) => {
    const origin = httpsOrigin(value);
    if (origin) origins.add(origin);
  });
  return origins;
}

function storedNativeApiUrl() {
  try {
    const stored = window.localStorage.getItem('medaiApiUrl');
    const origin = httpsOrigin(stored);
    if (origin && allowedApiOrigins().has(origin)) return origin;
    if (stored) window.localStorage.removeItem('medaiApiUrl');
  } catch (e) {
    // localStorage can be blocked; fall through to the build-time URL.
  }
  return '';
}

// The iOS portal injects the same API the phone already signed in to.
// Use AI backend for medical-records routes; main API for others.
const API_URL = storedNativeApiUrl() || process.env.REACT_APP_API_URL || process.env.REACT_APP_AI_BACKEND_URL || 'https://medai-production-45a2.up.railway.app';
const AI_BACKEND_URL = storedNativeApiUrl() || process.env.REACT_APP_AI_BACKEND_URL || API_URL;

const api = axios.create({
  baseURL: API_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Route /medical-records/*, /api/auth/*, /api/chat/* to backend when URLs differ
api.interceptors.request.use((config) => {
  const useBackend = config.url?.startsWith('/medical-records') || config.url?.startsWith('/analyze') || config.url?.startsWith('/copilot') || config.url?.startsWith('/api/auth') || config.url?.startsWith('/api/chat') || config.url?.startsWith('/api/video') || config.url?.startsWith('/api/security') || config.url?.startsWith('/api/insurance') || config.url?.startsWith('/api/medications') || config.url?.startsWith('/api/ai') || config.url?.startsWith('/api/appointments') || config.url?.startsWith('/api/crisis') || config.url?.startsWith('/api/pilot-metrics') || config.url?.startsWith('/api/leads') || config.url?.startsWith('/api/outreach') || config.url?.startsWith('/api/knowledge') || config.url?.startsWith('/api/wearables') || config.url?.startsWith('/api/caregiver') || config.url?.startsWith('/api/public/family-updates') || config.url?.startsWith('/api/pricing') || config.url?.startsWith('/api/referrals') || config.url?.startsWith('/api/intake') || config.url?.startsWith('/api/pharmacies') || config.url?.startsWith('/api/payments') || config.url?.startsWith('/api/stripe') || config.url?.startsWith('/payments') || config.url?.startsWith('/api/meds') || config.url?.startsWith('/api/journal') || config.url?.startsWith('/api/labs');
  if (useBackend && AI_BACKEND_URL !== API_URL) {
    config.baseURL = AI_BACKEND_URL;
  }
  if (typeof FormData !== 'undefined' && config.data instanceof FormData && config.headers) {
    if (typeof config.headers.delete === 'function') {
      config.headers.delete('Content-Type');
    } else {
      delete config.headers['Content-Type'];
    }
  }
  return config;
});

export function getBackendBaseUrl() {
  return AI_BACKEND_URL;
}

api.interceptors.response.use(
  (response) => response,
  (error) => Promise.reject(error)
);

/** User-friendly error message from API errors */
export function getApiErrorMessage(error) {
  if (!error) return 'Something went wrong. Please try again.';
  const msg = error.response?.data?.message || error.response?.data?.detail;
  if (typeof msg === 'string') return msg;
  if (Array.isArray(msg)) return msg[0]?.msg || msg.join(', ');
  if (error.code === 'ECONNABORTED') return 'Request timed out. Please try again.';
  if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') return 'Unable to reach server. Check your connection.';
  if (error.response?.status === 401) return 'Please log in again.';
  if (error.response?.status === 403) return 'You do not have permission for this action.';
  if (error.response?.status >= 500) return 'Server error. Please try again later.';
  return error.message || 'Something went wrong. Please try again.';
}

export default api;
