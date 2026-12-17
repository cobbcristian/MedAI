import { Platform } from 'react-native';
import type * as HealthKitTypes from '@kingstinct/react-native-healthkit';
import type { ObjectTypeIdentifier } from '@kingstinct/react-native-healthkit';
import {
  isCombinedHealthAuthAvailable,
  requestCombinedReadAccess,
} from 'medai-health-auth';
import { syncHealthContextApi, syncHealthKitApi } from './api';
import { buildHealthContext, type ClinicalReader } from './healthkitContext';
import { hasHealthReadings } from './healthWindows';
import {
  currentIosVersion,
  readPlanForIos,
  unitForQuantity,
  type HealthTypeSkip,
} from './healthkitCatalog';
import {
  BODY_QUANTITY_IDS,
  applyHumeRead,
  bodyQueryWindow,
  mergeBodyMetricRows,
  priorBodyForHumeRead,
  shouldRequestBodyAuthorization,
  type HumeQueryResult,
  type HumeSample,
} from './humeScale';
import { getHealthKitCache, saveHealthKitCache } from './storage';

export interface HealthKitSummary {
  available: boolean;
  authorized: boolean;
  steps: number | null;
  heartRateLatest: number | null;
  heartRateAvg: number | null;
  restingHeartRate: number | null;
  sleepHours: number | null;
  /** Latest body mass from Apple Health (Hume / scale writes land here). */
  weightKg: number | null;
  bodyFatPercent: number | null;
  leanBodyMassKg: number | null;
  bmi: number | null;
  recordedDate: string;
  lastSyncedAt: string | null;
  note: string;
  typesRequested?: number;
  metricsWithData?: number;
  skipped?: HealthTypeSkip[];
  /**
   * True when a successful read still has no weight, body fat, or lean mass.
   * Apple Health returns an empty result both when Hume has not written samples
   * and when MedAI was never granted read access for those types.
   */
  bodyAccessMissing?: boolean;
  /** Shown after Sync Hume scale. Always set on that path so the tap is never silent. */
  humeMessage?: string;
}

/**
 * Native HealthKit packages throw while the binary is loading when this JS
 * bundle runs somewhere the pods are not linked (Android, Expo Go). Load them
 * only for an iOS call, and keep the rest of the app usable when that fails.
 */
function getHealthKitModule(): typeof HealthKitTypes | null {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@kingstinct/react-native-healthkit') as typeof HealthKitTypes;
  } catch {
    return null;
  }
}

