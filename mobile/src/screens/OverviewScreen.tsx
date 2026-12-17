import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { COLORS, ENV, NON_MEDICAL_DISCLAIMER } from '../config/env';
import { useAuth } from '../context/AuthContext';
import { getHealthContextApi, getHealthKitHistoryApi, getLabResultsApi, LabResultPanel } from '../services/api';
import { DEMO_LAB_EXPLANATION, isDemoLabPanel } from '../services/labPanels';
import { AppleHealthScreen } from './AppleHealthScreen';
import {
  getCachedHealthKitSummary,
  HealthKitSummary,
  refreshAuthorizedHealthKit,
  syncHealthKitIfStale,
  syncHumeScale,
} from '../services/healthkit';
import { bodyFromMetrics, displayBodyFatPercent } from '../services/healthWindows';

function formatWeightLbs(kg: number | null | undefined): string {
  if (kg == null || Number.isNaN(kg)) return '—';
  return (kg * 2.20462).toFixed(1);
}

function formatBodyFat(value: number | null | undefined): string {
  const shown = displayBodyFatPercent(value);
  if (shown == null) return '—';
  return shown.toFixed(1);
}

function fillBody(summary: HealthKitSummary, context: { metrics?: Parameters<typeof bodyFromMetrics>[0] } | null): HealthKitSummary {
  const fromContext = bodyFromMetrics(context?.metrics);
  return {
    ...summary,
    weightKg: summary.weightKg ?? fromContext.weightKg,
    bodyFatPercent: summary.bodyFatPercent ?? fromContext.bodyFatPercent,
    leanBodyMassKg: summary.leanBodyMassKg ?? fromContext.leanBodyMassKg,
  };
}

function keepKnownBody(next: HealthKitSummary, previous: HealthKitSummary | null): HealthKitSummary {
  if (!previous) return next;
  return {
    ...next,
    weightKg: next.weightKg ?? previous.weightKg,
    bodyFatPercent: next.bodyFatPercent ?? previous.bodyFatPercent,
    leanBodyMassKg: next.leanBodyMassKg ?? previous.leanBodyMassKg,
    bmi: next.bmi ?? previous.bmi,
    humeMessage: next.humeMessage ?? previous.humeMessage,
  };
}

