import { displayBodyFatPercent } from './healthWindows.ts';

/** Apple Health types Hume writes. There is no direct Hume API in MedAI. */
export const BODY_MASS_ID = 'HKQuantityTypeIdentifierBodyMass';
export const BODY_FAT_ID = 'HKQuantityTypeIdentifierBodyFatPercentage';
export const LEAN_MASS_ID = 'HKQuantityTypeIdentifierLeanBodyMass';
export const BMI_ID = 'HKQuantityTypeIdentifierBodyMassIndex';

export const BODY_QUANTITY_IDS = [BODY_MASS_ID, BODY_FAT_ID, LEAN_MASS_ID, BMI_ID] as const;

export type BodyQuantityId = (typeof BODY_QUANTITY_IDS)[number];

/** Calendar lookback so a morning weigh-in is not missed by a short statistics window. */
export const BODY_LOOKBACK_DAYS = 365;

/**
 * Samples dated a little ahead of the phone clock (scale clock, end-of-day
 * timestamps) still count. The statistics query used to stop at "now".
 */
export const BODY_FUTURE_BUFFER_MS = 36 * 60 * 60 * 1000;

const KG_TO_LB = 2.20462;
const STONE_TO_KG = 6.35029318;

export interface HumeSample {
  id: string;
  quantity: number;
  unit?: string | null;
  startDate?: Date | string | null;
}

export interface HumeQueryResult {
  ok: boolean;
  samples: HumeSample[];
  error?: string;
}

export interface BodySampleCounts {
  weight: number;
  bodyFat: number;
  leanMass: number;
  bmi: number;
}

export interface HumeBodyFields {
  weightKg: number | null;
  bodyFatPercent: number | null;
  leanBodyMassKg: number | null;
  bmi: number | null;
  humeMessage: string;
  bodyAccessMissing: boolean;
  bodySampleCounts: BodySampleCounts;
  metricRows: Array<{
    id: string;
    unit: string;
    latest: number;
    avg_7d: number | null;
    avg_30d: number | null;
    trend: 'unknown';
  }>;
}

export interface PriorBody {
  weightKg: number | null;
  bodyFatPercent: number | null;
  leanBodyMassKg: number | null;
  bmi: number | null;
}

export function bodyQueryWindow(now: Date): { startDate: Date; endDate: Date } {
  const startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - BODY_LOOKBACK_DAYS, 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  return { startDate, endDate: new Date(endOfToday.getTime() + BODY_FUTURE_BUFFER_MS) };
}

/** HealthKit's shouldRequest status. Already-decided types must not be requested again. */
export function shouldRequestBodyAuthorization(status: number | null | undefined): boolean {
  return status === 1;
}

export function massToKg(value: number, unit?: string | null): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const label = (unit || 'kg').trim().toLowerCase();
  if (label === 'lb' || label === 'lbs' || label.includes('pound')) return value / KG_TO_LB;
  if (label === 'st' || label.includes('stone')) return value * STONE_TO_KG;
  if (label === 'g' || label === 'gram' || label === 'grams') return value / 1000;
  if (label === 'mg') return value / 1_000_000;
  return value;
}

export function formatWeightLb(kg: number | null | undefined): string | null {
  if (kg == null || !Number.isFinite(kg)) return null;
  return (kg * KG_TO_LB).toFixed(1);
}

function sampleTime(sample: HumeSample, fallback: number): number {
  if (sample.startDate == null || sample.startDate === '') return fallback;
  const time = new Date(sample.startDate).getTime();
  return Number.isFinite(time) ? time : fallback;
}

export function isInBodyWindow(sample: HumeSample, now: Date): boolean {
  const window = bodyQueryWindow(now);
  const time = sampleTime(sample, now.getTime());
  return time >= window.startDate.getTime() && time <= window.endDate.getTime();
}

function countFor(samples: HumeSample[], id: string): number {
  return samples.filter((sample) => sample.id === id).length;
}