function getClinicalReader(): ClinicalReader | null {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const records = require('@react-native-healthkit/health-records') as {
      supportsHealthRecords?: () => boolean;
      queryClinicalRecords?: ClinicalReader['queryClinicalRecords'];
      requestAuthorization?: (toRead: string[]) => Promise<boolean>;
    };
    if (!records.queryClinicalRecords || !records.supportsHealthRecords) return null;
    return {
      supportsHealthRecords: () => Boolean(records.supportsHealthRecords?.()),
      queryClinicalRecords: (typeIdentifier, options) =>
        records.queryClinicalRecords!(typeIdentifier, options),
    };
  } catch {
    return null;
  }
}

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptySummary(partial: Partial<HealthKitSummary> & Pick<HealthKitSummary, 'note'>): HealthKitSummary {
  return {
    available: partial.available ?? false,
    authorized: partial.authorized ?? false,
    steps: null,
    heartRateLatest: null,
    heartRateAvg: null,
    restingHeartRate: null,
    sleepHours: null,
    weightKg: null,
    bodyFatPercent: null,
    leanBodyMassKg: null,
    bmi: null,
    recordedDate: partial.recordedDate ?? todayDateKey(),
    lastSyncedAt: null,
    note: partial.note,
    typesRequested: partial.typesRequested,
    metricsWithData: partial.metricsWithData,
    skipped: partial.skipped,
    humeMessage: partial.humeMessage,
  };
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

function countSummaries(built: Awaited<ReturnType<typeof buildHealthContext>>): number {
  const context = built.context;
  return (
    (context.metrics?.length ?? 0) +
    (context.sleep ? 1 : 0) +
    (context.mindful ? 1 : 0) +
    (context.workouts ? 1 : 0) +
    (context.cycle?.length ?? 0) +
    (context.categories?.length ?? 0) +
    (context.clinical ? Object.keys(context.clinical).length : 0) +
    (context.medications ? 1 : 0) +
    (context.ecg ? 1 : 0) +
    (context.state_of_mind ? 1 : 0) +
    (context.characteristics ? 1 : 0)
  );
}

/**
 * Types authorize() will actually pass to requestAuthorization.
 * getRequestStatusForAuthorization is one answer for the whole set: a type this
 * iOS version cannot offer stays shouldRequest forever if it is included, and
 * every later sync would open the sheet again.
 */
function requestableReadTypes(hk: typeof HealthKitTypes, toRead: readonly string[]): {
  available: string[];
  dropped: HealthTypeSkip[];
} {
  const standard = toRead.filter((id) => !id.startsWith('HKClinicalTypeIdentifier'));
  try {
    const flags = hk.areObjectTypesAvailable(standard as ObjectTypeIdentifier[]);
    const available: string[] = [];
    const dropped: HealthTypeSkip[] = [];
    for (const id of standard) {
      if (flags[id]) available.push(id);
      else dropped.push({ id, reason: 'unavailable_on_this_ios' });
    }
    return { available, dropped };
  } catch {
    return { available: standard, dropped: [] };
  }
}

/**
 * Ask HealthKit for read access through the library's Objective-C-safe path.
 * Do not call MedaiHealthAuth first: on current iOS that Swift module can raise
 * an NSException that kills the process before JavaScript can catch it. Build 6
 * shipped that path; every sync tap crashed.
 */
async function authorize(
  hk: typeof HealthKitTypes,
  toRead: readonly string[],
  skipped: HealthTypeSkip[],
): Promise<{ granted: boolean; requested: string[]; skipped: HealthTypeSkip[]; error?: string }> {
  const clinical = toRead.filter((id) => id.startsWith('HKClinicalTypeIdentifier'));
  const { available, dropped } = requestableReadTypes(hk, toRead);
  skipped = [...skipped, ...dropped];

  let granted = false;
  try {
    granted = await hk.requestAuthorization({
      toRead: available as ObjectTypeIdentifier[],
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'HealthKit authorization failed.';
    // Last resort: the combined native module, which now catches ObjC exceptions.
    if (isCombinedHealthAuthAvailable()) {
      try {
        const result = await requestCombinedReadAccess([...available, ...clinical]);
        if (result.granted) {
          return {
            granted: true,
            requested: result.requested,
            skipped: [...skipped, ...result.skipped],
            error: result.error,
          };
        }
        skipped = [...skipped, ...result.skipped];
      } catch {
        // Fall through with the library error.
      }
    }
    return {
      granted: false,
      requested: [],
      skipped,
      error: message.slice(0, 180),
    };
  }

  const records = getClinicalReader();
  let clinicalRequested: string[] = [];
  if (granted && clinical.length && records?.supportsHealthRecords()) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const recordsApi = require('@react-native-healthkit/health-records') as {
        requestAuthorization: (ids: string[]) => Promise<boolean>;
      };
      const clinicalGranted = await recordsApi.requestAuthorization(clinical);
      if (clinicalGranted) clinicalRequested = clinical;
      else {
        skipped = [
          ...skipped,
          ...clinical.map((id) => ({ id, reason: 'clinical_authorization_not_granted' })),
        ];
      }
    } catch {
      skipped = [
        ...skipped,
        ...clinical.map((id) => ({ id, reason: 'clinical_authorization_unavailable' })),
      ];
    }
  } else if (clinical.length) {
    skipped = [
      ...skipped,
      ...clinical.map((id) => ({ id, reason: 'health_records_not_supported_on_this_device' })),
    ];
  }

  return {
    granted,
    requested: granted ? available.concat(clinicalRequested) : [],
    skipped,
  };
}

type HealthKitModule = typeof HealthKitTypes;

/**
 * Ask only for the four scale types, and only when HealthKit still wants a
 * prompt. Requesting the full set again after the user has decided can crash.
 */
async function requestBodyAuthorizationIfNeeded(hk: HealthKitModule): Promise<void> {
  const ask = hk.getRequestStatusForAuthorization;
  if (typeof ask !== 'function') return;
  let status: number | null = null;
  try {
    status = await ask({ toRead: BODY_QUANTITY_IDS });
  } catch {
    return;
  }
  if (!shouldRequestBodyAuthorization(status)) return;
  try {
    await hk.requestAuthorization?.({ toRead: BODY_QUANTITY_IDS });
  } catch {
    // The read below reports an empty result if access is still missing.
  }
}

async function queryBodySamples(hk: HealthKitModule): Promise<HumeQueryResult> {
  if (typeof hk.queryQuantitySamples !== 'function') {
    return { ok: false, samples: [], error: 'This build cannot query Apple Health body-composition samples' };
  }
  const window = bodyQueryWindow(new Date());
  const samples: HumeSample[] = [];
  let anySuccess = false;
  let lastError = '';
  for (const id of BODY_QUANTITY_IDS) {
    const preferred = unitForQuantity(id);
    const attempts: Array<{ unit?: string; dated: boolean }> = [
      { unit: preferred ?? undefined, dated: true },
      { dated: true },
      { dated: false },
    ];
    let found: HumeSample[] | null = null;
    for (const attempt of attempts) {
      try {
        const rows = await hk.queryQuantitySamples(id, {
          limit: 50,
          ascending: false,
          ...(attempt.unit ? { unit: attempt.unit as '%' | 'count' | 'kg' | 'lb' } : {}),
          ...(attempt.dated
            ? {
                filter: {
                  date: {
                    startDate: window.startDate,
                    endDate: window.endDate,
                    strictStartDate: false,
                    strictEndDate: false,
                  },
                },
              }
            : {}),
        });
        anySuccess = true;
        const mapped: HumeSample[] = [];
        for (const row of rows ?? []) {
          if (typeof row.quantity !== 'number' || !Number.isFinite(row.quantity)) continue;
          mapped.push({
            id,
            quantity: row.quantity,
            unit: row.unit,
            startDate: row.startDate,
          });
        }
        if (mapped.length) {
          found = mapped;
          break;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'HealthKit query failed';
      }
    }
    if (found) samples.push(...found);
  }
  if (!anySuccess) {
    return { ok: false, samples: [], error: lastError || 'Apple Health did not return body-composition samples' };
  }
  return { ok: true, samples };
}

/**
 * True when HealthKit still wants a permission sheet for a non-clinical type.
 * shouldRequest is 1. A missing or failing status call means do not open the sheet.
 */
export async function hasUnrequestedTypes(
  hk: typeof HealthKitTypes,
  toRead: readonly string[],
): Promise<boolean> {
  const ask = hk.getRequestStatusForAuthorization;
  if (typeof ask !== 'function') return false;
  const { available } = requestableReadTypes(hk, toRead);
  if (available.length === 0) return false;
  try {
    const status = await ask({ toRead: available as ObjectTypeIdentifier[] });
    return status === 1;
  } catch {
    return false;
  }
}

/** Re-read Apple Health whenever the phone is opened and the last success is older than this. */
const STALE_AFTER_MS = 15 * 60 * 1000;
let healthSyncInFlight: Promise<HealthKitSummary> | null = null;

/**
 * Re-read weight, body fat, and lean mass. Hume writes those into Apple Health.
 * A connected phone re-reads. The sheet opens again only when HealthKit reports
 * types that were never requested.
 */
export async function syncHumeScale(): Promise<HealthKitSummary> {
  const hk = getHealthKitModule();
  if (hk) await requestBodyAuthorizationIfNeeded(hk);
  // A background refresh may already be in flight. Wait for it, then read again
  // so this tap cannot resolve to that older result and look like a no-op.
  if (healthSyncInFlight) {
    try {
      await healthSyncInFlight;
    } catch {
      // The fresh read below reports the failure.
    }
  }
  const cached = await getCachedHealthKitSummary();
  const next = await connectAndSyncHealthKit(true, { skipAuthorization: Boolean(cached?.authorized) });
  if (next.authorized || !cached) return next;
  return {
    ...cached,
    note: next.note || cached.note,
    humeMessage: next.humeMessage || next.note || cached.humeMessage,
  };
}

export function connectAndSyncHealthKit(
  syncToBackend = true,
  options: { skipAuthorization?: boolean } = {},
): Promise<HealthKitSummary> {
  if (healthSyncInFlight) return healthSyncInFlight;
  const run = runConnectAndSyncHealthKit(syncToBackend, options).finally(() => {
    if (healthSyncInFlight === run) healthSyncInFlight = null;
  });
  healthSyncInFlight = run;
  return run;
}

/** Re-read Apple Health only after the user has already allowed it. */
export async function refreshAuthorizedHealthKit(
  previous: HealthKitSummary | null,
): Promise<HealthKitSummary | null> {
  if (!previous?.authorized) return previous;
  // Re-request only when HealthKit reports types that were never asked for.
  // Calling requestAuthorization for types that are already decided can kill the
  // process on current iOS.
  const next = await connectAndSyncHealthKit(true, { skipAuthorization: true });
  if (next.authorized) return next;
  return {
    ...previous,
    note: next.note || previous.note,
  };
}

/** Background refresh for a connected phone whose last successful sync is old. */
export async function syncHealthKitIfStale(): Promise<HealthKitSummary | null> {
  const cached = await getCachedHealthKitSummary();
  if (!cached?.authorized) return cached;
  const syncedAt = cached.lastSyncedAt ? Date.parse(cached.lastSyncedAt) : Number.NaN;
  if (Number.isFinite(syncedAt) && Date.now() - syncedAt < STALE_AFTER_MS) return cached;
  return refreshAuthorizedHealthKit(cached);
}

async function runConnectAndSyncHealthKit(
  syncToBackend = true,
  options: { skipAuthorization?: boolean } = {},
): Promise<HealthKitSummary> {
  const recordedDate = todayDateKey();
  const hk = getHealthKitModule();
  if (!hk) {
    return emptySummary({
      note: 'Apple HealthKit is available on iOS builds with the HealthKit capability enabled.',
    });
  }

  try {
    const available = await hk.isHealthDataAvailableAsync();
    if (!available) {
      return emptySummary({
        note: 'Apple Health data is not available on this device.',
      });
    }

    const plan = readPlanForIos(currentIosVersion());
    const cached = await getCachedHealthKitSummary();
    let alreadyAuthorized = Boolean(options.skipAuthorization || cached?.authorized);
    if (alreadyAuthorized && (await hasUnrequestedTypes(hk, plan.toRead))) {
      alreadyAuthorized = false;
    }
    let requested = [...plan.toRead];
    let skipped = [...plan.skipped];
    let medicationsReady = alreadyAuthorized && plan.perObjectMedications;

    if (alreadyAuthorized) {
      if (plan.perObjectVision) requested = [...requested, 'HKVisionPrescriptionTypeIdentifier'];
      if (plan.perObjectMedications) {
        requested = [
          ...requested,
          'HKUserAnnotatedMedicationTypeIdentifier',
          'HKMedicationDoseEventType',
        ];
      }
    } else {
      const auth = await authorize(hk, plan.toRead, [...plan.skipped]);
      requested = auth.requested;
      skipped = auth.skipped;

      if (auth.granted && plan.perObjectVision) {
        try {
          await hk.requestPerObjectReadAuthorization('HKVisionPrescriptionTypeIdentifier');
          requested = [...requested, 'HKVisionPrescriptionTypeIdentifier'];
        } catch {
          skipped.push({
            id: 'HKVisionPrescriptionTypeIdentifier',
            reason: 'per_object_authorization_unavailable',
          });
        }
      }
      medicationsReady = false;
      if (auth.granted && plan.perObjectMedications) {
        try {
          medicationsReady = await hk.requestMedicationsAuthorization();
          if (medicationsReady) {
            requested = [
              ...requested,
              'HKUserAnnotatedMedicationTypeIdentifier',
              'HKMedicationDoseEventType',
            ];
          } else {
            skipped.push({
              id: 'HKUserAnnotatedMedicationTypeIdentifier',
              reason: 'medications_authorization_unavailable',
            });
          }
        } catch {
          skipped.push({
            id: 'HKUserAnnotatedMedicationTypeIdentifier',
            reason: 'medications_api_unavailable_until_ios_26',
          });
        }
      }

      if (!auth.granted) {
        return emptySummary({
          available: true,
          authorized: false,
          recordedDate,
          typesRequested: requested.length,
          skipped,
          note:
            auth.error && auth.error !== 'combined_auth_module_unavailable'
              ? `Apple Health access was not granted. ${auth.error}`
              : 'Apple Health access was not granted. You can allow it in the Health app under Sharing.',
        });
      }
    }

    const built = await buildHealthContext(hk, requested, getClinicalReader(), medicationsReady);
    const bodySamples = await queryBodySamples(hk);
    const cachedBody = bodySamples.ok ? null : await getCachedHealthKitSummary();
    const hume = applyHumeRead(
      priorBodyForHumeRead(
        {
          weightKg: built.weightKg,
          bodyFatPercent: built.bodyFatPercent,
          leanBodyMassKg: built.leanBodyMassKg,
          bmi: built.bmi,
        },
        bodySamples,
        cachedBody,
      ),
      bodySamples,
    );
    const context = {
      ...built.context,
      metrics: mergeBodyMetricRows(built.context.metrics, hume.metricRows),
    };
    const metricsWithData = countSummaries({ ...built, context });
    const baseNote =
      metricsWithData > 0
        ? `Synced ${requested.length} Apple Health types. ${metricsWithData} summaries are ready for MedAI answers. Read-only.`
        : `Connected to Apple Health (${requested.length} types). No recent readings were available to summarize yet.`;
    const summary: HealthKitSummary = {
      available: true,
      authorized: true,
      steps: built.todaySteps,
      heartRateLatest: built.heartRateLatest,
      heartRateAvg: built.heartRateAvg,
      restingHeartRate: built.restingHeartRate,
      sleepHours: built.sleepHours,
      weightKg: hume.weightKg,
      bodyFatPercent: hume.bodyFatPercent,
      leanBodyMassKg: hume.leanBodyMassKg,
      bmi: hume.bmi,
      recordedDate,
      lastSyncedAt: new Date().toISOString(),
      typesRequested: requested.length,
      metricsWithData,
      skipped,
      bodyAccessMissing: hume.bodyAccessMissing,
      humeMessage: hume.humeMessage,
      note: baseNote,
    };

    await saveHealthKitCache(JSON.stringify({ ...summary, skipped: undefined }));

    if (syncToBackend) {
      const tasks: Array<Promise<unknown>> = [];
      if (hasHealthReadings(context)) {
        tasks.push(
          syncHealthContextApi({
            ...context,
            types_requested: requested.length,
          }),
        );
      }
      if (
        built.todaySteps != null ||
        built.heartRateAvg != null ||
        built.restingHeartRate != null ||
        built.sleepHours != null
      ) {
        tasks.push(
          syncHealthKitApi({
            recorded_date: recordedDate,
            steps: built.todaySteps,
            heart_rate_avg: built.heartRateAvg,
            heart_rate_resting: built.restingHeartRate,
            sleep_hours: built.sleepHours,
          }),
        );
      }
      const results = await Promise.allSettled(tasks);
      if (results.some((result) => result.status === 'rejected')) {
        summary.note = `${summary.note} Saved on this iPhone; MedAI will use it after the next successful sync.`;
      }
    }

    return summary;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to read Apple Health data right now.';
    const note = message.slice(0, 180);
    return emptySummary({
      available: true,
      authorized: false,
      recordedDate,
      note,
      humeMessage: note,
    });
  }
}
