import * as SecureStore from 'expo-secure-store';

const KEYS = {
  ACCESS_TOKEN: 'medai_access_token',
  REFRESH_TOKEN: 'medai_refresh_token',
  USER_JSON: 'medai_user_json',
  FACE_ID_ENABLED: 'medai_faceid_enabled',
  FACE_ID_REFRESH_TOKEN: 'medai_faceid_refresh_token',
  FACE_ID_EMAIL: 'medai_faceid_email',
  EXPO_PUSH_TOKEN: 'medai_expo_push_token',
  HEALTHKIT_CACHE: 'medai_healthkit_cache',
} as const;

export interface StoredUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export async function saveSessionTokens(
  accessToken: string,
  refreshToken: string,
  user: StoredUser,
): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(KEYS.ACCESS_TOKEN, accessToken),
    SecureStore.setItemAsync(KEYS.REFRESH_TOKEN, refreshToken),
    SecureStore.setItemAsync(KEYS.USER_JSON, JSON.stringify(user)),
  ]);
  const faceIdEnabled = await isFaceIdEnabled();
  if (faceIdEnabled) {
    await SecureStore.setItemAsync(KEYS.FACE_ID_REFRESH_TOKEN, refreshToken);
    await SecureStore.setItemAsync(KEYS.FACE_ID_EMAIL, user.email);
  }
}

export async function getSessionTokens(): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
  user: StoredUser | null;
}> {
  const [accessToken, refreshToken, userJson] = await Promise.all([
    SecureStore.getItemAsync(KEYS.ACCESS_TOKEN),
    SecureStore.getItemAsync(KEYS.REFRESH_TOKEN),
    SecureStore.getItemAsync(KEYS.USER_JSON),
  ]);
  let user: StoredUser | null = null;
  if (userJson) {
    try {
      user = JSON.parse(userJson) as StoredUser;
    } catch {
      user = null;
    }
  }
  return { accessToken, refreshToken, user };
}

export async function clearActiveSessionOnly(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEYS.ACCESS_TOKEN),
    SecureStore.deleteItemAsync(KEYS.REFRESH_TOKEN),
    SecureStore.deleteItemAsync(KEYS.USER_JSON),
  ]);
}

export async function clearAllAccountSecrets(): Promise<void> {
  await Promise.all(Object.values(KEYS).map((k) => SecureStore.deleteItemAsync(k)));
}

export async function isFaceIdEnabled(): Promise<boolean> {
  const val = await SecureStore.getItemAsync(KEYS.FACE_ID_ENABLED);
  return val === 'true';
}

export async function setFaceIdEnrollment(
  enabled: boolean,
  refreshToken?: string | null,
  email?: string | null,
): Promise<void> {
  await SecureStore.setItemAsync(KEYS.FACE_ID_ENABLED, enabled ? 'true' : 'false');
  if (enabled && refreshToken) {
    await SecureStore.setItemAsync(KEYS.FACE_ID_REFRESH_TOKEN, refreshToken);
    if (email) {
      await SecureStore.setItemAsync(KEYS.FACE_ID_EMAIL, email);
    }
  } else if (!enabled) {
    await SecureStore.deleteItemAsync(KEYS.FACE_ID_REFRESH_TOKEN);
    await SecureStore.deleteItemAsync(KEYS.FACE_ID_EMAIL);
  }
}

export async function getFaceIdCredentials(): Promise<{
  refreshToken: string | null;
  email: string | null;
}> {
  const [refreshToken, email] = await Promise.all([
    SecureStore.getItemAsync(KEYS.FACE_ID_REFRESH_TOKEN),
    SecureStore.getItemAsync(KEYS.FACE_ID_EMAIL),
  ]);
  return { refreshToken, email };
}

export async function saveExpoPushToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.EXPO_PUSH_TOKEN, token);
}

export async function getStoredExpoPushToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.EXPO_PUSH_TOKEN);
}

export async function saveHealthKitCache(jsonStr: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.HEALTHKIT_CACHE, jsonStr);
}

export async function getHealthKitCache(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.HEALTHKIT_CACHE);
}
