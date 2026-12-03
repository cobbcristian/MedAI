import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';

export interface BiometricCapability {
  available: boolean;
  enrolled: boolean;
  label: string;
}

export async function getBiometricCapability(): Promise<BiometricCapability> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();

    let label = Platform.OS === 'ios' ? 'Face ID' : 'Biometrics';
    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
      label = Platform.OS === 'ios' ? 'Face ID' : 'Face Unlock';
    } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
      label = Platform.OS === 'ios' ? 'Touch ID' : 'Fingerprint';
    }

    return {
      available: hasHardware,
      enrolled: hasHardware && isEnrolled,
      label,
    };
  } catch {
    return {
      available: false,
      enrolled: false,
      label: Platform.OS === 'ios' ? 'Face ID' : 'Biometrics',
    };
  }
}

export async function authenticateWithBiometrics(
  promptMessage = 'Unlock your MedAI membership with Face ID',
): Promise<{ success: boolean; error?: string }> {
  try {
    const cap = await getBiometricCapability();
    if (!cap.enrolled) {
      return {
        success: false,
        error: `${cap.label} is not set up on this device. You can enable it in iOS Settings.`,
      };
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Use Password',
      disableDeviceFallback: false,
      fallbackLabel: 'Use Passcode',
    });

    if (result.success) {
      return { success: true };
    }
    return {
      success: false,
      error: result.error === 'user_cancel' ? 'Authentication cancelled' : 'Biometric authentication failed',
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unable to verify Face ID',
    };
  }
}
