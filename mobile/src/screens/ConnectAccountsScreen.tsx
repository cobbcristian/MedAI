import React, { useCallback, useEffect, useState } from 'react';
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
import { claimCallback, rememberSmartOAuthState, takeSmartOAuthProvider } from '../services/oauthCallback';

/** Always shown when Azure has not deployed /api/connections yet. */
const LOCAL_DEVICE_PROVIDERS: ConnectionProvider[] = [
  {
    id: 'apple_health',
    name: 'Apple Health',
    kind: 'device',
    description:
      'Activity, heart, body measurements, sleep, workouts, and Health Records on this iPhone. Hume scale readings sync here.',
    mode: 'device',
    configured: true,
    credentials_present: true,
  },
  {
    id: 'hume',
    name: 'Hume',
    kind: 'device',
    aggregator: 'apple_health',
    description:
      'Hume Pod / scale body composition. Connect Apple Health and allow Body Mass, Body Fat Percentage, and Lean Body Mass.',
    mode: 'device',
    configured: true,
    credentials_present: true,
  },
  {
    id: 'quest',
    name: 'Quest Diagnostics',
    kind: 'lab',
    aggregator: 'junction',
    description: 'Quest patient results through Junction. Needs a Junction API key on the server, or use the labeled demo rows below.',
    mode: 'sandbox',
    configured: false,
    credentials_present: false,
  },
  {
    id: 'labcorp',
    name: 'Labcorp',
    kind: 'lab',
    aggregator: 'junction',
    description: 'Labcorp patient results through Junction. Needs a Junction API key on the server.',
    mode: 'sandbox',
    configured: false,
    credentials_present: false,
  },
  {
    id: 'epic',
    name: 'Epic MyChart',
    kind: 'health_system',
    aggregator: 'smart',
    description: 'MyChart records via SMART on FHIR. Needs EPIC_CLIENT_ID on the server.',
    mode: 'sandbox',
    configured: false,
    credentials_present: false,
  },
  {
    id: 'greenway',
    name: 'Greenway Health',
    kind: 'health_system',
    aggregator: 'smart',
    description: 'Greenway patient records via SMART on FHIR. Needs Greenway SMART credentials on the server.',
    mode: 'sandbox',
    configured: false,
    credentials_present: false,
  },
];

function mergeProviders(remote: ConnectionProvider[] | undefined): ConnectionProvider[] {
  if (!remote?.length) return LOCAL_DEVICE_PROVIDERS;
  const byId = new Map(remote.map((row) => [row.id, row]));
  const merged = LOCAL_DEVICE_PROVIDERS.map((local) => byId.get(local.id) || local);
  for (const row of remote) {
    if (!merged.some((item) => item.id === row.id)) merged.push(row);
  }
  return merged;
}

function friendlyConnectNote(message: string): string {
  if (/404|not\s*found/i.test(message)) {
    return 'Lab and MyChart APIs are not on the live server yet. Tap Connect on Apple Health or Hume — those work on this iPhone. Demo Quest rows are below.';
  }
  return message;
}

function opensAppleHealth(provider: ConnectionProvider): boolean {
  return provider.id === 'apple_health' || provider.id === 'hume' || provider.aggregator === 'apple_health';
}

const DEMO_QUEST_OBSERVATIONS: LabObservation[] = [
  { id: 'demo-glucose', source: 'demo', provider: 'quest', loinc: '2345-7', name: 'Glucose', value: '92', unit: 'mg/dL', reference_range: '70-99', observed_at: '2026-11-02', status: 'final', sample: true },
  { id: 'demo-hdl', source: 'demo', provider: 'quest', loinc: '2085-9', name: 'HDL Cholesterol', value: '58', unit: 'mg/dL', reference_range: '>40', observed_at: '2026-11-02', status: 'final', sample: true },
  { id: 'demo-ldl', source: 'demo', provider: 'quest', loinc: '13457-7', name: 'LDL Cholesterol', value: '104', unit: 'mg/dL', reference_range: '<100', observed_at: '2026-11-02', status: 'final', sample: true },
  { id: 'demo-chol', source: 'demo', provider: 'quest', loinc: '2093-3', name: 'Cholesterol', value: '188', unit: 'mg/dL', reference_range: '<200', observed_at: '2026-11-02', status: 'final', sample: true },
  { id: 'demo-a1c', source: 'demo', provider: 'quest', loinc: '4548-4', name: 'Hemoglobin A1c', value: '5.4', unit: '%', reference_range: '<5.7', observed_at: '2026-11-02', status: 'final', sample: true },
  { id: 'demo-tsh', source: 'demo', provider: 'quest', loinc: '3016-3', name: 'TSH', value: '1.8', unit: 'mIU/L', reference_range: '0.4-4.5', observed_at: '2026-11-02', status: 'final', sample: true },
  { id: 'demo-vitd', source: 'demo', provider: 'quest', loinc: '1989-3', name: 'Vitamin D, 25-OH', value: '34', unit: 'ng/mL', reference_range: '30-100', observed_at: '2026-11-02', status: 'final', sample: true },
  { id: 'demo-creat', source: 'demo', provider: 'quest', loinc: '2160-0', name: 'Creatinine', value: '0.9', unit: 'mg/dL', reference_range: '0.6-1.3', observed_at: '2026-11-02', status: 'final', sample: true },
];

