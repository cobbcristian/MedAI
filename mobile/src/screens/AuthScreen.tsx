import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PrivacyModal } from '../components/PrivacyModal';
import { COLORS, ENV, NON_MEDICAL_DISCLAIMER } from '../config/env';
import { useAuth } from '../context/AuthContext';

export const AuthScreen: React.FC = () => {
  const {
    signIn,
    signUp,
    signInWithFaceId,
    faceIdReadyToUnlock,
    biometricLabel,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [privacyVisible, setPrivacyVisible] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }
    if (mode === 'signup') {
      if (name.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
    }

    setBusy(true);
    try {
      const res =
        mode === 'signup'
          ? await signUp(name.trim(), email.trim(), password)
          : await signIn(email.trim(), password);
      if (!res.success) {
        setError(res.error || 'Authentication failed. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFaceId = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await signInWithFaceId();
      if (!res.success) {
        setError(res.error || `Unable to unlock with ${biometricLabel}.`);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <View style={styles.badge}>
              <View style={styles.badgeDot} />
              <Text style={styles.badgeText}>{ENV.REGION} Preventive Health Membership</Text>
            </View>
            <Text style={styles.brand}>MedAI</Text>
            <Text style={styles.tagline}>Know more. Live better. Stay ahead.</Text>
            <Text style={styles.subtitle}>
              Track preventive lab summaries, sync Apple Health trends, and stay informed with
              clinician-reviewed wellness updates.
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.tabs}>
              <TouchableOpacity
                style={[styles.tab, mode === 'signin' && styles.tabActive]}
                onPress={() => {
                  setMode('signin');
                  setError(null);
                }}
              >
                <Text style={[styles.tabText, mode === 'signin' && styles.tabTextActive]}>Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tab, mode === 'signup' && styles.tabActive]}
                onPress={() => {
                  setMode('signup');
                  setError(null);
                }}
              >
                <Text style={[styles.tabText, mode === 'signup' && styles.tabTextActive]}>
                  Create Account
                </Text>
              </TouchableOpacity>
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={18} color={COLORS.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {mode === 'signup' ? (
              <View style={styles.field}>
                <Text style={styles.label}>Full Name</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Alex Rivera"
                  placeholderTextColor="#8B9A95"
                  value={name}
                  onChangeText={setName}
                  autoCapitalize="words"
                />
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>Email Address</Text>
              <TextInput
                style={styles.input}
                placeholder="you@example.com"
                placeholderTextColor="#8B9A95"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                style={styles.input}
                placeholder="Minimum 6 characters"
                placeholderTextColor="#8B9A95"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
              />
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, busy && styles.btnDisabled]}
              onPress={handleSubmit}
              disabled={busy}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {mode === 'signin' ? 'Sign In' : 'Create Account'}
                </Text>
              )}
            </TouchableOpacity>

            {mode === 'signin' && faceIdReadyToUnlock ? (
              <TouchableOpacity
                style={styles.faceIdBtn}
                onPress={handleFaceId}
                disabled={busy}
              >
                <Ionicons name="scan-outline" size={20} color={COLORS.primary} />
                <Text style={styles.faceIdText}>Sign in with {biometricLabel}</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity onPress={() => setPrivacyVisible(true)} style={styles.privacyLink}>
              <Text style={styles.privacyLinkText}>Privacy Notice, Terms & Data Controls</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>{NON_MEDICAL_DISCLAIMER}</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <PrivacyModal visible={privacyVisible} onClose={() => setPrivacyVisible(false)} />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.primaryDark },
  scroll: { padding: 20, paddingBottom: 36 },
  hero: { paddingTop: 12, paddingBottom: 24 },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 14,
  },
  badgeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.sun },
  badgeText: { color: '#F4F7F6', fontSize: 12, fontWeight: '600' },
  brand: { color: '#FFFFFF', fontSize: 40, fontWeight: '700', letterSpacing: -1 },
  tagline: { color: COLORS.sun, fontSize: 17, fontWeight: '600', marginTop: 4 },
  subtitle: { color: '#B7CFC8', fontSize: 14, lineHeight: 20, marginTop: 8 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: 'center' },
  tabActive: { backgroundColor: COLORS.card },
  tabText: { fontSize: 14, fontWeight: '600', color: COLORS.muted },
  tabTextActive: { color: COLORS.primary },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.dangerBg,
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  errorText: { flex: 1, fontSize: 13, color: COLORS.danger },
  field: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '600', color: COLORS.ink, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.ink,
    backgroundColor: '#FFFFFF',
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 6,
  },
  btnDisabled: { opacity: 0.65 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  faceIdBtn: {
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.mint,
  },
  faceIdText: { color: COLORS.primary, fontSize: 15, fontWeight: '700' },
  privacyLink: { marginTop: 16, alignItems: 'center' },
  privacyLinkText: { color: COLORS.primary, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
  noticeBox: {
    marginTop: 18,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  noticeText: { color: '#C5DAD4', fontSize: 12, lineHeight: 18, textAlign: 'center' },
});
