import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, NON_MEDICAL_DISCLAIMER } from '../config/env';

interface PrivacyModalProps {
  visible: boolean;
  onClose: () => void;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({ visible, onClose }) => {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Privacy & Educational Notice</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>Done</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.sectionTitle}>Florida Consumer Preview</Text>
          <Text style={styles.paragraph}>
            MedAI is a consumer preventive-health membership platform launching first in Florida. Clinical
            lab orders and consultations are provided by independent licensed clinicians and accredited
            partner laboratories.
          </Text>

          <Text style={styles.sectionTitle}>Apple Health (HealthKit) Usage</Text>
          <Text style={styles.paragraph}>
            With your permission, MedAI reads your daily step count, heart rate, resting heart rate, and
            sleep duration from Apple Health to display personal wellness trends in your Health Hub.
            MedAI never writes to Apple Health, never sells your health data, and never uses Apple Health
            information for advertising or marketing.
          </Text>

          <Text style={styles.sectionTitle}>Face ID & Keychain Security</Text>
          <Text style={styles.paragraph}>
            When you enable Face ID sign-in, your refresh token is stored securely in the iOS Keychain
            and unlocked only after local biometric verification.
          </Text>

          <Text style={styles.sectionTitle}>Lab Result Push Alerts</Text>
          <Text style={styles.paragraph}>
            Push notifications notify you when a preventive lab summary is ready to review. Alert banners
            never include sensitive biomarker values or diagnostic information.
          </Text>

          <Text style={styles.sectionTitle}>Account & Data Deletion</Text>
          <Text style={styles.paragraph}>
            You can permanently delete your account and all synced HealthKit metrics, lab summaries, push
            tokens, and chat history at any time in Account & Privacy → Delete Account.
          </Text>

          <View style={styles.disclaimerBox}>
            <Text style={styles.disclaimerTitle}>Important Notice</Text>
            <Text style={styles.disclaimerText}>{NON_MEDICAL_DISCLAIMER}</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.cream },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  title: { fontSize: 18, fontWeight: '700', color: COLORS.ink },
  closeBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  closeText: { fontSize: 16, fontWeight: '600', color: COLORS.primary },
  body: { padding: 20, paddingBottom: 40 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.primary, marginTop: 18, marginBottom: 6 },
  paragraph: { fontSize: 14, lineHeight: 21, color: COLORS.muted },
  disclaimerBox: {
    marginTop: 24,
    padding: 16,
    borderRadius: 14,
    backgroundColor: COLORS.mint,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  disclaimerTitle: { fontSize: 14, fontWeight: '700', color: COLORS.primaryDark, marginBottom: 4 },
  disclaimerText: { fontSize: 13, lineHeight: 19, color: COLORS.ink },
});