const DEMO_QUEST_NOTE =
  'These rows are demo Quest results so you can test this screen. MedAI is not reading your Quest chart. Quest does not send results here until a lab connection with an API key is set up. They are not your labs.';

export const ConnectAccountsScreen: React.FC = () => {
  const [providers, setProviders] = useState<ConnectionProvider[]>(LOCAL_DEVICE_PROVIDERS);
  const [observations, setObservations] = useState<LabObservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [healthOpen, setHealthOpen] = useState(false);
  const [healthkit, setHealthkit] = useState<HealthKitSummary | null>(null);

  const load = useCallback(async () => {
    const [connections, labs, cached] = await Promise.allSettled([
      getConnectionsApi(),
      getLabObservationsApi(),
      getCachedHealthKitSummary(),
    ]);
    if (connections.status === 'fulfilled') {
      setProviders(mergeProviders(connections.value.providers));
      setNote(null);
    } else {
      const message =
        connections.reason instanceof Error ? connections.reason.message : 'Could not load accounts.';
      setProviders(LOCAL_DEVICE_PROVIDERS);
      setNote(friendlyConnectNote(message));
    }
    if (labs.status === 'fulfilled') {
      setObservations(labs.value.observations || []);
    } else if (labs.status === 'rejected') {
      // Keep the labeled demo Quest panel; do not surface raw Not Found.
      setObservations([]);
    }
    if (cached.status === 'fulfilled') setHealthkit(cached.value);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const finishSmart = useCallback(
    async (url: string) => {
      const params = claimCallback(url);
      if (!params) return;
      const providerId = await takeSmartOAuthProvider(params.state);
      if (!providerId) {
        setNote('Could not tell which health system finished signing in. Start the connection again.');
        return;
      }
      setBusy(providerId);
      setNote(null);
      try {
        const done = await completeConnectionApi(providerId, params.code, params.state);
        if (done.status === 'connected') {
          await syncConnectionApi(providerId);
          setNote(
            providerId === 'greenway'
              ? 'Greenway Health records are saved for your Health answers.'
              : 'Epic MyChart records are saved for your Health answers.',
          );
        } else {
          setNote(done.message || 'That health system did not finish connecting.');
        }
        await load();
      } catch (err) {
        setNote(err instanceof Error ? err.message : 'Health system connection could not be completed.');
      } finally {
        setBusy(null);
      }
    },
    [load],
  );

  useEffect(() => {
    const onUrl = ({ url }: { url: string }) => {
      finishSmart(url);
    };
    const sub = Linking.addEventListener('url', onUrl);
    Linking.getInitialURL().then((url) => {
      if (url) finishSmart(url);
    });
    return () => sub.remove();
  }, [finishSmart]);

  const connect = async (provider: ConnectionProvider) => {
    if (opensAppleHealth(provider)) {
      setHealthOpen(true);
      if (provider.id === 'hume') {
        setNote(
          'Hume syncs through Apple Health. Allow Body Mass, Body Fat Percentage, and Lean Body Mass, then Sync.',
        );
      }
      return;
    }
    setBusy(provider.id);
    setNote(null);
    try {
      const started = await startConnectionApi(provider.id);
      if (started.authorize_url) {
        if (started.state) await rememberSmartOAuthState(started.state, provider.id);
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
      if (started.opens === 'apple_health') {
        setHealthOpen(true);
        setNote(started.message || 'Continue in Apple Health.');
        return;
      }
      setNote(started.message || 'This account is not ready to connect.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not start this connection.';
      setNote(friendlyConnectNote(message));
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
          Hume uses Apple Health on this iPhone. Quest and Labcorp use Junction. Greenway and Epic MyChart use SMART on
          FHIR. Missing server credentials show a message instead of failing.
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
                        {opensAppleHealth(provider)
                          ? healthkit?.authorized
                            ? provider.id === 'hume'
                              ? 'Open Apple Health'
                              : 'Apple Health'
                            : 'Connect'
                          : connected
                            ? 'Reconnect'
                            : provider.mode === 'unavailable'
                              ? 'Unavailable'
                              : 'Connect'}
                      </Text>
                    )}
                  </TouchableOpacity>
                  {!opensAppleHealth(provider) && provider.mode !== 'unavailable' ? (
                    <TouchableOpacity style={styles.ghost} disabled={busy != null} onPress={() => sync(provider.id)}>
                      <Text style={styles.ghostText}>Sync</Text>
                    </TouchableOpacity>
                  ) : null}
                  {connected && !opensAppleHealth(provider) ? (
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
            <>
              <Text style={styles.sample}>{DEMO_QUEST_NOTE}</Text>
              {DEMO_QUEST_OBSERVATIONS.map((row) => (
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
                    {row.observed_at || 'Date unknown'} · {row.provider} · demo, not your Quest chart
                  </Text>
                </View>
              ))}
            </>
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
