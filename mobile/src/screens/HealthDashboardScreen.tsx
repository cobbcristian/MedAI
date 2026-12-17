import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { COLORS, NON_MEDICAL_DISCLAIMER } from '../config/env';
import { useAuth } from '../context/AuthContext';
import { BodyCompositionCard } from '../components/BodyCompositionCard';
import { DashboardGroup, DashboardItem, getHealthContextApi, getHealthDashboardApi, isNotFoundError } from '../services/api';
import { BodyCompositionModel, buildBodyComposition } from '../services/bodyComposition';
import {
  getCachedHealthKitSummary,
  refreshAuthorizedHealthKit,
  syncHealthKitIfStale,
  syncHumeScale,
} from '../services/healthkit';
import { localDashboardGroups } from '../services/localDashboard';

const TREND: Record<string, string> = {
  up: '↑',
  down: '↓',
  flat: '→',
};

function formatNumber(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 100) return Math.round(value).toLocaleString();
  if (abs >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function MetricRow({ item }: { item: DashboardItem }) {
  const trend = TREND[item.trend] || '';
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{item.label}</Text>
        <Text style={styles.rowMeta}>
          7-day {formatNumber(item.avg_7d)}
          {item.unit ? ` ${item.unit}` : ''} · 30-day {formatNumber(item.avg_30d)}
          {item.unit ? ` ${item.unit}` : ''}
          {trend ? ` ${trend}` : ''}
        </Text>
        {item.detail ? <Text style={styles.rowDetail}>{item.detail}</Text> : null}
      </View>
      <Text style={[styles.rowValue, !item.present && styles.rowEmpty]}>
        {item.present ? formatNumber(item.latest ?? item.avg_7d ?? item.avg_30d) : '—'}
      </Text>
    </View>
  );
}

