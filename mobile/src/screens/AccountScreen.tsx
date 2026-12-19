import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { PrivacyModal } from '../components/PrivacyModal';
import { COLORS, ENV, NON_MEDICAL_DISCLAIMER } from '../config/env';
import { useAuth } from '../context/AuthContext';
import { getNotificationPrefsApi, updateNotificationPrefsApi } from '../services/api';
import { registerForLabNotificationsAsync } from '../services/notifications';

export const AccountScreen: React.FC = () => {
  const {
    user,
    faceIdEnabled,
    biometricLabel,
    biometricEnrolled,
    toggleFaceId,
    signOut,
    deleteAccount,
  } = useAuth();
  const navigation = useNavigation<any>();

  const [labAlertsEnabled, setLabAlertsEnabled] = useState(true);
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    getNotificationPrefsApi()
      .then((res) => {
        if (res.preferences) {
          setLabAlertsEnabled(Boolean(res.preferences.lab_alerts_enabled));
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleFaceId = async (val: boolean) => {
    setStatusMsg(null);
    const res = await toggleFaceId(val);
    if (!res.success) {
      Alert.alert(biometricLabel, res.error || `Unable to update ${biometricLabel}.`);
    } else {
      setStatusMsg(val ? `${biometricLabel} login enabled.` : `${biometricLabel} login disabled.`);
    }
  };

  const handleToggleNotifications = async (val: boolean) => {
    setLabAlertsEnabled(val);
    setStatusMsg(null);
    try {
      if (val) {
        const reg = await registerForLabNotificationsAsync();
        setStatusMsg(reg.note);
      }
      await updateNotificationPrefsApi(val);
    } catch (err) {
      setLabAlertsEnabled(!val);
      setStatusMsg(err instanceof Error ? err.message : 'Unable to update notification preferences.');
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      const res = await deleteAccount();
      if (!res.success) {
        Alert.alert('Account Deletion', res.error || 'Could not delete your account.');
      } else {
        setDeleteModalVisible(false);
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>Account & Privacy</Text>

        <View style={styles.card}>
          <View style={styles.profileHeader}>
            <View style={styles.avatar}>
              <Text style={styles.avatarInitial}>
                {(user?.name || user?.email || 'M').slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{user?.name || 'MedAI Member'}</Text>
              <Text style={styles.email}>{user?.email}</Text>
              <Text style={styles.regionPill}>{ENV.REGION} Launch Preview</Text>
            </View>
          </View>
        </View>

        {statusMsg ? (
          <View style={styles.statusBanner}>
            <Text style={styles.statusText}>{statusMsg}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionHeader}>Security & Native Integrations</Text>

          <View style={styles.settingRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.settingTitle}>{biometricLabel} Login</Text>
              <Text style={styles.settingSub}>
                {biometricEnrolled
                  ? `Unlock MedAI quickly with ${biometricLabel}.`
                  : `${biometricLabel} is not enrolled on this device.`}
              </Text>
            </View>
            <Switch
              value={faceIdEnabled}
              onValueChange={handleToggleFaceId}
              disabled={!biometricEnrolled}
              trackColor={{ false: '#C6D1CD', true: COLORS.primary }}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.settingRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.settingTitle}>Lab Result Push Alerts</Text>
              <Text style={styles.settingSub}>
                Receive a private notification when new lab summaries arrive.
              </Text>
            </View>
            <Switch
              value={labAlertsEnabled}
              onValueChange={handleToggleNotifications}
              trackColor={{ false: '#C6D1CD', true: COLORS.primary }}
            />
          </View>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.actionRow}
            onPress={() => navigation.navigate('Portal', { initialPath: '/caregiver' })}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.settingTitle}>Caregiver Mode</Text>
              <Text style={styles.settingSub}>
                Switch family profiles, keep one medication list, and share a visit update.
              </Text>
            </View>
            <Text style={styles.actionLink}>Open</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity style={styles.actionRow} onPress={() => navigation.navigate('Connect')}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingTitle}>Connect accounts</Text>
              <Text style={styles.settingSub}>
                Apple Health, Quest, Labcorp, Function Health, and Epic MyChart.
              </Text>
            </View>
            <Text style={styles.actionLink}>Open</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.actionRow}
            onPress={() => navigation.navigate('Overview', { openHealth: true })}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.settingTitle}>Connect Apple Health</Text>
              <Text style={styles.settingSub}>
                Read-only access for activity, vitals, sleep, cycle, workouts, labs, and records. Private to your account.
              </Text>
            </View>
            <Text style={styles.actionLink}>Open</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionHeader}>Legal & Transparency</Text>
          <TouchableOpacity style={styles.actionRow} onPress={() => setPrivacyVisible(true)}>
            <Text style={styles.settingTitle}>Privacy Notice, Terms & Disclaimers</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.muted} />
          </TouchableOpacity>
          <Text style={styles.disclaimerInline}>{NON_MEDICAL_DISCLAIMER}</Text>
        </View>

        <TouchableOpacity style={styles.signOutBtn} onPress={signOut}>
          <Ionicons name="log-out-outline" size={18} color={COLORS.ink} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        <View style={styles.dangerCard}>
          <Text style={styles.dangerTitle}>Delete Account</Text>
          <Text style={styles.dangerSub}>
            Permanently delete your MedAI account, synced Apple Health entries, lab summaries, push
            notification tokens, and messages. This action cannot be undone.
          </Text>
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => {
              setConfirmText('');
              setDeleteModalVisible(true);
            }}
          >
            <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
            <Text style={styles.deleteBtnText}>Delete Account Permanently</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <PrivacyModal visible={privacyVisible} onClose={() => setPrivacyVisible(false)} />

      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteModalVisible(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Delete MedAI Account?</Text>
            <Text style={styles.modalBody}>
              This permanently removes {user?.email} and all associated data from MedAI servers and
              this device. Type DELETE to confirm.
            </Text>
            <TextInput
              style={styles.modalInput}
              value={confirmText}
              onChangeText={setConfirmText}
              placeholder="Type DELETE"
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={() => setDeleteModalVisible(false)}
                disabled={deleting}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.modalConfirm,
                  (deleting || confirmText.trim().toUpperCase() !== 'DELETE') && { opacity: 0.45 },
                ]}
                onPress={handleConfirmDelete}
                disabled={deleting || confirmText.trim().toUpperCase() !== 'DELETE'}
              >
                {deleting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalConfirmText}>Delete Account</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  scroll: { padding: 18, paddingBottom: 40, gap: 16 },
  title: { fontSize: 28, fontWeight: '700', color: COLORS.ink },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: { color: '#FFFFFF', fontSize: 22, fontWeight: '700' },
  name: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  email: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  regionPill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    backgroundColor: COLORS.mint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  statusBanner: {
    backgroundColor: COLORS.mint,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statusText: { fontSize: 13, color: COLORS.primaryDark, fontWeight: '600' },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    color: COLORS.muted,
    marginBottom: 12,
  },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  settingTitle: { fontSize: 15, fontWeight: '600', color: COLORS.ink },
  settingSub: { fontSize: 12, color: COLORS.muted, marginTop: 2, lineHeight: 17 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 12 },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  actionLink: { fontSize: 14, fontWeight: '700', color: COLORS.primary },
  disclaimerInline: { fontSize: 12, color: COLORS.muted, marginTop: 12, lineHeight: 18 },
  signOutBtn: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  signOutText: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  dangerCard: {
    backgroundColor: COLORS.dangerBg,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E9B9B0',
  },
  dangerTitle: { fontSize: 16, fontWeight: '700', color: COLORS.danger },
  dangerSub: { fontSize: 13, lineHeight: 19, color: COLORS.ink, marginTop: 6, marginBottom: 14 },
  deleteBtn: {
    backgroundColor: COLORS.danger,
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 32, 29, 0.55)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { backgroundColor: COLORS.card, borderRadius: 18, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  modalBody: { fontSize: 13, lineHeight: 19, color: COLORS.muted, marginTop: 8, marginBottom: 14 },
  modalInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: COLORS.ink,
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  modalCancel: { paddingHorizontal: 14, paddingVertical: 10 },
  modalCancelText: { fontSize: 15, fontWeight: '600', color: COLORS.muted },
  modalConfirm: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalConfirmText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