function latestSample(samples: HumeSample[], id: string, now: Date): HumeSample | null {
  const rows = samples.filter((sample) => sample.id === id);
  if (!rows.length) return null;
  return rows.reduce((best, sample) =>
    sampleTime(sample, now.getTime()) >= sampleTime(best, now.getTime()) ? sample : best,
  );
}

function formatStamp(date: Date): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let hours = date.getHours();
  const suffix = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}, ${hours}:${minutes} ${suffix}`;
}

function zeroSampleMessage(): string {
  return (
    `0 Weight, 0 Body Fat, and 0 Lean Mass samples found in Apple Health in the last ${BODY_LOOKBACK_DAYS} days. ` +
    'Hume does not connect to MedAI directly — it writes through Apple Health. ' +
    'Check that Hume Health is writing to Apple Health and MedAI has read access for Body Mass, Body Fat Percentage, and Lean Body Mass.'
  );
}

function describeBody(fields: PriorBody, latest: Date | null, fromSamples: boolean): string {
  const parts: string[] = [];
  const weight = formatWeightLb(fields.weightKg);
  const lean = formatWeightLb(fields.leanBodyMassKg);
  if (weight) parts.push(`Weight ${weight} lb`);
  if (fields.bodyFatPercent != null) parts.push(`Body fat ${fields.bodyFatPercent.toFixed(1)}%`);
  if (lean) parts.push(`Lean mass ${lean} lb`);
  if (fields.bmi != null) parts.push(`BMI ${fields.bmi.toFixed(1)}`);
  const missing: string[] = [];
  if (fields.weightKg == null) missing.push('Weight');
  if (fields.bodyFatPercent == null) missing.push('Body Fat');
  if (fields.leanBodyMassKg == null) missing.push('Lean Mass');
  const when = fromSamples && latest ? ` at ${formatStamp(latest)}` : '';
  let message = `Synced ${parts.join(', ')} from Apple Health${when}.`;
  if (missing.length) {
    message += ` No ${missing.join(', ')} sample was found in the last ${BODY_LOOKBACK_DAYS} days.`;
  }
  return message;
}

/**
 * Statistics values win. A failed sample query also keeps the last saved summary.
 * A successful read does not, so a real empty result can replace an old cache.
 */
export function priorBodyForHumeRead(
  statistics: PriorBody,
  result: HumeQueryResult,
  cached: PriorBody | null | undefined,
): PriorBody {
  if (result.ok || !cached) return statistics;
  return {
    weightKg: statistics.weightKg ?? cached.weightKg,
    bodyFatPercent: statistics.bodyFatPercent ?? cached.bodyFatPercent,
    leanBodyMassKg: statistics.leanBodyMassKg ?? cached.leanBodyMassKg,
    bmi: statistics.bmi ?? cached.bmi,
  };
}

/**
 * Turn HealthKit samples into the tile values and the status line the Sync button shows.
 * A failed query keeps the last summary so a tap cannot wipe a value that was already on screen.
 */
export function applyHumeRead(previous: PriorBody, result: HumeQueryResult, now = new Date()): HumeBodyFields {
  const inWindow = result.ok ? result.samples.filter((sample) => isInBodyWindow(sample, now)) : [];
  const counts: BodySampleCounts = {
    weight: countFor(inWindow, BODY_MASS_ID),
    bodyFat: countFor(inWindow, BODY_FAT_ID),
    leanMass: countFor(inWindow, LEAN_MASS_ID),
    bmi: countFor(inWindow, BMI_ID),
  };

  const weightSample = latestSample(inWindow, BODY_MASS_ID, now);
  const fatSample = latestSample(inWindow, BODY_FAT_ID, now);
  const leanSample = latestSample(inWindow, LEAN_MASS_ID, now);
  const bmiSample = latestSample(inWindow, BMI_ID, now);

  const fromSamples: PriorBody = {
    weightKg: weightSample ? massToKg(weightSample.quantity, weightSample.unit) : null,
    bodyFatPercent: fatSample ? displayBodyFatPercent(fatSample.quantity, fatSample.unit) : null,
    leanBodyMassKg: leanSample ? massToKg(leanSample.quantity, leanSample.unit) : null,
    bmi: bmiSample && Number.isFinite(bmiSample.quantity) && bmiSample.quantity > 0 ? bmiSample.quantity : null,
  };

  const foundSample = Boolean(
    fromSamples.weightKg != null ||
      fromSamples.bodyFatPercent != null ||
      fromSamples.leanBodyMassKg != null ||
      fromSamples.bmi != null,
  );

  const fields: PriorBody = {
    weightKg: fromSamples.weightKg ?? previous.weightKg,
    bodyFatPercent: fromSamples.bodyFatPercent ?? previous.bodyFatPercent,
    leanBodyMassKg: fromSamples.leanBodyMassKg ?? previous.leanBodyMassKg,
    bmi: fromSamples.bmi ?? previous.bmi,
  };

  const latestTime = [weightSample, fatSample, leanSample, bmiSample].reduce<number | null>((best, sample) => {
    if (!sample) return best;
    const time = sampleTime(sample, now.getTime());
    return best == null || time > best ? time : best;
  }, null);

  const anyValue =
    fields.weightKg != null || fields.bodyFatPercent != null || fields.leanBodyMassKg != null || fields.bmi != null;

  let humeMessage: string;
  if (foundSample) {
    humeMessage = describeBody(fields, latestTime == null ? null : new Date(latestTime), true);
  } else if (!result.ok && anyValue) {
    humeMessage = `Could not re-read the scale just now${result.error ? ` (${result.error})` : ''}. Showing the last Apple Health values.`;
  } else if (!result.ok) {
    humeMessage = `${result.error ? `${result.error}. ` : ''}${zeroSampleMessage()}`;
  } else if (anyValue) {
    humeMessage = describeBody(fields, null, false);
  } else {
    humeMessage = zeroSampleMessage();
  }

  const metricRows: HumeBodyFields['metricRows'] = [];
  if (fromSamples.weightKg != null) {
    metricRows.push({ id: BODY_MASS_ID, unit: 'kg', latest: fromSamples.weightKg, avg_7d: null, avg_30d: null, trend: 'unknown' });
  }
  if (fromSamples.bodyFatPercent != null) {
    metricRows.push({
      id: BODY_FAT_ID,
      unit: '%',
      latest: fromSamples.bodyFatPercent,
      avg_7d: null,
      avg_30d: null,
      trend: 'unknown',
    });
  }
  if (fromSamples.leanBodyMassKg != null) {
    metricRows.push({
      id: LEAN_MASS_ID,
      unit: 'kg',
      latest: fromSamples.leanBodyMassKg,
      avg_7d: null,
      avg_30d: null,
      trend: 'unknown',
    });
  }
  if (fromSamples.bmi != null) {
    metricRows.push({ id: BMI_ID, unit: 'count', latest: fromSamples.bmi, avg_7d: null, avg_30d: null, trend: 'unknown' });
  }

  return {
    ...fields,
    humeMessage,
    bodyAccessMissing: fields.weightKg == null && fields.bodyFatPercent == null && fields.leanBodyMassKg == null,
    bodySampleCounts: counts,
    metricRows,
  };
}

export function mergeBodyMetricRows<T extends { id: string; latest?: number | null; unit?: string | null }>(
  existing: readonly T[] | null | undefined,
  rows: HumeBodyFields['metricRows'],
): T[] {
  const next = [...(existing ?? [])];
  for (const row of rows) {
    const index = next.findIndex((item) => item.id === row.id);
    if (index === -1) {
      next.push(row as unknown as T);
      continue;
    }
    const current = next[index];
    next[index] = { ...current, latest: row.latest, unit: row.unit };
  }
  return next;
}
