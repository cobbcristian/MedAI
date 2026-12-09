import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../config/env';
import { currentIosVersion, readPlanForIos } from '../services/healthkitCatalog';
import { connectAndSyncHealthKit, type HealthKitSummary } from '../services/healthkit';

interface AppleHealthScreenProps {
  visible: boolean;
  summary: HealthKitSummary | null;
  onClose: () => void;
  onSynced: (summary: HealthKitSummary) => void;
}

const READS = [
  'Activity, steps, workouts, and mobility',
  'Heart, blood oxygen, respiratory rate, and other vitals',
  'Sleep, mindfulness, and state of mind',
  'Body measurements, nutrition, and cycle tracking',
  'Hearing, ECG classification, and symptoms',
  'Clinical records you have in Health: allergies, conditions, labs, medications, immunizations, procedures, vitals, and coverage',
  'Profile details such as age, sex, blood type, skin type, and wheelchair use',
];

function formatSynced(iso: string | null | undefined): string {
  if (!iso) return 'Not synced yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not synced yet';
  return date.toLocaleString();
}

export const AppleHealthScreen: React.FC<AppleHealthScreenProps> = ({
  visible,
  summary,
  onClose,
  onSynced,
}) => {
  const [syncing, setSyncing] = useState(false);
  const [latest, setLatest] = useState<HealthKitSummary | null>(summary);
  const plan = useMemo(() => readPlanForIos(currentIosVersion()), []);

  const shown = latest ?? summary;
  const connected = Boolean(shown?.authorized);

  const connect = async () => {
    setSyncing(true);
    const previous = latest ?? summary;
    try {
      // If access was already granted, only re-read. Calling requestAuthorization
      // again on current iOS can kill the app even when permissions are Full Access.
      const next = await connectAndSyncHealthKit(true, {
        skipAuthorization: Boolean(previous?.authorized),
      });
      const shownNext =
        next.authorized || !previous?.authorized
          ? next
          : { ...previous, note: next.note || previous.note };
      setLatest(shownNext);
      onSynced(shownNext);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.title}>Connect Apple Health</Text>
          <TouchableOpacity onPress={onClose} accessibilityLabel="Close Apple Health">
            <Text style={styles.close}>Done</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.lead}>
            MedAI asks Apple for read access in one permission sheet, then uses a short summary so answers can
            reflect your recent health data.
          </Text>

          <Text style={styles.section}>What MedAI reads</Text>
          {READS.map((line) => (
            <View key={line} style={styles.bulletRow}>
              <Ionicons name="checkmark-circle" size={16} color={COLORS.primary} />
              <Text style={styles.bullet}>{line}</Text>
            </View>
          ))}
          <Text style={styles.note}>
            On this iOS version the sheet includes {plan.toRead.length} data types. Medications and vision
            prescriptions use Apple’s separate prompts when that iOS version supports them. Types added in a newer
            iOS release are skipped instead of crashing.
          </Text>

          <Text style={styles.section}>Why</Text>
          <Text style={styles.paragraph}>
            Recent values, 7-day and 30-day trends, sleep, workouts, cycle, labs, medications, and conditions give
            MedAI’s educational companion context. MedAI does not diagnose or replace a clinician.
          </Text>

          <Text style={styles.section}>Privacy</Text>
          <Text style={styles.paragraph}>
            Access is read-only. MedAI does not write to Apple Health, sell this data, or use it for advertising.
            The summary stays in your MedAI account so answers can use it. Raw ECG waveforms, heartbeat series, GPS
            workout routes, audiogram curves, and your exact birth date are not uploaded — age in years is sent
            instead of a birth date. You can turn access off in the Health app, and deleting your MedAI account
            removes the stored summary.
          </Text>

          <View style={styles.statusCard}>
            <Text style={styles.statusTitle}>{connected ? 'Connected' : 'Not connected'}</Text>
            <Text style={styles.statusLine}>Last sync: {formatSynced(shown?.lastSyncedAt)}</Text>
            <Text style={styles.statusLine}>
              Types in the last request: {shown?.typesRequested ?? plan.toRead.length}
            </Text>
            <Text style={styles.statusLine}>
              Summaries ready: {shown?.metricsWithData ?? 0}
            </Text>
            {shown?.note ? <Text style={styles.statusNote}>{shown.note}</Text> : null}
          </View>

          <TouchableOpacity
            style={[styles.button, syncing && styles.buttonBusy]}
            onPress={connect}
            disabled={syncing}
            accessibilityLabel={connected ? 'Sync Apple Health' : 'Connect Apple Health'}
          >
            {syncing ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="heart-outline" size={18} color="#FFFFFF" />
                <Text style={styles.buttonText}>{connected ? 'Sync Apple Health' : 'Connect Apple Health'}</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.cream },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  title: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  close: { fontSize: 16, fontWeight: '600', color: COLORS.primary },
  body: { padding: 20, paddingBottom: 36 },
  lead: { fontSize: 15, lineHeight: 22, color: COLORS.ink },
  section: {
    marginTop: 22,
    marginBottom: 8,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.primary,
  },
  bulletRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginBottom: 8 },
  bullet: { flex: 1, fontSize: 14, lineHeight: 20, color: COLORS.ink },
  note: { marginTop: 6, fontSize: 13, lineHeight: 19, color: COLORS.muted },
  paragraph: { fontSize: 14, lineHeight: 21, color: COLORS.muted },
  statusCard: {
    marginTop: 22,
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statusTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink, marginBottom: 6 },
  statusLine: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  statusNote: { marginTop: 10, fontSize: 13, lineHeight: 18, color: COLORS.primaryDark },
  button: {
    marginTop: 16,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonBusy: { opacity: 0.7 },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
