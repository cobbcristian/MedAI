import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
  { label: 'Memberships', path: '/memberships' },
];

/**
 * The portal WebView loads the live site. Keep the site header in normal flow and
 * give serif headings room so they are not sliced under that header.
 */
const NATIVE_PORTAL_CSS = `
html.medai-native, html.medai-native body, html.medai-native #root {
  width: 100%;
  max-width: 100%;
}
html.medai-native .MuiAppBar-root {
  position: static !important;
  top: auto !important;
  left: auto !important;
  right: auto !important;
  width: 100% !important;
  max-width: 100% !important;
  height: auto !important;
  flex: 0 0 auto !important;
  align-self: stretch !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}
@media (max-width: 899.95px) {
  html.medai-native .MuiDrawer-docked {
    display: none !important;
  }
  html.medai-native main {
    width: 100% !important;
    max-width: 100% !important;
    margin-left: 0 !important;
  }
}
html.medai-native .MuiTypography-h1,
html.medai-native .MuiTypography-h2 {
  overflow: visible !important;
  line-height: 1.25 !important;
  padding-top: 0.15em !important;
}
`;

function portalChromeScript(): string {
  const css = JSON.stringify(NATIVE_PORTAL_CSS);
  return `
    (function() {
      function applyPortalChrome() {
        try {
          document.documentElement.classList.add('medai-native');
          var id = 'medai-native-portal-fix';
          if (!document.getElementById(id)) {
            var style = document.createElement('style');
            style.id = id;
            style.textContent = ${css};
            (document.head || document.documentElement).appendChild(style);
          }
          var main = document.querySelector('main');
          if (main) {
            var nodes = main.querySelectorAll('div');
            for (var i = 0; i < nodes.length && i < 6; i++) {
              var mt = parseFloat(window.getComputedStyle(nodes[i]).marginTop);
              if (mt < 0) {
                nodes[i].style.setProperty('margin-top', '0px', 'important');
              }
            }
          }
        } catch (e) {}
      }
      applyPortalChrome();
      if (!window.__MEDAI_PORTAL_WATCH) {
        window.__MEDAI_PORTAL_WATCH = true;
        var scheduled = false;
        var rerun = function() {
          if (scheduled) return;
          scheduled = true;
          requestAnimationFrame(function() {
            scheduled = false;
            applyPortalChrome();
          });
        };
        var push = history.pushState;
        var replace = history.replaceState;
        history.pushState = function() {
          var result = push.apply(this, arguments);
          rerun();
          return result;
        };
        history.replaceState = function() {
          var result = replace.apply(this, arguments);
          rerun();
          return result;
        };
        window.addEventListener('popstate', rerun);
        if (document.documentElement) {
          new MutationObserver(rerun).observe(document.documentElement, { childList: true, subtree: true });
        }
      }
    })();
  `;
}

export const WebPortalScreen: React.FC = () => {
  const route = useRoute<any>();
  const { user, accessToken, refreshToken, signOut, syncTokensFromWeb } = useAuth();
  const webRef = useRef<WebView<Record<string, unknown>>>(null);

  const initialPath = route.params?.initialPath || '/patient-dashboard';
  const [activePath, setActivePath] = useState<string>(initialPath);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (route.params?.initialPath) {
      setLoadError(false);
      setActivePath(route.params.initialPath);
    }
  }, [route.params?.initialPath]);

  const targetUri = useMemo(() => {
    const cleanPath = activePath.startsWith('/') ? activePath : `/${activePath}`;
    const sep = cleanPath.includes('?') ? '&' : '?';
    return `${ENV.WEB_URL}${cleanPath}${sep}native=1`;
  }, [activePath]);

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
          localStorage.removeItem('medaiMembershipTier');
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
      ${portalChromeScript()}
      true;
    `;
  }, [accessToken, refreshToken, user]);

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
      }
    } catch {
      // ignore non-JSON messages
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {PORTAL_SECTIONS.map((sec) => {
            const active = activePath === sec.path;
            return (
              <TouchableOpacity
                key={sec.path}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setLoadError(false);
                  setActivePath(sec.path);
                }}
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
        <View style={styles.webWrap}>
          <WebView<Record<string, unknown>>
            ref={webRef}
            style={styles.web}
            source={{ uri: targetUri }}
            injectedJavaScriptBeforeContentLoaded={injectedJs}
            onMessage={handleMessage}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => {
              setLoading(false);
              webRef.current?.injectJavaScript(`${portalChromeScript()} true;`);
            }}
            onError={() => {
              setLoading(false);
              setLoadError(true);
            }}
            sharedCookiesEnabled
            javaScriptEnabled
            domStorageEnabled
            allowsBackForwardNavigationGestures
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
  webWrap: { flex: 1 },
  web: { flex: 1, backgroundColor: COLORS.bg },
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
