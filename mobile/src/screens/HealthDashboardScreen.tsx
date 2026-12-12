import React, { useCallback, useState } from 'react';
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
import { COLORS } from '../config/env';
import { DashboardGroup, DashboardItem, getHealthDashboardApi, isNotFoundError } from '../services/api';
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

const PHONE_NOTE =
  'Showing Apple Health saved on this phone, including Hume weight, body fat, and lean mass after you sync.';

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

function hasPresentMetrics(groups: DashboardGroup[]): boolean {
  return groups.some((group) => group.items.some((item) => item.present));
}

export const HealthDashboardScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const [groups, setGroups] = useState<DashboardGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [noteIsError, setNoteIsError] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const paintPhoneReadings = useCallback(async (message: string, asError = false) => {
    const cached = await getCachedHealthKitSummary();
    setGroups(localDashboardGroups(cached));
    setNoteIsError(asError);
    setNote(message);
  }, []);

  const load = useCallback(async () => {
    // Never leave the tab blank or stuck on a raw API string like "Not Found".
    const cached = await getCachedHealthKitSummary();
    setGroups(localDashboardGroups(cached));

    try {
      const res = await getHealthDashboardApi();
      const remote = res.dashboard?.groups || [];
      if (hasPresentMetrics(remote)) {
        setGroups(remote);
        setNote(null);
        setNoteIsError(false);
      } else {
        setNoteIsError(false);
        setNote(PHONE_NOTE);
      }
    } catch (err) {
      const message =
        isNotFoundError(err) || (err instanceof Error && /not\s*found/i.test(err.message))
          ? PHONE_NOTE
          : err instanceof Error && err.message
            ? `Could not reach the health chart. ${PHONE_NOTE}`
            : PHONE_NOTE;
      await paintPhoneReadings(message, false);
    } finally {
      setLoading(false);
    }
  }, [paintPhoneReadings]);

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
              try {
                await syncHumeScale();
                await load();
              } finally {
                setSyncing(false);
              }
            }}
          >
            <Ionicons name="body-outline" size={16} color="#FFFFFF" />
            <Text style={styles.primaryText}>{syncing ? 'Syncing…' : 'Sync Hume scale'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => navigation.navigate('Overview', { openHealth: true })}
          >
            <Text style={styles.secondaryText}>Sync Apple Health</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.actions}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => navigation.navigate('Connect')}>
            <Text style={styles.secondaryText}>Connect accounts</Text>
          </TouchableOpacity>
        </View>
        {note ? <Text style={noteIsError ? styles.note : styles.noteInfo}>{note}</Text> : null}
        {loading ? (
          <ActivityIndicator color={COLORS.primary} style={{ marginTop: 24 }} />
        ) : (
          groups.map((group) => (
            <View key={group.id} style={styles.card}>
              <Text style={styles.groupTitle}>{group.title}</Text>
              {group.items.map((item) => (
                <MetricRow key={item.id} item={item} />
              ))}
            </View>
          ))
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
});
