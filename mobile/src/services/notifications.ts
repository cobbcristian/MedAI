import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { registerPushTokenApi, unregisterPushTokenApi } from './api';
import { getStoredExpoPushToken, saveExpoPushToken } from './storage';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export interface PushRegistrationResult {
  granted: boolean;
  expoPushToken: string | null;
  registeredWithBackend: boolean;
  note: string;
}

export async function getNotificationPermissionStatus(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted';
}

export async function registerForLabNotificationsAsync(): Promise<PushRegistrationResult> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('lab-results', {
      name: 'Lab Result Updates',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;
  if (finalStatus !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: false,
        allowSound: true,
      },
    });
    finalStatus = requested.status;
  }

  if (finalStatus !== 'granted') {
    return {
      granted: false,
      expoPushToken: null,
      registeredWithBackend: false,
      note: 'Notifications permission was not granted. You can enable Lab Result Alerts in iOS Settings.',
    };
  }

  if (!Device.isDevice) {
    return {
      granted: true,
      expoPushToken: null,
      registeredWithBackend: false,
      note: 'Notifications enabled. Remote APNs push tokens require a physical iPhone; local lab alerts still work on Simulator.',
    };
  }

  try {
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    const tokenObj = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();
    const token = tokenObj.data;
    await saveExpoPushToken(token);
    await registerPushTokenApi(token, Device.modelName ?? 'iPhone', true);
    return {
      granted: true,
      expoPushToken: token,
      registeredWithBackend: true,
      note: 'Push alerts active for new preventive lab summaries.',
    };
  } catch (err) {
    return {
      granted: true,
      expoPushToken: null,
      registeredWithBackend: false,
      note: err instanceof Error ? err.message : 'Notification permission granted; push token sync pending.',
    };
  }
}

export async function unregisterDevicePushTokenAsync(): Promise<void> {
  try {
    const tok = await getStoredExpoPushToken();
    if (tok) {
      await unregisterPushTokenApi(tok);
    }
  } catch {
    // ignore cleanup failures
  }
}

export async function scheduleLocalLabPreviewNotificationAsync(
  panelName = 'Preventive Biomarker Panel',
): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'MedAI Lab Update',
      body: `Your ${panelName} summary is ready to view in your Health Hub.`,
      data: { type: 'lab_result_ready', screen: 'Labs' },
      sound: 'default',
    },
    trigger: null,
  });
}
