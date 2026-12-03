import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { COLORS, NON_MEDICAL_DISCLAIMER } from '../config/env';
import {
  completeConnectionApi,
  ConnectionProvider,
  disconnectConnectionApi,
  getConnectionsApi,
  getLabObservationsApi,
  LabObservation,
  startConnectionApi,
  syncConnectionApi,
} from '../services/api';
import { AppleHealthScreen } from './AppleHealthScreen';
import { getCachedHealthKitSummary, HealthKitSummary } from '../services/healthkit';

function callbackParams(url: string): { code?: string; state?: string } | null {
  if (!url.includes('records/callback')) return null;
  const query = url.split('?')[1] || '';
  const params: Record<string, string> = {};
  for (const part of query.split('&')) {
    if (!part) continue;
    const [key, value = ''] = part.split('=');
    params[decodeURIComponent(key)] = decodeURIComponent(value);
  }
  return params;
}

export const ConnectAccountsScreen: React.FC = () => {
  const [providers, setProviders] = useState<ConnectionProvider[]>([]);
  const [observations, setObservations] = useState<LabObservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [healthOpen, setHealthOpen] = useState(false);
  const [healthkit, setHealthkit] = useState<HealthKitSummary | null>(null);
  const handledCallbacks = useRef(new Set<string>());

  const load = useCallback(async () => {
    const [connections, labs, cached] = await Promise.allSettled([
      getConnectionsApi(),
      getLabObservationsApi(),
      getCachedHealthKitSummary(),
    ]);
    if (connections.status === 'fulfilled') setProviders(connections.value.providers || []);
    else setNote(connections.reason instanceof Error ? connections.reason.message : 'Could not load accounts.');
    if (labs.status === 'fulfilled') setObservations(labs.value.observations || []);
    if (cached.status === 'fulfilled') setHealthkit(cached.value);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const finishEpic = useCallback(
    async (url: string) => {
      const params = callbackParams(url);
      if (!params?.code || !params.state) return;
      const callbackKey = `${params.state}:${params.code}`;
      if (handledCallbacks.current.has(callbackKey)) return;
      handledCallbacks.current.add(callbackKey);
      setBusy('epic');
      setNote(null);
      try {
        const done = await completeConnectionApi('epic', params.code, params.state);
        if (done.status === 'connected') {
          await syncConnectionApi('epic');
          setNote('Epic MyChart records are saved for your Health answers.');
        } else {
          setNote(done.message || 'Epic did not finish connecting.');
        }
        await load();
      } catch (err) {
        setNote(err instanceof Error ? err.message : 'Epic connection could not be completed.');
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  useEffect(() => {
    const onUrl = ({ url }: { url: string }) => {
      finishEpic(url);
    };
    const sub = Linking.addEventListener('url', onUrl);
    Linking.getInitialURL().then((url) => {
      if (url) finishEpic(url);
    });
    return () => sub.remove();
  }, [finishEpic]);

  const connect = async (provider: ConnectionProvider) => {
    if (provider.id === 'apple_health') {
      setHealthOpen(true);
      return;
    }
    setBusy(provider.id);
    setNote(null);
    try {
      const started = await startConnectionApi(provider.id);
      if (started.authorize_url) {
        await Linking.openURL(started.authorize_url);
        setNote('Finish signing in, then return to MedAI.');
        return;
      }
      if (started.link_url) {
        await Linking.openURL(started.link_url);
        setNote('Finish the lab connection, then tap Sync.');
        return;
      }
      if (started.status === 'sandbox_ready') {
        const synced = await syncConnectionApi(provider.id);
        setNote(synced.message || 'Sandbox samples loaded.');
        await load();
        return;
      }
      setNote(started.message || 'This account is not ready to connect.');
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not start this connection.');
    } finally {
      setBusy(null);
    }
  };

  const sync = async (providerId: string) => {
    setBusy(providerId);
    setNote(null);
    try {
      const synced = await syncConnectionApi(providerId);
      setNote(synced.message || 'Records synced.');
      await load();
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Sync did not finish.');
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (providerId: string) => {
    setBusy(providerId);
    try {
      await disconnectConnectionApi(providerId);
      setNote('Account disconnected. Stored results from that source were removed.');
      await load();
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Could not disconnect.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                await load();
              } finally {
                setRefreshing(false);
              }
            }}
          />
        }
      >
        <Text style={styles.title}>Connect accounts</Text>
        <Text style={styles.subtitle}>
          Apple Health stays on this iPhone. Quest and Labcorp use Junction. Epic MyChart health systems use SMART on
          FHIR. Missing credentials show a message instead of failing.
        </Text>
        {note ? <Text style={styles.note}>{note}</Text> : null}
        {loading ? (
          <ActivityIndicator color={COLORS.primary} />
        ) : (
          providers.map((provider) => {
            const connected = Boolean(provider.connection && provider.connection.status !== 'pending');
            const status = provider.connection?.status || provider.mode;
            return (
              <View key={provider.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>{provider.name}</Text>
                  <Text style={styles.pill}>{status.replace('_', ' ')}</Text>
                </View>
                <Text style={styles.cardBody}>{provider.description}</Text>
                {!provider.credentials_present && provider.mode === 'sandbox' ? (
                  <Text style={styles.sample}>No API key yet. Sandbox samples are labeled and are not your results.</Text>
                ) : null}
                <View style={styles.row}>
                  <TouchableOpacity
                    style={[styles.button, busy === provider.id && styles.buttonBusy]}
                    disabled={busy != null || provider.mode === 'unavailable'}
                    onPress={() => connect(provider)}
                  >
                    {busy === provider.id ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.buttonText}>
                        {provider.id === 'apple_health'
                          ? healthkit?.authorized
                            ? 'Apple Health'
                            : 'Connect'
                          : connected
                            ? 'Reconnect'
                            : provider.mode === 'unavailable'
                              ? 'Unavailable'
                              : 'Connect'}
                      </Text>
                    )}
                  </TouchableOpacity>
                  {provider.id !== 'apple_health' && provider.mode !== 'unavailable' ? (
                    <TouchableOpacity style={styles.ghost} disabled={busy != null} onPress={() => sync(provider.id)}>
                      <Text style={styles.ghostText}>Sync</Text>
                    </TouchableOpacity>
                  ) : null}
                  {connected && provider.id !== 'apple_health' ? (
                    <TouchableOpacity style={styles.ghost} disabled={busy != null} onPress={() => disconnect(provider.id)}>
                      <Ionicons name="close" size={16} color={COLORS.ink} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            );
          })
        )}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Lab observations</Text>
          {observations.length === 0 ? (
            <Text style={styles.cardBody}>No external lab results yet.</Text>
          ) : (
            observations.map((row) => (
              <View key={row.id} style={styles.obs}>
                <Text style={styles.obsName}>
                  {row.name}
                  {row.loinc ? ` · ${row.loinc}` : ''}
                </Text>
                <Text style={styles.obsValue}>
                  {row.value || '—'} {row.unit || ''}
                  {row.reference_range ? ` (ref ${row.reference_range})` : ''}
                </Text>
                <Text style={styles.obsMeta}>
                  {row.observed_at || 'Date unknown'} · {row.provider}
                  {row.sample ? ' · sandbox sample' : ''}
                </Text>
              </View>
            ))
          )}
        </View>
        <Text style={styles.disclaimer}>{NON_MEDICAL_DISCLAIMER}</Text>
      </ScrollView>
      <AppleHealthScreen
        visible={healthOpen}
        summary={healthkit}
        onClose={() => setHealthOpen(false)}
        onSynced={(summary) => {
          setHealthkit(summary);
          setNote(summary.note);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 18, paddingBottom: 36, gap: 12 },
  title: { fontSize: 28, fontWeight: '700', color: COLORS.ink },
  subtitle: { fontSize: 14, lineHeight: 20, color: COLORS.muted },
  note: { fontSize: 13, lineHeight: 18, color: COLORS.primaryDark },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink, flex: 1 },
  cardBody: { fontSize: 13, lineHeight: 19, color: COLORS.muted },
  sample: { fontSize: 12, lineHeight: 17, color: COLORS.primaryDark },
  pill: {
    backgroundColor: COLORS.mint,
    color: COLORS.primary,
    overflow: 'hidden',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  button: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    minWidth: 110,
    alignItems: 'center',
  },
  buttonBusy: { opacity: 0.7 },
  buttonText: { color: '#FFFFFF', fontWeight: '700' },
  ghost: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  ghostText: { color: COLORS.ink, fontWeight: '700' },
  obs: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8 },
  obsName: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  obsValue: { fontSize: 13, color: COLORS.primaryDark, marginTop: 2 },
  obsMeta: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  disclaimer: { fontSize: 12, lineHeight: 18, color: COLORS.muted },
});
