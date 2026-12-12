import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, NON_MEDICAL_DISCLAIMER } from '../config/env';
import {
  getLabResultsApi,
  getNotificationPrefsApi,
  LabResultPanel,
  triggerLabReadyNotificationApi,
  updateNotificationPrefsApi,
} from '../services/api';
import { DEMO_LAB_EXPLANATION, isDemoLabPanel } from '../services/labPanels';
import {
  registerForLabNotificationsAsync,
  scheduleLocalLabPreviewNotificationAsync,
} from '../services/notifications';

export const LabsScreen: React.FC = () => {
  const [results, setResults] = useState<LabResultPanel[]>([]);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [testingNotify, setTestingNotify] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const loadLabs = useCallback(async () => {
    try {
      const [labsRes, prefsRes] = await Promise.allSettled([
        getLabResultsApi(),
        getNotificationPrefsApi(),
      ]);
      if (labsRes.status === 'fulfilled') {
        setResults(labsRes.value.results || []);
      }
      if (prefsRes.status === 'fulfilled' && prefsRes.value.preferences) {
        setAlertsEnabled(Boolean(prefsRes.value.preferences.lab_alerts_enabled));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLabs();
  }, [loadLabs]);

  const onToggleAlerts = async (next: boolean) => {
    setAlertsEnabled(next);
    setStatusNote(null);
    try {
      if (next) {
        const reg = await registerForLabNotificationsAsync();
        setStatusNote(reg.note);
      }
      await updateNotificationPrefsApi(next);
      if (!next) {
        setStatusNote('Lab result push notifications paused.');
      }
    } catch (err) {
      setAlertsEnabled(!next);
      setStatusNote(err instanceof Error ? err.message : 'Could not update alert preference.');
    }
  };

  const onSendTestAlert = async () => {
    setTestingNotify(true);
    setStatusNote(null);
    try {
      const reg = await registerForLabNotificationsAsync();
      const res = await triggerLabReadyNotificationApi('Preventive Biomarker Panel', true);
      await scheduleLocalLabPreviewNotificationAsync('Preventive Biomarker Panel');
      await loadLabs();
      setStatusNote(
        res.delivery?.sent
          ? 'Lab-ready push notification sent to your device.'
          : reg.note || 'Local lab-ready notification preview delivered.',
      );
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Could not deliver test alert.');
    } finally {
      setTestingNotify(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadLabs();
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
        <Text style={styles.title}>Lab Results & Alerts</Text>
        <Text style={styles.subtitle}>
          Educational biomarker summaries reviewed by independent licensed clinicians.
        </Text>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.cardTitle}>Lab Result Push Alerts</Text>
              <Text style={styles.cardSub}>
                Get notified as soon as a preventive lab summary is ready. Alert banners never display
                sensitive health values.
              </Text>
            </View>
            <Switch
              value={alertsEnabled}
              onValueChange={onToggleAlerts}
              trackColor={{ false: '#C6D1CD', true: COLORS.primary }}
            />
          </View>

          {statusNote ? <Text style={styles.statusNote}>{statusNote}</Text> : null}

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={onSendTestAlert}
            disabled={testingNotify}
          >
            {testingNotify ? (
              <ActivityIndicator color={COLORS.primary} />
            ) : (
              <>
                <Ionicons name="notifications-outline" size={18} color={COLORS.primary} />
                <Text style={styles.secondaryBtnText}>Preview Lab Result Notification</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={COLORS.primary} size="large" />
          </View>
        ) : results.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No Lab Summaries Yet</Text>
            <Text style={styles.cardSub}>
              Once your Florida preventive bloodwork panel is completed and reviewed by a licensed
              clinician, your biomarker summary will appear here.
            </Text>
          </View>
        ) : (
          results.map((panel) => (
            <View key={panel.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.panelTitle}>{panel.panel_name}</Text>
                <Text style={styles.statusPill}>{panel.status}</Text>
              </View>
              {panel.clinician_name ? (
                <Text style={styles.metaText}>Reviewed by: {panel.clinician_name}</Text>
              ) : null}
              {panel.collected_at ? (
                <Text style={styles.metaText}>Date: {panel.collected_at}</Text>
              ) : null}
              {isDemoLabPanel(panel) ? (
                <Text style={styles.demoBanner}>{DEMO_LAB_EXPLANATION}</Text>
              ) : null}
              {panel.summary_note && !isDemoLabPanel(panel) ? (
                <Text style={styles.summaryNote}>{panel.summary_note}</Text>
              ) : null}

              {panel.biomarkers.map((marker, idx) => (
                <View key={`${panel.id}-${marker.name}-${idx}`} style={styles.markerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.markerName}>{marker.name}</Text>
                    {marker.reference_range ? (
                      <Text style={styles.markerRange}>Ref range: {marker.reference_range}</Text>
                    ) : null}
                    {marker.educational_note ? (
                      <Text style={styles.markerNote}>{marker.educational_note}</Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.markerValue}>
                      {marker.value || '—'} {marker.unit || ''}
                    </Text>
                    <Text style={styles.markerStatus}>{marker.status.replace('_', ' ')}</Text>
                  </View>
                </View>
              ))}
            </View>
          ))
        )}

        <View style={styles.disclaimerBox}>
          <Text style={styles.disclaimerText}>{NON_MEDICAL_DISCLAIMER}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 18, paddingBottom: 36, gap: 14 },
  title: { fontSize: 28, fontWeight: '700', color: COLORS.ink },
  subtitle: { fontSize: 14, color: COLORS.muted, marginBottom: 4 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink, marginBottom: 4 },
  cardSub: { fontSize: 13, lineHeight: 19, color: COLORS.muted },
  statusNote: { fontSize: 12, color: COLORS.primary, marginTop: 10, fontWeight: '600' },
  secondaryBtn: {
    marginTop: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.mint,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtnText: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  center: { paddingVertical: 32, alignItems: 'center' },
  panelTitle: { fontSize: 17, fontWeight: '700', color: COLORS.ink, flex: 1, paddingRight: 8 },
  statusPill: {
    backgroundColor: COLORS.mint,
    color: COLORS.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
    textTransform: 'capitalize',
  },
  metaText: { fontSize: 12, color: COLORS.muted, marginTop: 4 },
  summaryNote: { fontSize: 13, color: COLORS.ink, marginTop: 10, lineHeight: 19 },
  demoBanner: {
    fontSize: 13,
    color: COLORS.primaryDark,
    marginTop: 10,
    lineHeight: 19,
    backgroundColor: COLORS.mint,
    padding: 10,
    borderRadius: 10,
  },
  markerRow: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  markerName: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  markerRange: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  markerNote: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  markerValue: { fontSize: 15, fontWeight: '700', color: COLORS.primaryDark },
  markerStatus: { fontSize: 11, color: COLORS.primaryLight, textTransform: 'capitalize', marginTop: 2 },
  disclaimerBox: {
    backgroundColor: COLORS.mint,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  disclaimerText: { fontSize: 12, lineHeight: 18, color: COLORS.ink },
});