export const HealthDashboardScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const [groups, setGroups] = useState<DashboardGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [noteIsError, setNoteIsError] = useState(false);
  const [humeNote, setHumeNote] = useState<string | null>(null);
  const [humeNoteIsError, setHumeNoteIsError] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [composition, setComposition] = useState<BodyCompositionModel>(() => buildBodyComposition({}));
  const retained = useRef<{
    userId: string | null;
    metrics: Parameters<typeof buildBodyComposition>[0]['metrics'];
    ageYears: number | null;
    items: DashboardItem[];
    sawContext: boolean;
    sawDashboard: boolean;
  }>({ userId, metrics: null, ageYears: null, items: [], sawContext: false, sawDashboard: false });

  const load = useCallback(async () => {
    const ownerId = userIdRef.current;
    if (retained.current.userId === null) retained.current.userId = ownerId;
    const stillOwner = () => retained.current.userId === ownerId && userIdRef.current === ownerId;
    let contextMetrics: Parameters<typeof buildBodyComposition>[0]['metrics'] = null;
    let ageYears: number | null = null;
    let dashboardItems: DashboardItem[] = [];
    let cached: Awaited<ReturnType<typeof getCachedHealthKitSummary>> = null;
    let contextSucceeded = false;
    let dashboardSucceeded = false;
    let usedRetainedContext = false;
    let usedRetainedDashboard = false;
    try {
      cached = await getCachedHealthKitSummary();
      if (!stillOwner()) return;
      try {
        const context = await getHealthContextApi();
        if (!stillOwner()) return;
        contextMetrics = context.context?.metrics ?? null;
        ageYears = context.context?.characteristics?.age_years ?? null;
        retained.current.metrics = contextMetrics;
        retained.current.ageYears = ageYears;
        retained.current.sawContext = true;
        retained.current.userId = ownerId;
        contextSucceeded = true;
      } catch {
        // A failed refresh keeps window averages for this signed-in user only.
        if (stillOwner() && retained.current.sawContext) {
          contextMetrics = retained.current.metrics;
          ageYears = retained.current.ageYears;
          usedRetainedContext = true;
        }
      }
      if (!stillOwner()) return;
      try {
        const res = await getHealthDashboardApi();
        if (!stillOwner()) return;
        const nextGroups = res.dashboard?.groups || [];
        setGroups(nextGroups);
        dashboardItems = nextGroups.flatMap((group) => group.items);
        retained.current.items = dashboardItems;
        retained.current.sawDashboard = true;
        retained.current.userId = ownerId;
        setNote(null);
        setNoteIsError(false);
        dashboardSucceeded = true;
      } catch (err) {
        if (!stillOwner()) return;
        if (retained.current.sawDashboard) {
          dashboardItems = retained.current.items;
          usedRetainedDashboard = true;
          if (!isNotFoundError(err)) {
            setNoteIsError(true);
            setNote(err instanceof Error ? err.message : 'Health dashboard could not load.');
          }
        } else if (isNotFoundError(err)) {
          const phoneGroups = localDashboardGroups(cached);
          setGroups(phoneGroups);
          dashboardItems = phoneGroups.flatMap((group) => group.items);
          setNoteIsError(false);
          setNote(
            'Showing Apple Health saved on this phone, including weight, body fat, and lean mass after you sync.',
          );
        } else {
          setNoteIsError(true);
          setNote(err instanceof Error ? err.message : 'Health dashboard could not load.');
        }
      }
      if (!stillOwner()) return;
      setComposition(
        buildBodyComposition({
          metrics: contextMetrics,
          extraMetrics: dashboardItems,
          ageYears,
          summary: cached,
          preferSummaryLatest: !contextSucceeded && !dashboardSucceeded && (usedRetainedContext || usedRetainedDashboard),
          dashboardOverridesLatest: dashboardSucceeded && usedRetainedContext,
        }),
      );
    } finally {
      if (stillOwner()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (retained.current.userId === userId) return;
    retained.current = {
      userId,
      metrics: null,
      ageYears: null,
      items: [],
      sawContext: false,
      sawDashboard: false,
    };
    setComposition(buildBodyComposition({}));
    setGroups([]);
    setNote(null);
    setNoteIsError(false);
    setHumeNote(null);
    setHumeNoteIsError(false);
    setLoading(true);
    void load();
  }, [userId, load]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        await syncHealthKitIfStale();
        if (!cancelled) await load();
      })();
      return () => {
        cancelled = true;
      };
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      const cached = await getCachedHealthKitSummary();
      if (cached?.authorized) await refreshAuthorizedHealthKit(cached);
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={styles.title}>Health</Text>
        <Text style={styles.subtitle}>
          Apple Health readings from scales like Hume, vitals, nutrition, symptoms, and clinical records. Quest and
          Labcorp labs sync under Connect accounts. Trends compare the recent window with the 30-day window.
        </Text>
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.primaryBtn}
            disabled={syncing}
            onPress={async () => {
              setSyncing(true);
              setHumeNoteIsError(false);
              setHumeNote('Reading weight, body fat, and lean mass from Apple Health…');
              try {
                const next = await syncHumeScale();
                await load();
                setHumeNoteIsError(false);
                setHumeNote(next.humeMessage || next.note || 'Apple Health sync finished.');
              } catch (err) {
                setHumeNoteIsError(true);
                setHumeNote(err instanceof Error ? err.message : 'Hume scale sync failed.');
              } finally {
                setSyncing(false);
              }
            }}
          >
            {syncing ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="body-outline" size={16} color="#FFFFFF" />}
            <Text style={styles.primaryText}>{syncing ? 'Syncing…' : 'Sync Hume scale'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.navigate('Overview', { openHealth: true })}>
            <Text style={styles.secondaryText}>Sync Apple Health</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.actions}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.navigate('Connect')}>
            <Text style={styles.secondaryText}>Connect accounts</Text>
          </TouchableOpacity>
        </View>
        {humeNote ? <Text style={humeNoteIsError ? styles.note : styles.noteInfo}>{humeNote}</Text> : null}
        {note ? <Text style={noteIsError ? styles.note : styles.noteInfo}>{note}</Text> : null}
        {loading ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: 24 }} />
        ) : (
          <>
            <BodyCompositionCard model={composition} />
            {groups.map((group) => (
              <View key={group.id} style={styles.card}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                {group.items.map((item) => (
                  <MetricRow key={item.id} item={item} />
                ))}
              </View>
            ))}
            <View style={styles.disclaimerCard}>
              <Text style={styles.disclaimerTitle}>Educational Wellness Information</Text>
              <Text style={styles.disclaimerText}>{NON_MEDICAL_DISCLAIMER}</Text>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 18, paddingBottom: 36, gap: 12 },
  title: { fontSize: 28, fontWeight: '700', color: COLORS.ink },
  subtitle: { fontSize: 14, lineHeight: 20, color: COLORS.muted },
  actions: { flexDirection: 'row', gap: 10 },
  primaryBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  secondaryBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  secondaryText: { color: COLORS.primary, fontWeight: '700', fontSize: 14 },
  note: { color: COLORS.danger, fontSize: 13, lineHeight: 18 },
  noteInfo: { color: COLORS.primaryDark, fontSize: 13, lineHeight: 18 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  groupTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.primary,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  rowLabel: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  rowMeta: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  rowDetail: { fontSize: 12, color: COLORS.primaryDark, marginTop: 2 },
  rowValue: { fontSize: 18, fontWeight: '700', color: COLORS.primaryDark },
  rowEmpty: { color: COLORS.muted },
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
