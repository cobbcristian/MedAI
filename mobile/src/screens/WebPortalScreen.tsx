import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, ENV } from '../config/env';
import { useAuth } from '../context/AuthContext';

const PORTAL_SECTIONS = [
  { label: 'Health Hub', path: '/patient-dashboard' },
  { label: 'Diagnostics', path: '/services/diagnostics' },
  { label: 'Imaging', path: '/services/imaging' },
  { label: 'Longevity', path: '/services/longevity' },
  { label: 'Appointments', path: '/appointments' },
  { label: 'Chat', path: '/chat' },
  { label: 'Memberships', path: '/memberships' },
];

export const WebPortalScreen: React.FC = () => {
  const route = useRoute<any>();
  const { user, accessToken, refreshToken, loading: authLoading, signOut, syncTokensFromWeb } = useAuth();
  const webRef = useRef<WebView<Record<string, unknown>>>(null);
  const lastUrlRef = useRef<string>('');

  const initialPath = route.params?.initialPath || '/patient-dashboard';
  // highlightPath tracks chips; sourcePath drives WebView URI/key only on intentional loads.
  const [highlightPath, setHighlightPath] = useState<string>(initialPath);
  const [sourcePath, setSourcePath] = useState<string>(initialPath);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const portalOrigin = useMemo(() => {
    try {
      return new URL(ENV.WEB_URL).origin;
    } catch {
      return ENV.WEB_URL;
    }
  }, []);

  const isPortalUrl = (url?: string) => {
    if (!url) return false;
    try {
      return new URL(url).origin === portalOrigin;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (route.params?.initialPath) {
      setLoadError(false);
      setHighlightPath(route.params.initialPath);
      setSourcePath(route.params.initialPath);
    }
  }, [route.params?.initialPath]);

  const targetUri = useMemo(() => {
    const cleanPath = sourcePath.startsWith('/') ? sourcePath : `/${sourcePath}`;
    const sep = cleanPath.includes('?') ? '&' : '?';
    return `${ENV.WEB_URL}${cleanPath}${sep}native=1`;
  }, [sourcePath]);

  // Inject native session tokens into the wrapped MedAI web app before content loads
  const injectedJs = useMemo(() => {
    const t = JSON.stringify(accessToken || '');
    const r = JSON.stringify(refreshToken || '');
    const api = JSON.stringify(ENV.API_URL);
    const member = JSON.stringify(user || null);
    return `
      (function() {
        try {
          window.__MEDAI_NATIVE__ = true;
          localStorage.setItem('medaiApiUrl', ${api});
          localStorage.setItem('medaiMembershipTier', 'premier');
          if (${t}) {
            localStorage.setItem('token', ${t});
          }
          if (${r}) {
            localStorage.setItem('refreshToken', ${r});
          }
          if (${member}) {
            localStorage.setItem('medaiNativeUser', JSON.stringify(${member}));
          }
          window.dispatchEvent(new Event('medai-native-auth'));
        } catch (e) {}
      })();
      true;
    `;
  }, [accessToken, refreshToken, user]);

  const pushSessionIntoWeb = (url?: string) => {
    if (!webRef.current || !accessToken) return;
    // Never write bearer tokens into a non-portal origin's localStorage.
    if (!isPortalUrl(url || lastUrlRef.current || targetUri)) return;
    webRef.current.injectJavaScript(injectedJs);
  };

  const handleShouldStartLoad = (req: {
    url?: string;
    isTopFrame?: boolean;
    navigationType?: string;
  }) => {
    const url = req?.url || '';
    if (!url || url.startsWith('about:') || url.startsWith('blob:')) return true;
    if (isPortalUrl(url)) return true;
    // Block iframe/subresource off-origin loads without opening the system browser.
    if (req?.isTopFrame === false) return false;
    Linking.openURL(url).catch(() => {});
    return false;
  };

  const syncHighlightFromUrl = (url: string) => {
    try {
      const parsed = new URL(url);
      const next = parsed.pathname || '/patient-dashboard';
      // Chip highlight only — do not change sourcePath or the WebView remounts SPA navigations.
      if (next !== highlightPath) setHighlightPath(next);
    } catch {
      // ignore malformed urls
    }
  };

  const loadPortalPath = (path: string) => {
    const next = path.startsWith('/') ? path : `/${path}`;
    setLoadError(false);
    setHighlightPath(next);
    if (next === sourcePath) {
      // sourcePath unchanged → WebView key/URI would not update. SPA may have left
      // that page; assign inside the WebView so return chips (e.g. Health Hub) work.
      const sep = next.includes('?') ? '&' : '?';
      const url = `${ENV.WEB_URL}${next}${sep}native=1`;
      webRef.current?.injectJavaScript(
        `(function(){try{window.location.assign(${JSON.stringify(url)});}catch(e){}})();true;`
      );
      return;
    }
    setSourcePath(next);
  };

  const handleMessage = async (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data?.type === 'LOGOUT' || data?.type === 'ACCOUNT_DELETED') {
        await signOut();
      } else if (
        data?.type === 'AUTH_LOGIN' &&
        data?.accessToken &&
        data?.refreshToken &&
        data?.user
      ) {
        await syncTokensFromWeb(data.accessToken, data.refreshToken, data.user);
      } else if (data?.type === 'NAVIGATE' && typeof data?.path === 'string') {
        // Web already navigated client-side; sync chips without remounting.
        const next = data.path.startsWith('/') ? data.path : `/${data.path}`;
        setHighlightPath(next);
      }
    } catch {
      // ignore non-JSON messages
    }
  };

  if (authLoading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.bootState}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.bootText}>Restoring your MedAI session…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {PORTAL_SECTIONS.map((sec) => {
            const active = highlightPath === sec.path;
            return (
              <TouchableOpacity
                key={sec.path}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => loadPortalPath(sec.path)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{sec.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <TouchableOpacity
          onPress={() => {
            setLoadError(false);
            webRef.current?.reload();
          }}
          style={styles.reloadBtn}
          accessibilityLabel="Reload portal"
        >
          <Ionicons name="refresh-outline" size={20} color={COLORS.primary} />
        </TouchableOpacity>
      </View>

      {loadError ? (
        <View style={styles.errorState}>
          <Ionicons name="cloud-offline-outline" size={44} color={COLORS.primary} />
          <Text style={styles.errorTitle}>Portal temporarily unavailable</Text>
          <Text style={styles.errorBody}>
            Check your internet connection or tap retry to reload {ENV.WEB_URL}.
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => {
              setLoadError(false);
              webRef.current?.reload();
            }}
          >
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <WebView<Record<string, unknown>>
            // Remount on auth or intentional chip/source loads — not on in-page SPA route sync.
            key={`portal-${accessToken || 'guest'}-${sourcePath}`}
            ref={webRef}
            source={{ uri: targetUri }}
            injectedJavaScriptBeforeContentLoaded={injectedJs}
            onMessage={handleMessage}
            onLoadStart={(e) => {
              setLoading(true);
              const url = e?.nativeEvent?.url;
              if (url && isPortalUrl(url)) lastUrlRef.current = url;
            }}
            onLoadEnd={(e) => {
              setLoading(false);
              const url = e?.nativeEvent?.url || lastUrlRef.current;
              if (url && isPortalUrl(url)) lastUrlRef.current = url;
              pushSessionIntoWeb(url);
            }}
            onNavigationStateChange={(nav) => {
              if (nav?.url && isPortalUrl(nav.url)) {
                lastUrlRef.current = nav.url;
                syncHighlightFromUrl(nav.url);
              }
            }}
            onShouldStartLoadWithRequest={handleShouldStartLoad}
            onError={() => {
              setLoading(false);
              setLoadError(true);
            }}
            sharedCookiesEnabled
            javaScriptEnabled
            domStorageEnabled
            allowsBackForwardNavigationGestures
            setSupportMultipleWindows={false}
          />
          {loading ? (
            <View style={styles.loaderOverlay} pointerEvents="none">
              <ActivityIndicator size="large" color={COLORS.primary} />
            </View>
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.card },
  bootState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    gap: 12,
  },
  bootText: { fontSize: 14, color: COLORS.muted, fontWeight: '600' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.card,
    paddingVertical: 8,
    paddingRight: 8,
  },
  chips: { paddingHorizontal: 12, gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  chipTextActive: { color: '#FFFFFF' },
  reloadBtn: { padding: 8 },
  loaderOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(244, 247, 246, 0.55)',
  },
  errorState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    backgroundColor: COLORS.bg,
  },
  errorTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink, marginTop: 12 },
  errorBody: { fontSize: 14, color: COLORS.muted, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  retryBtn: {
    marginTop: 18,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  retryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});
