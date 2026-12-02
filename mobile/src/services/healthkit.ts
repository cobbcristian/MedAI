import { Platform } from 'react-native';
import type * as HealthKitTypes from '@kingstinct/react-native-healthkit';
import { getHealthKitCache, saveHealthKitCache } from './storage';
import { syncHealthKitApi } from './api';

export interface HealthKitSummary {
  available: boolean;
  authorized: boolean;
  steps: number | null;
  heartRateLatest: number | null;
  heartRateAvg: number | null;
  restingHeartRate: number | null;
  sleepHours: number | null;
  recordedDate: string;
  lastSyncedAt: string | null;
  note: string;
}

const READ_IDENTIFIERS: readonly HealthKitTypes.ObjectTypeIdentifier[] = [
  'HKQuantityTypeIdentifierStepCount',
  'HKQuantityTypeIdentifierHeartRate',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKCategoryTypeIdentifierSleepAnalysis',
];

const ASLEEP_VALUES = new Set<number>([1, 3, 4, 5]); // asleepUnspecified/asleep, asleepCore, asleepDeep, asleepREM

function getHealthKitModule(): typeof HealthKitTypes | null {
  if (Platform.OS !== 'ios') {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@kingstinct/react-native-healthkit') as typeof HealthKitTypes;
  } catch {
    return null;
  }
}

function mergeSleepHours(samples: readonly HealthKitTypes.CategorySample[]): number | null {
  const intervals = samples
    .filter((s) => ASLEEP_VALUES.has(Number(s.value)))
    .map((s) => ({
      start: new Date(s.startDate).getTime(),
      end: new Date(s.endDate).getTime(),
    }))
    .filter((i) => Number.isFinite(i.start) && Number.isFinite(i.end) && i.end > i.start)
    .sort((a, b) => a.start - b.start);

  if (!intervals.length) {
    return null;
  }

  const merged: Array<{ start: number; end: number }> = [intervals[0]];
  for (let i = 1; i < intervals.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = intervals[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }

  const totalMs = merged.reduce((acc, item) => acc + (item.end - item.start), 0);
  return Math.round((totalMs / 3_600_000) * 10) / 10;
}

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getCachedHealthKitSummary(): Promise<HealthKitSummary | null> {
  const raw = await getHealthKitCache();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as HealthKitSummary;
  } catch {
    return null;
  }
}

export async function connectAndSyncHealthKit(
  syncToBackend = true,
): Promise<HealthKitSummary> {
  const recordedDate = todayDateKey();
  const hk = getHealthKitModule();

  if (!hk) {
    return {
      available: false,
      authorized: false,
      steps: null,
      heartRateLatest: null,
      heartRateAvg: null,
      restingHeartRate: null,
      sleepHours: null,
      recordedDate,
      lastSyncedAt: null,
      note: 'Apple HealthKit is available on iOS builds with the HealthKit capability enabled.',
    };
  }

  try {
    const available = await hk.isHealthDataAvailableAsync();
    if (!available) {
      return {
        available: false,
        authorized: false,
        steps: null,
        heartRateLatest: null,
        heartRateAvg: null,
        restingHeartRate: null,
        sleepHours: null,
        recordedDate,
        lastSyncedAt: null,
        note: 'Apple Health data is not available on this device.',
      };
    }

    const granted = await hk.requestAuthorization({
      toRead: READ_IDENTIFIERS,
    });

    if (!granted) {
      return {
        available: true,
        authorized: false,
        steps: null,
        heartRateLatest: null,
        heartRateAvg: null,
        restingHeartRate: null,
        sleepHours: null,
        recordedDate,
        lastSyncedAt: null,
        note: 'Apple Health access was not granted. You can enable Steps, Heart Rate, and Sleep in the iOS Health app.',
      };
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const last24h = new Date(now.getTime() - 24 * 3_600_000);
    const last36h = new Date(now.getTime() - 36 * 3_600_000);

    const [stepsResult, hrStatsResult, restingHrSamples, sleepSamples] = await Promise.allSettled([
      hk.queryStatisticsForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], {
        filter: { date: { startDate: startOfToday, endDate: now } },
        unit: 'count',
      }),
      hk.queryStatisticsForQuantity('HKQuantityTypeIdentifierHeartRate', ['discreteAverage', 'mostRecent'], {
        filter: { date: { startDate: last24h, endDate: now } },
        unit: 'count/min',
      }),
      hk.queryQuantitySamples('HKQuantityTypeIdentifierRestingHeartRate', {
        limit: 1,
        ascending: false,
        unit: 'count/min',
      }),
      hk.queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
        limit: 100,
        ascending: false,
        filter: { date: { startDate: last36h, endDate: now } },
      }),
    ]);

    const stepsRaw =
      stepsResult.status === 'fulfilled' ? stepsResult.value.sumQuantity?.quantity : undefined;
    const steps = typeof stepsRaw === 'number' && Number.isFinite(stepsRaw) ? Math.round(stepsRaw) : null;

    const hrAvgRaw =
      hrStatsResult.status === 'fulfilled' ? hrStatsResult.value.averageQuantity?.quantity : undefined;
    const hrMostRecentRaw =
      hrStatsResult.status === 'fulfilled' ? hrStatsResult.value.mostRecentQuantity?.quantity : undefined;
    const heartRateAvg =
      typeof hrAvgRaw === 'number' && Number.isFinite(hrAvgRaw) ? Math.round(hrAvgRaw) : null;
    const heartRateLatest =
      typeof hrMostRecentRaw === 'number' && Number.isFinite(hrMostRecentRaw)
        ? Math.round(hrMostRecentRaw)
        : null;

    const restingSample =
      restingHrSamples.status === 'fulfilled' && restingHrSamples.value.length > 0
        ? restingHrSamples.value[0].quantity
        : undefined;
    const restingHeartRate =
      typeof restingSample === 'number' && Number.isFinite(restingSample)
        ? Math.round(restingSample)
        : null;

    const sleepHours =
      sleepSamples.status === 'fulfilled' ? mergeSleepHours(sleepSamples.value) : null;

    const syncedAt = new Date().toISOString();
    const summary: HealthKitSummary = {
      available: true,
      authorized: true,
      steps,
      heartRateLatest,
      heartRateAvg,
      restingHeartRate,
      sleepHours,
      recordedDate,
      lastSyncedAt: syncedAt,
      note:
        steps === null && heartRateLatest === null && sleepHours === null
          ? 'Connected to Apple Health. No recent steps, heart rate, or sleep entries found yet.'
          : 'Synced from Apple Health (read-only).',
    };

    await saveHealthKitCache(JSON.stringify(summary));

    if (syncToBackend && (steps !== null || heartRateAvg !== null || restingHeartRate !== null || sleepHours !== null)) {
      try {
        await syncHealthKitApi({
          recorded_date: recordedDate,
          steps,
          heart_rate_avg: heartRateAvg,
          heart_rate_resting: restingHeartRate,
          sleep_hours: sleepHours,
        });
      } catch {
        // local HealthKit data still displays cleanly if network is momentarily unavailable
      }
    }

    return summary;
  } catch (err) {
    return {
      available: true,
      authorized: false,
      steps: null,
      heartRateLatest: null,
      heartRateAvg: null,
      restingHeartRate: null,
      sleepHours: null,
      recordedDate,
      lastSyncedAt: null,
      note: err instanceof Error ? err.message : 'Unable to read Apple Health data right now.',
    };
  }
}
