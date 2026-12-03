import { ENV } from '../config/env';
import type { HealthContextPayload } from './healthTypes';
import {
  getSessionTokens,
  saveSessionTokens,
  StoredUser,
} from './storage';

export interface AuthResponse {
  user: StoredUser;
  accessToken: string;
  refreshToken: string;
}

export interface LabBiomarker {
  name: string;
  value?: string;
  unit?: string;
  reference_range?: string;
  status: string;
  educational_note?: string;
}

export interface LabResultPanel {
  id: string;
  panel_name: string;
  status: string;
  collected_at?: string | null;
  reviewed_at?: string | null;
  clinician_name?: string | null;
  summary_note?: string | null;
  biomarkers: LabBiomarker[];
  created_at: string;
}

export interface HealthKitBackendSummary {
  recorded_date: string;
  steps?: number | null;
  heart_rate_avg?: number | null;
  heart_rate_resting?: number | null;
  sleep_hours?: number | null;
  source?: string;
  synced_at?: string;
}

export interface NotificationPrefs {
  lab_alerts_enabled: boolean;
  registered_devices: number;
  updated_at?: string | null;
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean; retryRefresh?: boolean } = {},
): Promise<T> {
  const { auth = true, retryRefresh = true, headers: extraHeaders, ...rest } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extraHeaders as Record<string, string> | undefined),
  };

  if (auth && !headers.Authorization) {
    const { accessToken } = await getSessionTokens();
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
  }

  const res = await fetch(`${ENV.API_URL}${path}`, {
    ...rest,
    headers,
  });

  if (res.status === 401 && auth && retryRefresh) {
    const { refreshToken, user } = await getSessionTokens();
    if (refreshToken && user) {
      try {
        const refreshed = await refreshSessionApi(refreshToken);
        await saveSessionTokens(refreshed.accessToken, refreshed.refreshToken, user);
        return request<T>(path, { ...options, retryRefresh: false });
      } catch {
        // fall through to throw 401
      }
    }
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = { message: text };
    }
  }

  if (!res.ok) {
    const detail =
      (typeof json.detail === 'string' && json.detail) ||
      (typeof json.message === 'string' && json.message) ||
      `Request failed (${res.status})`;
    throw new ApiError(detail, res.status);
  }

  return json as T;
}

export async function loginApi(email: string, password: string): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
}

export async function registerApi(
  name: string,
  email: string,
  password: string,
): Promise<AuthResponse> {
  return request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
    }),
  });
}

export async function getMeApi(accessToken?: string): Promise<{ user: StoredUser }> {
  return request<{ user: StoredUser }>('/api/auth/me', {
    method: 'GET',
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
}

export async function refreshSessionApi(
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  return request<{ accessToken: string; refreshToken: string }>('/api/auth/refresh', {
    method: 'POST',
    auth: false,
    retryRefresh: false,
    body: JSON.stringify({ refreshToken }),
  });
}

export async function deleteAccountApi(password?: string): Promise<{ success: boolean; deleted: boolean; message: string }> {
  return request<{ success: boolean; deleted: boolean; message: string }>('/api/auth/account', {
    method: 'DELETE',
    body: JSON.stringify(password ? { confirm: true, password } : { confirm: true }),
  });
}

export async function registerPushTokenApi(
  expoPushToken: string,
  deviceName?: string,
  labAlertsEnabled = true,
): Promise<{ success: boolean; registered: boolean }> {
  return request('/api/notifications/register-token', {
    method: 'POST',
    body: JSON.stringify({
      expo_push_token: expoPushToken,
      platform: 'ios',
      device_name: deviceName,
      lab_alerts_enabled: labAlertsEnabled,
    }),
  });
}

export async function unregisterPushTokenApi(expoPushToken?: string): Promise<{ success: boolean }> {
  const qs = expoPushToken ? `?expo_push_token=${encodeURIComponent(expoPushToken)}` : '';
  return request(`/api/notifications/register-token${qs}`, {
    method: 'DELETE',
  });
}

export async function getNotificationPrefsApi(): Promise<{ success: boolean; preferences: NotificationPrefs }> {
  return request('/api/notifications/preferences', { method: 'GET' });
}

export async function updateNotificationPrefsApi(
  labAlertsEnabled: boolean,
): Promise<{ success: boolean; preferences: NotificationPrefs }> {
  return request('/api/notifications/preferences', {
    method: 'PUT',
    body: JSON.stringify({ lab_alerts_enabled: labAlertsEnabled }),
  });
}

export async function triggerLabReadyNotificationApi(
  panelName = 'Preventive Biomarker Panel',
  createSampleIfEmpty = false,
): Promise<{ success: boolean; panel_id?: string; delivery?: { attempted: number; sent: number; skipped_reason?: string } }> {
  return request('/api/notifications/lab-ready', {
    method: 'POST',
    body: JSON.stringify({
      panel_name: panelName,
      create_sample_if_empty: createSampleIfEmpty,
    }),
  });
}

export async function getLabResultsApi(): Promise<{
  success: boolean;
  results: LabResultPanel[];
  disclaimer: string;
}> {
  return request('/api/labs/results', { method: 'GET' });
}

export async function syncHealthKitApi(payload: {
  recorded_date: string;
  steps?: number | null;
  heart_rate_avg?: number | null;
  heart_rate_resting?: number | null;
  sleep_hours?: number | null;
}): Promise<{ success: boolean; synced: boolean; summary: HealthKitBackendSummary }> {
  return request('/api/wearables/healthkit', {
    method: 'POST',
    body: JSON.stringify({ ...payload, source: 'apple_healthkit' }),
  });
}

export async function getHealthKitHistoryApi(): Promise<{
  success: boolean;
  summaries: HealthKitBackendSummary[];
  latest: HealthKitBackendSummary | null;
}> {
  return request('/api/wearables/healthkit?limit=14', { method: 'GET' });
}

export async function syncHealthContextApi(
  context: HealthContextPayload,
): Promise<{ success: boolean; stored: boolean }> {
  return request('/api/wearables/health-context', {
    method: 'POST',
    body: JSON.stringify(context),
  });
}
