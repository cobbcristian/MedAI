import { Platform } from 'react-native';
import { requireNativeModule } from 'expo-modules-core';

export interface HealthAuthSkip {
  id: string;
  reason: string;
}

export interface HealthAuthResult {
  granted: boolean;
  requested: string[];
  skipped: HealthAuthSkip[];
  error?: string;
}

interface MedaiHealthAuthNative {
  requestReadAccess(identifiers: string[]): Promise<string>;
}

function nativeModule(): MedaiHealthAuthNative | null {
  if (Platform.OS !== 'ios') return null;
  try {
    return requireNativeModule<MedaiHealthAuthNative>('MedaiHealthAuth');
  } catch {
    return null;
  }
}

export function isCombinedHealthAuthAvailable(): boolean {
  return nativeModule() != null;
}

/**
 * One read-only HealthKit authorization request.
 * The native side drops identifiers this iOS version cannot construct, and
 * catches the authorization exception current iOS can raise.
 */
export async function requestCombinedReadAccess(identifiers: string[]): Promise<HealthAuthResult> {
  const native = nativeModule();
  if (!native) {
    return {
      granted: false,
      requested: [],
      skipped: identifiers.map((id) => ({ id, reason: 'combined_auth_module_unavailable' })),
      error: 'combined_auth_module_unavailable',
    };
  }
  const raw = await native.requestReadAccess(identifiers);
  const parsed = JSON.parse(raw) as HealthAuthResult;
  return {
    granted: Boolean(parsed.granted),
    requested: Array.isArray(parsed.requested) ? parsed.requested : [],
    skipped: Array.isArray(parsed.skipped) ? parsed.skipped : [],
    error: typeof parsed.error === 'string' ? parsed.error : undefined,
  };
}
