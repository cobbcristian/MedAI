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

export function isNotFoundError(err: unknown): boolean {
  if (err instanceof ApiError && err.status === 404) return true;
  if (err instanceof Error && /not\s*found/i.test(err.message)) return true;
  return false;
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

export async function getHealthContextApi(): Promise<{
  success: boolean;
  context: HealthContextPayload | null;
}> {
  return request('/api/wearables/health-context', { method: 'GET' });
}

export async function getHealthKitHistoryApi(): Promise<{
  success: boolean;
  summaries: HealthKitBackendSummary[];
  latest: HealthKitBackendSummary | null;
}> {
  return request('/api/wearables/healthkit?limit=14', { method: 'GET' });
}

export interface DashboardItem {
  id: string;
  label: string;
  unit: string;
  latest: number | null;
  avg_7d: number | null;
  avg_30d: number | null;
  trend: string;
  present: boolean;
  detail?: string | null;
}

export interface DashboardGroup {
  id: string;
  title: string;
  items: DashboardItem[];
}

export interface ConnectionProvider {
  id: string;
  name: string;
  kind: string;
  description: string;
  aggregator?: string | null;
  mode: string;
  configured: boolean;
  credentials_present: boolean;
  connection?: {
    provider: string;
    status: string;
    mode: string;
    updated_at?: string;
    detail?: { sample?: boolean; clinical_summary?: Record<string, string[]> };
  } | null;
}

export interface LabObservation {
  id: string;
  source: string;
  provider: string;
  loinc?: string | null;
  name: string;
  value?: string | null;
  unit?: string | null;
  reference_range?: string | null;
  observed_at?: string | null;
  status?: string | null;
  sample: boolean;
}

function dashboardFromHealthContext(context: HealthContextPayload | null): {
  success: boolean;
  dashboard: { groups: DashboardGroup[] };
} {
  const metrics = Array.isArray(context?.metrics) ? context!.metrics! : [];
  const byId = new Map(metrics.filter((row) => row?.id).map((row) => [row.id, row]));

  const pick = (
    id: string,
    label: string,
    unit: string,
  ): DashboardItem => {
    const row = byId.get(id);
    const latest = typeof row?.latest === 'number' ? row.latest : null;
    const avg7 = typeof row?.avg_7d === 'number' ? row.avg_7d : null;
    const avg30 = typeof row?.avg_30d === 'number' ? row.avg_30d : null;
    const present = latest != null || avg7 != null || avg30 != null;
    return {
      id,
      label,
      unit: row?.unit || unit,
      latest,
      avg_7d: avg7,
      avg_30d: avg30,
      trend: row?.trend || 'unknown',
      present,
      detail: present ? null : 'No reading synced yet',
    };
  };

  return {
    success: true,
    dashboard: {
      groups: [
        {
          id: 'body',
          title: 'Body · Hume scale',
          items: [
            pick('HKQuantityTypeIdentifierBodyMass', 'Weight', 'kg'),
            pick('HKQuantityTypeIdentifierBodyFatPercentage', 'Body fat', '%'),
            pick('HKQuantityTypeIdentifierLeanBodyMass', 'Lean mass', 'kg'),
            pick('HKQuantityTypeIdentifierBodyMassIndex', 'BMI', ''),
          ],
        },
        {
          id: 'activity',
          title: 'Activity and vitals',
          items: [
            pick('HKQuantityTypeIdentifierStepCount', 'Steps', 'count'),
            pick('HKQuantityTypeIdentifierHeartRate', 'Heart rate', 'bpm'),
            pick('HKQuantityTypeIdentifierRestingHeartRate', 'Resting heart rate', 'bpm'),
            pick('HKQuantityTypeIdentifierActiveEnergyBurned', 'Active energy', 'kcal'),
          ],
        },
      ],
    },
  };
}

export async function getHealthDashboardApi(): Promise<{
  success: boolean;
  dashboard: { groups: DashboardGroup[] };
}> {
  try {
    return await request('/api/wearables/health-dashboard', { method: 'GET' });
  } catch (err) {
    // Live Azure still serves health-context but not health-dashboard yet.
    if (!isNotFoundError(err)) throw err;
    const fallback = await getHealthContextApi();
    return dashboardFromHealthContext(fallback.context);
  }
}

export async function getConnectionsApi(): Promise<{ success: boolean; providers: ConnectionProvider[] }> {
  return request('/api/connections', { method: 'GET' });
}

export async function startConnectionApi(provider: string): Promise<{
  success: boolean;
  provider: string;
  status: string;
  configured?: boolean;
  message?: string;
  authorize_url?: string;
  link_url?: string;
  state?: string;
  opens?: string;
}> {
  return request(`/api/connections/${encodeURIComponent(provider)}/start`, { method: 'POST' });
}

export async function completeConnectionApi(
  provider: string,
  code: string,
  state: string,
): Promise<{ success: boolean; status: string; message?: string; observation_count?: number }> {
  return request(`/api/connections/${encodeURIComponent(provider)}/complete`, {
    method: 'POST',
    body: JSON.stringify({ code, state }),
  });
}

export async function syncConnectionApi(provider: string): Promise<{
  success: boolean;
  status: string;
  message?: string;
  sample?: boolean;
  observations?: LabObservation[];
}> {
  return request(`/api/connections/${encodeURIComponent(provider)}/sync`, { method: 'POST' });
}

export async function disconnectConnectionApi(provider: string): Promise<{ success: boolean; status: string }> {
  return request(`/api/connections/${encodeURIComponent(provider)}`, { method: 'DELETE' });
}

export async function getLabObservationsApi(): Promise<{
  success: boolean;
  observations: LabObservation[];
  disclaimer: string;
}> {
  return request('/api/labs/observations', { method: 'GET' });
}

export async function syncHealthContextApi(
  context: HealthContextPayload,
): Promise<{ success: boolean; stored: boolean }> {
  return request('/api/wearables/health-context', {
    method: 'POST',
    body: JSON.stringify(context),
  });
}
