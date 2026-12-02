import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  deleteAccountApi,
  getMeApi,
  loginApi,
  refreshSessionApi,
  registerApi,
} from '../services/api';
import { authenticateWithBiometrics, getBiometricCapability } from '../services/biometrics';
import { registerForLabNotificationsAsync, unregisterDevicePushTokenAsync } from '../services/notifications';
import {
  clearActiveSessionOnly,
  clearAllAccountSecrets,
  getFaceIdCredentials,
  getSessionTokens,
  isFaceIdEnabled,
  saveSessionTokens,
  setFaceIdEnrollment,
  StoredUser,
} from '../services/storage';

interface AuthContextValue {
  user: StoredUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  faceIdEnabled: boolean;
  faceIdReadyToUnlock: boolean;
  biometricLabel: string;
  biometricEnrolled: boolean;
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (name: string, email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signInWithFaceId: () => Promise<{ success: boolean; error?: string }>;
  toggleFaceId: (enable: boolean) => Promise<{ success: boolean; error?: string }>;
  signOut: () => Promise<void>;
  deleteAccount: (password?: string) => Promise<{ success: boolean; error?: string }>;
  syncTokensFromWeb: (accessToken: string, refreshToken: string, user: StoredUser) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<StoredUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [faceIdEnabled, setFaceIdEnabled] = useState(false);
  const [faceIdReadyToUnlock, setFaceIdReadyToUnlock] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Face ID');
  const [biometricEnrolled, setBiometricEnrolled] = useState(false);

  const refreshBiometricStatus = useCallback(async () => {
    const [cap, enabled, creds] = await Promise.all([
      getBiometricCapability(),
      isFaceIdEnabled(),
      getFaceIdCredentials(),
    ]);
    setBiometricLabel(cap.label);
    setBiometricEnrolled(cap.enrolled);
    setFaceIdEnabled(enabled);
    setFaceIdReadyToUnlock(Boolean(enabled && cap.enrolled && creds.refreshToken));
  }, []);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        await refreshBiometricStatus();
        const stored = await getSessionTokens();
        if (stored.accessToken) {
          try {
            const me = await getMeApi(stored.accessToken);
            if (!active) return;
            setUser(me.user);
            setAccessToken(stored.accessToken);
            setRefreshToken(stored.refreshToken);
            setLoading(false);
            return;
          } catch {
            if (stored.refreshToken) {
              try {
                const refreshed = await refreshSessionApi(stored.refreshToken);
                const me = await getMeApi(refreshed.accessToken);
                await saveSessionTokens(refreshed.accessToken, refreshed.refreshToken, me.user);
                if (!active) return;
                setUser(me.user);
                setAccessToken(refreshed.accessToken);
                setRefreshToken(refreshed.refreshToken);
                setLoading(false);
                return;
              } catch {
                await clearActiveSessionOnly();
              }
            } else {
              await clearActiveSessionOnly();
            }
          }
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    bootstrap();
    return () => {
      active = false;
    };
  }, [refreshBiometricStatus]);

  const applyAuthenticatedSession = async (
    newAccess: string,
    newRefresh: string,
    newUser: StoredUser,
  ) => {
    await saveSessionTokens(newAccess, newRefresh, newUser);
    setUser(newUser);
    setAccessToken(newAccess);
    setRefreshToken(newRefresh);
    await refreshBiometricStatus();
    registerForLabNotificationsAsync().catch(() => {});
  };

  const signIn = async (email: string, password: string) => {
    try {
      const res = await loginApi(email, password);
      await applyAuthenticatedSession(res.accessToken, res.refreshToken, res.user);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Sign in failed',
      };
    }
  };

  const signUp = async (name: string, email: string, password: string) => {
    try {
      const res = await registerApi(name, email, password);
      await applyAuthenticatedSession(res.accessToken, res.refreshToken, res.user);
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Account creation failed',
      };
    }
  };

  const signInWithFaceId = async () => {
    const creds = await getFaceIdCredentials();
    if (!creds.refreshToken) {
      return {
        success: false,
        error: 'Sign in once with your email and enable Face ID in Account settings first.',
      };
    }

    const bio = await authenticateWithBiometrics(`Sign in to MedAI with ${biometricLabel}`);
    if (!bio.success) {
      return { success: false, error: bio.error };
    }

    try {
      const refreshed = await refreshSessionApi(creds.refreshToken);
      const me = await getMeApi(refreshed.accessToken);
      await setFaceIdEnrollment(true, refreshed.refreshToken, me.user.email);
      await applyAuthenticatedSession(refreshed.accessToken, refreshed.refreshToken, me.user);
      return { success: true };
    } catch {
      await setFaceIdEnrollment(false);
      await refreshBiometricStatus();
      return {
        success: false,
        error: 'Your saved Face ID session expired. Please sign in with email and password.',
      };
    }
  };

  const toggleFaceId = async (enable: boolean) => {
    if (enable) {
      if (!refreshToken || !user) {
        return { success: false, error: 'Sign in first to enable Face ID.' };
      }
      const bio = await authenticateWithBiometrics(`Confirm ${biometricLabel} to enable quick sign-in`);
      if (!bio.success) {
        return { success: false, error: bio.error };
      }
      await setFaceIdEnrollment(true, refreshToken, user.email);
      await refreshBiometricStatus();
      return { success: true };
    }

    await setFaceIdEnrollment(false);
    await refreshBiometricStatus();
    return { success: true };
  };

  const signOut = async () => {
    await unregisterDevicePushTokenAsync();
    await clearActiveSessionOnly();
    setUser(null);
    setAccessToken(null);
    setRefreshToken(null);
    await refreshBiometricStatus();
  };

  const deleteAccount = async (password?: string) => {
    try {
      await deleteAccountApi(password);
      await clearAllAccountSecrets();
      setUser(null);
      setAccessToken(null);
      setRefreshToken(null);
      await refreshBiometricStatus();
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Unable to delete account right now',
      };
    }
  };

  const syncTokensFromWeb = async (
    newAccess: string,
    newRefresh: string,
    newUser: StoredUser,
  ) => {
    await saveSessionTokens(newAccess, newRefresh, newUser);
    setUser(newUser);
    setAccessToken(newAccess);
    setRefreshToken(newRefresh);
    await refreshBiometricStatus();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        refreshToken,
        isAuthenticated: Boolean(user && accessToken),
        loading,
        faceIdEnabled,
        faceIdReadyToUnlock,
        biometricLabel,
        biometricEnrolled,
        signIn,
        signUp,
        signInWithFaceId,
        toggleFaceId,
        signOut,
        deleteAccount,
        syncTokensFromWeb,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