export const OverviewScreen: React.FC = () => {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [healthkit, setHealthkit] = useState<HealthKitSummary | null>(null);
  const [labs, setLabs] = useState<LabResultPanel[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [humeSyncing, setHumeSyncing] = useState(false);
  const [humeMessage, setHumeMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [cached, hkRemote, labRes, contextRes] = await Promise.allSettled([
      getCachedHealthKitSummary(),
      getHealthKitHistoryApi(),
      getLabResultsApi(),
      getHealthContextApi(),
    ]);
    const context = contextRes.status === 'fulfilled' ? contextRes.value.context : null;

    if (cached.status === 'fulfilled' && cached.value) {
      setHealthkit(fillBody(cached.value, context));
    } else if (hkRemote.status === 'fulfilled' && hkRemote.value.latest) {
      const l = hkRemote.value.latest;
      const body = bodyFromMetrics(context?.metrics);
      setHealthkit({
        available: true,
        authorized: true,
        steps: l.steps ?? null,
        heartRateLatest: l.heart_rate_avg ?? null,
        heartRateAvg: l.heart_rate_avg ?? null,
        restingHeartRate: l.heart_rate_resting ?? null,
        sleepHours: l.sleep_hours ?? null,
        weightKg: body.weightKg,
        bodyFatPercent: body.bodyFatPercent,
        leanBodyMassKg: body.leanBodyMassKg,
        bmi: null,
        recordedDate: l.recorded_date,
        lastSyncedAt: l.synced_at ?? null,
        note: 'Loaded from your MedAI wellness log.',
      });
    } else if (context) {
      const body = bodyFromMetrics(context.metrics);
      if (body.weightKg != null || body.bodyFatPercent != null || body.leanBodyMassKg != null) {
        setHealthkit({
          available: true,
          authorized: true,
          steps: null,
          heartRateLatest: null,
          heartRateAvg: null,
          restingHeartRate: null,
          sleepHours: null,
          bmi: null,
          recordedDate: new Date().toISOString().slice(0, 10),
          lastSyncedAt: null,
          note: 'Body composition from the last Hume sync saved to your account.',
          ...body,
        });
      }
    }

    if (labRes.status === 'fulfilled' && Array.isArray(labRes.value.results)) {
      setLabs(labRes.value.results);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        await loadData();
        const next = await syncHealthKitIfStale();
        if (!cancelled && next) setHealthkit((current) => keepKnownBody(next, current));
      })();
      return () => {
        cancelled = true;
      };
    }, [loadData]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      syncHealthKitIfStale().then((next) => {
        if (next) setHealthkit((current) => keepKnownBody(next, current));
      });
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (route.params?.openHealth) {
      setHealthOpen(true);
      navigation.setParams({ openHealth: false });
    }
  }, [navigation, route.params?.openHealth]);

  const onSyncHume = async () => {
    setHumeSyncing(true);
    setHumeMessage('Reading weight, body fat, and lean mass from Apple Health…');
    try {
      const next = await syncHumeScale();
      setHealthkit((current) => keepKnownBody(next, current));
      setHumeMessage(next.humeMessage || next.note || 'Apple Health sync finished.');
    } catch (err) {
      setHumeMessage(err instanceof Error ? err.message : 'Hume scale sync failed.');
    } finally {
      setHumeSyncing(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      const cached = await getCachedHealthKitSummary();
      if (cached?.authorized) {
        const next = await refreshAuthorizedHealthKit(cached);
        if (next) setHealthkit((current) => keepKnownBody(next, current));
        try {
          const labRes = await getLabResultsApi();
          if (Array.isArray(labRes.results)) setLabs(labRes.results);
        } catch {
          // Lab refresh is independent of the Apple Health read.
        }
      } else {
        await loadData();
      }
    } finally {
      setRefreshing(false);
    }
  };

  const latestPanel = labs[0] ?? null;
  const humeBanner = humeMessage || healthkit?.humeMessage || null;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.eyebrow}>{ENV.REGION} · Preventive Health Hub</Text>
            <Text style={styles.greeting}>Welcome, {user?.name?.split(' ')[0] || 'Member'}</Text>
          </View>
          <TouchableOpacity
            style={styles.avatarBtn}
            onPress={() => navigation.navigate('Account')}
            accessibilityLabel="Account settings"
          >
            <Ionicons name="person-circle-outline" size={32} color={COLORS.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.cardHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="heart-outline" size={20} color={COLORS.primary} />
              <Text style={styles.cardTitle}>Apple Health Summary</Text>
            </View>
            <Text style={styles.pill}>{healthkit?.authorized ? 'Connected' : 'Ready'}</Text>
          </View>
          <Text style={styles.cardSub}>
            Read-only Apple Health summaries — body composition from scales like Hume, activity, vitals, sleep,
            workouts, cycle, labs, and records you allow — stay private and are used in MedAI answers. Quest and
            Labcorp labs sync under Connect accounts.
          </Text>

          <View style={styles.metricsGrid}>
            <View style={styles.metricTile}>
              <Text style={styles.metricLabel}>Weight</Text>
              <Text style={styles.metricValue}>{formatWeightLbs(healthkit?.weightKg)}</Text>
              <Text style={styles.metricUnit}>lbs</Text>
            </View>
            <View style={styles.metricTile}>
              <Text style={styles.metricLabel}>Body Fat</Text>
              <Text style={styles.metricValue}>{formatBodyFat(healthkit?.bodyFatPercent)}</Text>
              <Text style={styles.metricUnit}>%</Text>
            </View>
            <View style={styles.metricTile}>
              <Text style={styles.metricLabel}>Lean Mass</Text>
              <Text style={styles.metricValue}>{formatWeightLbs(healthkit?.leanBodyMassKg)}</Text>
              <Text style={styles.metricUnit}>lbs</Text>
            </View>
          </View>

          <View style={styles.metricsGrid}>
            <View style={styles.metricTile}>
              <Text style={styles.metricLabel}>Steps Today</Text>
              <Text style={styles.metricValue}>
                {healthkit?.steps != null ? healthkit.steps.toLocaleString() : '—'}
              </Text>
              <Text style={styles.metricUnit}>steps</Text>
            </View>
            <View style={styles.metricTile}>
              <Text style={styles.metricLabel}>Heart Rate</Text>
              <Text style={styles.metricValue}>
                {healthkit?.heartRateLatest != null
                  ? healthkit.heartRateLatest
                  : healthkit?.restingHeartRate != null
                    ? healthkit.restingHeartRate
                    : '—'}
              </Text>
              <Text style={styles.metricUnit}>
                {healthkit?.heartRateLatest != null
                  ? 'bpm latest'
                  : healthkit?.restingHeartRate != null
                    ? 'bpm resting'
                    : 'bpm'}
              </Text>
            </View>
            <View style={styles.metricTile}>
              <Text style={styles.metricLabel}>Sleep</Text>
              <Text style={styles.metricValue}>
                {healthkit?.sleepHours != null ? healthkit.sleepHours.toFixed(1) : '—'}
              </Text>
              <Text style={styles.metricUnit}>hrs last night</Text>
            </View>
          </View>

          {healthkit?.note ? <Text style={styles.noteText}>{healthkit.note}</Text> : null}
          {healthkit?.lastSyncedAt ? (
            <Text style={styles.noteText}>
              Last sync {new Date(healthkit.lastSyncedAt).toLocaleString()}
              {healthkit.typesRequested != null ? ` · ${healthkit.typesRequested} types` : ''}
              {healthkit.metricsWithData != null ? ` · ${healthkit.metricsWithData} summaries` : ''}
            </Text>
          ) : null}

          <TouchableOpacity style={styles.secondaryLink} onPress={() => navigation.navigate('Health')}>
            <Text style={styles.linkText}>Open Health dashboard →</Text>
          </TouchableOpacity>

          {humeBanner ? (
            <View style={styles.humeBanner}>
              {humeSyncing ? <ActivityIndicator color={COLORS.primary} style={{ marginRight: 8 }} /> : null}
              <Text style={styles.humeBannerText}>{humeBanner}</Text>
            </View>
          ) : null}

          {healthkit?.weightKg == null && healthkit?.bodyFatPercent == null && healthkit?.leanBodyMassKg == null && !humeBanner ? (
            <Text style={styles.noteText}>
              Hume writes this morning’s weight, body fat, and lean mass into Apple Health. There is no direct Hume
              connection. Tap Sync Hume scale.
            </Text>
          ) : null}

          <TouchableOpacity style={styles.primaryBtn} onPress={onSyncHume} disabled={humeSyncing}>
            {humeSyncing ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Ionicons name="body-outline" size={18} color="#FFFFFF" />
            )}
            <Text style={styles.primaryBtnText}>{humeSyncing ? 'Syncing Hume scale…' : 'Sync Hume scale'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => setHealthOpen(true)}>
            <Text style={styles.secondaryBtnText}>
              {healthkit?.authorized ? 'Apple Health options' : 'Connect Apple Health'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.sectionCard}>
          <View style={styles.cardHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="flask-outline" size={20} color={COLORS.primary} />
              <Text style={styles.cardTitle}>Preventive Lab Updates</Text>
            </View>
            <TouchableOpacity onPress={() => navigation.navigate('Labs')}>
              <Text style={styles.linkText}>Open Labs →</Text>
            </TouchableOpacity>
          </View>
          {latestPanel ? (
            <View style={styles.labPreview}>
              <Text style={styles.labName}>{latestPanel.panel_name}</Text>
              <Text style={styles.labMeta}>
                Status: {latestPanel.status} · {latestPanel.biomarkers.length} markers
              </Text>
              {isDemoLabPanel(latestPanel) ? (
                <Text style={styles.labNote}>{DEMO_LAB_EXPLANATION}</Text>
              ) : latestPanel.summary_note ? (
                <Text style={styles.labNote}>{latestPanel.summary_note}</Text>
              ) : null}
            </View>
          ) : (
            <Text style={styles.cardSub}>
              No lab panels saved yet. Enable push notifications in the Labs tab to be alerted as
              soon as a clinician-reviewed summary is ready.
            </Text>
          )}
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.cardTitle}>Explore MedAI Portal</Text>
          <Text style={styles.cardSub}>
            Open the full MedAI web experience inside the app for planned Florida memberships,
            diagnostics info, imaging coordination, and care team messaging.
          </Text>
          <View style={styles.quickGrid}>
            {[
              { label: 'Health Hub', icon: 'pulse-outline', route: '/patient-dashboard' },
              { label: 'Diagnostics', icon: 'water-outline', route: '/services/diagnostics' },
              { label: 'Imaging', icon: 'body-outline', route: '/services/imaging' },
              { label: 'Memberships', icon: 'card-outline', route: '/memberships' },
            ].map((item) => (
              <TouchableOpacity
                key={item.route}
                style={styles.quickTile}
                onPress={() => navigation.navigate('Portal', { initialPath: item.route })}
              >
                <Ionicons name={item.icon as any} size={22} color={COLORS.primary} />
                <Text style={styles.quickLabel}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.disclaimerCard}>
          <Text style={styles.disclaimerTitle}>Educational Wellness Information</Text>
          <Text style={styles.disclaimerText}>{NON_MEDICAL_DISCLAIMER}</Text>
        </View>
      </ScrollView>
      <AppleHealthScreen
        visible={healthOpen}
        summary={healthkit}
        onClose={() => setHealthOpen(false)}
        onSynced={setHealthkit}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 18, paddingBottom: 36, gap: 16 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: COLORS.primaryLight,
  },
  greeting: { fontSize: 28, fontWeight: '700', color: COLORS.ink, marginTop: 2 },
  avatarBtn: { padding: 4 },
  sectionCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: { fontSize: 17, fontWeight: '700', color: COLORS.ink },
  pill: {
    backgroundColor: COLORS.mint,
    color: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
  },
  cardSub: { fontSize: 13, lineHeight: 19, color: COLORS.muted, marginBottom: 14 },
  metricsGrid: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  metricTile: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  metricLabel: { fontSize: 11, color: COLORS.muted, fontWeight: '600' },
  metricValue: { fontSize: 22, fontWeight: '700', color: COLORS.primaryDark, marginTop: 4 },
  metricUnit: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  noteText: { fontSize: 12, color: COLORS.muted, marginBottom: 12 },
  humeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: COLORS.mint,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  humeBannerText: { flex: 1, fontSize: 13, lineHeight: 18, color: COLORS.primaryDark },
  secondaryLink: { marginBottom: 12 },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  linkText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  labPreview: { backgroundColor: COLORS.bg, padding: 12, borderRadius: 12 },
  labName: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  labMeta: { fontSize: 12, color: COLORS.primaryLight, marginTop: 4, fontWeight: '600' },
  labNote: { fontSize: 13, color: COLORS.muted, marginTop: 6, lineHeight: 18 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  quickTile: {
    width: '48%',
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickLabel: { fontSize: 14, fontWeight: '600', color: COLORS.ink },
  disclaimerCard: {
    backgroundColor: COLORS.mint,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  disclaimerTitle: { fontSize: 13, fontWeight: '700', color: COLORS.primaryDark, marginBottom: 4 },
  disclaimerText: { fontSize: 12, lineHeight: 18, color: COLORS.ink },
});
