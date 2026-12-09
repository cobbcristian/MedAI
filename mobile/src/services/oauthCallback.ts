import * as SecureStore from 'expo-secure-store';

const PENDING_SMART_KEY = 'medai_pending_smart_oauth';
const SMART_PROVIDER_IDS = ['epic', 'greenway'] as const;

export function callbackParams(url: string): { code?: string; state?: string } | null {
  if (!url.includes('records/callback')) return null;
  const query = url.split('?')[1] || '';
  const params: Record<string, string> = {};
  for (const part of query.split('&')) {
    if (!part) continue;
    const [key, value = ''] = part.split('=');
    try {
      params[decodeURIComponent(key)] = decodeURIComponent(value);
    } catch {
      params[key] = value;
    }
  }
  return params;
}

const claimed = new Set<string>();

/** Return the code once. A second delivery of the same callback is ignored. */
export function claimCallback(url: string): { code: string; state: string } | null {
  const params = callbackParams(url);
  if (!params?.code || !params.state) return null;
  const key = `${params.state}\n${params.code}`;
  if (claimed.has(key)) return null;
  claimed.add(key);
  return { code: params.code, state: params.state };
}

export function resetClaimedCallbacks(): void {
  claimed.clear();
}

/** Provider id embedded as `{provider}.{nonce}` in the OAuth state. */
export function providerFromSmartState(state: string): string | null {
  for (const providerId of SMART_PROVIDER_IDS) {
    const prefix = `${providerId}.`;
    if (state.startsWith(prefix) && state.length > prefix.length) return providerId;
  }
  return null;
}

async function readPendingSmart(): Promise<Record<string, string> | null> {
  try {
    const raw = await SecureStore.getItemAsync(PENDING_SMART_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [oauthState, provider] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof provider === 'string' && provider) out[oauthState] = provider;
    }
    return out;
  } catch {
    return null;
  }
}

async function writePendingSmart(map: Record<string, string>): Promise<void> {
  if (Object.keys(map).length === 0) {
    await SecureStore.deleteItemAsync(PENDING_SMART_KEY);
    return;
  }
  await SecureStore.setItemAsync(PENDING_SMART_KEY, JSON.stringify(map));
}

/** Remember which SMART provider started this OAuth state across app relaunches. */
export async function rememberSmartOAuthState(state: string, providerId: string): Promise<void> {
  const map = (await readPendingSmart()) || {};
  map[state] = providerId;
  await writePendingSmart(map);
}

/**
 * Resolve and forget the provider for a callback state.
 * Prefers SecureStore, then the `{provider}.` state prefix. Never guesses Epic.
 */
export async function takeSmartOAuthProvider(state: string): Promise<string | null> {
  const map = await readPendingSmart();
  if (map && map[state]) {
    const providerId = map[state];
    delete map[state];
    await writePendingSmart(map);
    return providerId;
  }
  return providerFromSmartState(state);
}
