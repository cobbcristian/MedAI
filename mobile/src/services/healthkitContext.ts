import type * as HealthKit from '@kingstinct/react-native-healthkit';
import {
  BiologicalSex,
  BloodType,
  CategoryValueCervicalMucusQuality,
  CategoryValueMenstrualFlow,
  CategoryValueOvulationTestResult,
  CategoryValuePregnancyTestResult,
  CategoryValueProgesteroneTestResult,
  CategoryValueSeverity,
  CategoryValueSleepAnalysis,
  FitzpatrickSkinType,
  StateOfMindLabel,
  StateOfMindValenceClassification,
  WheelchairUse,
  WorkoutActivityType,
} from '@kingstinct/react-native-healthkit';
import type { CategoryTypeIdentifier, QuantityTypeIdentifier } from '@kingstinct/react-native-healthkit';
import {
  isCategoryIdentifier,
  isCumulativeQuantity,
  isQuantityIdentifier,
  unitForQuantity,
} from './healthkitCatalog';
import { displayBodyFatPercent, latestQuantity, overlapMinutes } from './healthWindows';
import type {
  ClinicalItem,
  HealthContextPayload,
  HealthTrend,
  QuantitySummary,
} from './healthTypes';

const ASLEEP_VALUES = new Set<number>([
  CategoryValueSleepAnalysis.asleepUnspecified,
  CategoryValueSleepAnalysis.asleepCore,
  CategoryValueSleepAnalysis.asleepDeep,
  CategoryValueSleepAnalysis.asleepREM,
]);

const CYCLE_IDS = new Set<string>([
  'HKCategoryTypeIdentifierMenstrualFlow',
  'HKCategoryTypeIdentifierIntermenstrualBleeding',
  'HKCategoryTypeIdentifierInfrequentMenstrualCycles',
  'HKCategoryTypeIdentifierIrregularMenstrualCycles',
  'HKCategoryTypeIdentifierPersistentIntermenstrualBleeding',
  'HKCategoryTypeIdentifierProlongedMenstrualPeriods',
  'HKCategoryTypeIdentifierCervicalMucusQuality',
  'HKCategoryTypeIdentifierOvulationTestResult',
  'HKCategoryTypeIdentifierPregnancy',
  'HKCategoryTypeIdentifierPregnancyTestResult',
  'HKCategoryTypeIdentifierProgesteroneTestResult',
  'HKCategoryTypeIdentifierContraceptive',
  'HKCategoryTypeIdentifierLactation',
  'HKCategoryTypeIdentifierBleedingAfterPregnancy',
  'HKCategoryTypeIdentifierBleedingDuringPregnancy',
  'HKCategoryTypeIdentifierBleedingAfterMenopause',
  'HKCategoryTypeIdentifierMenopausalState',
]);

const CLINICAL_GROUPS = {
  HKClinicalTypeIdentifierAllergyRecord: 'allergies',
  HKClinicalTypeIdentifierConditionRecord: 'conditions',
  HKClinicalTypeIdentifierImmunizationRecord: 'immunizations',
  HKClinicalTypeIdentifierLabResultRecord: 'labs',
  HKClinicalTypeIdentifierMedicationRecord: 'medications',
  HKClinicalTypeIdentifierProcedureRecord: 'procedures',
  HKClinicalTypeIdentifierVitalSignRecord: 'vitals',
  HKClinicalTypeIdentifierCoverageRecord: 'coverage',
  HKClinicalTypeIdentifierClinicalNoteRecord: 'notes',
} as const;

type ClinicalGroup = (typeof CLINICAL_GROUPS)[keyof typeof CLINICAL_GROUPS];

const DOSE_STATUS: Record<number, string> = {
  1: 'notInteracted',
  2: 'notificationNotSent',
  3: 'snoozed',
  4: 'taken',
  5: 'skipped',
  6: 'notLogged',
};

export interface ClinicalReader {
  supportsHealthRecords: () => boolean;
  queryClinicalRecords: (
    typeIdentifier: string,
    options: { limit: number; ascending?: boolean },
  ) => Promise<
    ReadonlyArray<{
      displayName?: string;
      startDate?: Date | string;
      fhirResource?: { data?: string };
    }>
  >;
}

export interface BuiltHealth {
  context: HealthContextPayload;
  todaySteps: number | null;
  heartRateLatest: number | null;
  heartRateAvg: number | null;
  restingHeartRate: number | null;
  sleepHours: number | null;
  weightKg: number | null;
  bodyFatPercent: number | null;
  leanBodyMassKg: number | null;
  bmi: number | null;
}

function daysAgo(days: number, now: Date): Date {
  return new Date(now.getTime() - days * 86_400_000);
}

function roundMetric(value: number): number {
  const abs = Math.abs(value);
  if (abs >= 100) return Math.round(value);
  if (abs >= 10) return Math.round(value * 10) / 10;
  return Math.round(value * 100) / 100;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? roundMetric(value) : null;
}

function trendOf(recent: number | null, baseline: number | null): HealthTrend {
  if (recent == null || baseline == null) return 'unknown';
  const denom = Math.abs(baseline);
  if (denom < 1e-6) {
    if (Math.abs(recent) < 1e-6) return 'flat';
    return recent > 0 ? 'up' : 'down';
  }
  const delta = (recent - baseline) / denom;
  if (Math.abs(delta) < 0.05) return 'flat';
  return delta > 0 ? 'up' : 'down';
}

function enumName(table: Record<number, string>, value: number): string | null {
  if (!Number.isFinite(value) || value === 0) return null;
  const name = table[value];
  return typeof name === 'string' ? name : null;
}

function dayKey(value: Date | string): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function isoDay(value: Date | string | undefined): string | undefined {
  if (!value) return undefined;
  return dayKey(value) ?? undefined;
}

function ageYears(dob: Date, now: Date): number | null {
  if (Number.isNaN(dob.getTime())) return null;
  let age = now.getFullYear() - dob.getFullYear();
  const month = now.getMonth() - dob.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < dob.getDate())) age -= 1;
  if (age < 0 || age > 130) return null;
  return age;
}

async function mapPool<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  if (!items.length) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

function quantityOf(value: { quantity?: number; unit?: string } | undefined, kind: 'minutes' | 'kcal' | 'meters'): number | null {
  const amount = finite(value?.quantity);
  if (amount == null) return null;
  const unit = (value?.unit || '').toLowerCase();
  if (kind === 'minutes') {
    if (unit.includes('min')) return amount;
    if (unit === 'h' || unit.startsWith('hr') || unit === 'hour') return roundMetric(amount * 60);
    return roundMetric(amount / 60);
  }
  if (kind === 'kcal') {
    if (unit === 'kj') return roundMetric(amount / 4.184);
    return amount;
  }
  if (unit === 'km') return roundMetric(amount * 1000);
  if (unit === 'mi') return roundMetric(amount * 1609.34);
  return amount;
}

function categoryLabel(id: string, value: number): string | undefined {
  if (id === 'HKCategoryTypeIdentifierMenstrualFlow' || id.includes('Bleeding')) {
    return enumName(CategoryValueMenstrualFlow as unknown as Record<number, string>, value) ?? undefined;
  }
  if (id === 'HKCategoryTypeIdentifierOvulationTestResult') {
    return enumName(CategoryValueOvulationTestResult as unknown as Record<number, string>, value) ?? undefined;
  }
  if (id === 'HKCategoryTypeIdentifierCervicalMucusQuality') {
    return enumName(CategoryValueCervicalMucusQuality as unknown as Record<number, string>, value) ?? undefined;
  }
  if (id === 'HKCategoryTypeIdentifierPregnancyTestResult') {
    return enumName(CategoryValuePregnancyTestResult as unknown as Record<number, string>, value) ?? undefined;
  }
  if (id === 'HKCategoryTypeIdentifierProgesteroneTestResult') {
    return enumName(CategoryValueProgesteroneTestResult as unknown as Record<number, string>, value) ?? undefined;
  }
  return enumName(CategoryValueSeverity as unknown as Record<number, string>, value) ?? undefined;
}

function lastNightWindow(now: Date): { start: number; end: number } {
  const morningCutoff = new Date(now);
  morningCutoff.setHours(14, 0, 0, 0);
  const end = now.getTime() < morningCutoff.getTime() ? now : morningCutoff;
  const start = new Date(end);
  start.setDate(start.getDate() - 1);
  start.setHours(18, 0, 0, 0);
  return { start: start.getTime(), end: end.getTime() };
}

function mergeSleepHours(
  samples: ReadonlyArray<{ value: number; startDate: Date | string; endDate: Date | string }>,
  clip?: { start: number; end: number },
): number | null {
  const intervals = samples
    .filter((sample) => ASLEEP_VALUES.has(Number(sample.value)))
    .map((sample) => {
      let start = new Date(sample.startDate).getTime();
      let end = new Date(sample.endDate).getTime();
      if (clip) {
        start = Math.max(start, clip.start);
        end = Math.min(end, clip.end);
      }
      return { start, end };
    })
    .filter((interval) => Number.isFinite(interval.start) && Number.isFinite(interval.end) && interval.end > interval.start)
    .sort((a, b) => a.start - b.start);
  if (!intervals.length) return null;
  const merged = [{ ...intervals[0] }];
  for (let index = 1; index < intervals.length; index += 1) {
    const prev = merged[merged.length - 1];
    const curr = intervals[index];
    if (curr.start <= prev.end) prev.end = Math.max(prev.end, curr.end);
    else merged.push({ ...curr });
  }
  const totalMs = merged.reduce((sum, interval) => sum + (interval.end - interval.start), 0);
  return roundMetric(totalMs / 3_600_000);
}

function averageDailySleep(
  samples: ReadonlyArray<{ value: number; startDate: Date | string; endDate: Date | string }>,
): number | null {
  const byDay = new Map<string, Array<(typeof samples)[number]>>();
  for (const sample of samples) {
    const key = dayKey(sample.endDate);
    if (!key) continue;
    const bucket = byDay.get(key) ?? [];
    bucket.push(sample);
    byDay.set(key, bucket);
  }
  const hours = [...byDay.values()]
    .map((daySamples) => mergeSleepHours(daySamples))
    .filter((value): value is number => value != null);
  if (!hours.length) return null;
  return roundMetric(hours.reduce((sum, value) => sum + value, 0) / hours.length);
}

async function readCharacteristics(
  hk: typeof HealthKit,
  now: Date,
): Promise<HealthContextPayload['characteristics']> {
  const characteristics: NonNullable<HealthContextPayload['characteristics']> = {};
  try {
    const dob = hk.getDateOfBirth();
    const age = dob instanceof Date ? ageYears(dob, now) : null;
    if (age != null) characteristics.age_years = age;
  } catch {
    // Characteristic was not shared.
  }
  try {
    const sex = enumName(BiologicalSex as unknown as Record<number, string>, Number(hk.getBiologicalSex()));
    if (sex) characteristics.biological_sex = sex;
  } catch {
    // not shared
  }
  try {
    const blood = enumName(BloodType as unknown as Record<number, string>, Number(hk.getBloodType()));
    if (blood) characteristics.blood_type = blood;
  } catch {
    // not shared
  }
  try {
    const skin = enumName(
      FitzpatrickSkinType as unknown as Record<number, string>,
      Number(hk.getFitzpatrickSkinType()),
    );
    if (skin) characteristics.fitzpatrick_skin_type = skin;
  } catch {
    // not shared
  }
  try {
    const chair = enumName(WheelchairUse as unknown as Record<number, string>, Number(hk.getWheelchairUse()));
    if (chair) characteristics.wheelchair_use = chair;
  } catch {
    // not shared
  }
  return Object.keys(characteristics).length ? characteristics : undefined;
}

async function readLatestSample(
  hk: typeof HealthKit,
  id: string,
): Promise<{ quantity: number; unit: string } | null> {
  const reader = hk as typeof hk & {
    queryQuantitySamples?: (
      identifier: QuantityTypeIdentifier,
      options: { limit: number; ascending: boolean; unit?: string },
    ) => Promise<ReadonlyArray<{ quantity?: number; unit?: string }>>;
  };
  if (!reader.queryQuantitySamples) return null;
  try {
    const preferredUnit = unitForQuantity(id);
    const samples = await reader.queryQuantitySamples(id as QuantityTypeIdentifier, {
      limit: 5,
      ascending: false,
      ...(preferredUnit ? { unit: preferredUnit } : {}),
    } as Parameters<NonNullable<typeof reader.queryQuantitySamples>>[1]);
    const sample = samples.find((row) => finite(row.quantity) != null);
    const quantity = finite(sample?.quantity);
    if (quantity == null) return null;
    return { quantity, unit: sample?.unit || unitForQuantity(id) || '' };
  } catch {
    return null;
  }
}

function scaleBodyFat(id: string, value: number | null, unit: string): { value: number | null; unit: string } {
  if (id !== 'HKQuantityTypeIdentifierBodyFatPercentage') return { value, unit };
  return { value: displayBodyFatPercent(value, unit), unit: '%' };
}

async function readQuantities(
  hk: typeof HealthKit,
  ids: readonly string[],
  now: Date,
): Promise<QuantitySummary[]> {
  const start7 = daysAgo(7, now);
  const start30 = daysAgo(30, now);
  const rows = await mapPool(ids, 2, async (id): Promise<QuantitySummary | null> => {
    const cumulative = isCumulativeQuantity(id);
    const stats = cumulative
      ? (['cumulativeSum', 'mostRecent'] as const)
      : (['discreteAverage', 'mostRecent'] as const);
    const identifier = id as QuantityTypeIdentifier;
    const preferredUnit = unitForQuantity(id);
    const load = (startDate: Date) =>
      hk.queryStatisticsForQuantity(identifier, [...stats], {
        filter: { date: { startDate, endDate: now } },
        ...(preferredUnit ? { unit: preferredUnit } : {}),
      } as Parameters<typeof hk.queryStatisticsForQuantity>[2]);
    try {
      const week = await load(start7);
      const month = await load(start30);
      const weekSum = finite(week.sumQuantity?.quantity);
      const weekAvg = finite(week.averageQuantity?.quantity);
      const monthSum = finite(month.sumQuantity?.quantity);
      const monthAvg = finite(month.averageQuantity?.quantity);
      const weekValue = cumulative ? (weekSum ?? weekAvg) : (weekAvg ?? weekSum);
      const monthValue = cumulative ? (monthSum ?? monthAvg) : (monthAvg ?? monthSum);
      let recent = finite(week.mostRecentQuantity?.quantity ?? month.mostRecentQuantity?.quantity);
      let sampleUnit = '';
      if (recent == null) {
        const sample = await readLatestSample(hk, id);
        recent = sample?.quantity ?? null;
        sampleUnit = sample?.unit || '';
      }
      let todayTotal: number | null = null;
      if (cumulative) {
        const day = await load(daysAgo(1, now));
        todayTotal = finite(day.sumQuantity?.quantity) ?? finite(day.averageQuantity?.quantity);
      }
      const latestRaw = latestQuantity(cumulative, todayTotal, recent);
      const avg7 = cumulative && weekSum != null && weekValue != null ? roundMetric(weekValue / 7) : weekValue;
      const avg30 = cumulative && monthSum != null && monthValue != null ? roundMetric(monthValue / 30) : monthValue;
      if (latestRaw == null && avg7 == null && avg30 == null) return null;
      const unit =
        sampleUnit ||
        week.mostRecentQuantity?.unit ||
        week.sumQuantity?.unit ||
        week.averageQuantity?.unit ||
        month.mostRecentQuantity?.unit ||
        unitForQuantity(id) ||
        '';
      const latest = scaleBodyFat(id, latestRaw, unit);
      const weekScaled = scaleBodyFat(id, avg7, unit);
      const monthScaled = scaleBodyFat(id, avg30, unit);
      return {
        id,
        unit: latest.unit || weekScaled.unit,
        latest: latest.value,
        avg_7d: weekScaled.value,
        avg_30d: monthScaled.value,
        trend: trendOf(weekScaled.value, monthScaled.value),
      };
    } catch {
      const sample = await readLatestSample(hk, id);
      if (!sample) return null;
      const scaled = scaleBodyFat(id, sample.quantity, sample.unit);
      return {
        id,
        unit: scaled.unit || sample.unit,
        latest: scaled.value,
        avg_7d: scaled.value,
        avg_30d: null,
        trend: 'unknown',
      };
    }
  });
  const present = rows.filter((row): row is QuantitySummary => row != null);
  const primary = present.filter((row) => !row.id.includes('Dietary'));
  const dietary = present.filter((row) => row.id.includes('Dietary'));
  return [...primary, ...dietary];
}

async function readMindful(
  hk: typeof HealthKit,
  now: Date,
): Promise<HealthContextPayload['mindful']> {
  try {
    const samples = await hk.queryCategorySamples('HKCategoryTypeIdentifierMindfulSession', {
      limit: 400,
      ascending: false,
      filter: { date: { startDate: daysAgo(30, now), endDate: now } },
    });
    const windowEnd = now.getTime();
    const windowStart30 = daysAgo(30, now).getTime();
    const cutoff7 = daysAgo(7, now).getTime();
    let minutes7 = 0;
    let minutes30 = 0;
    let counted = 0;
    for (const sample of samples) {
      const minutes = overlapMinutes(sample.startDate, sample.endDate, windowStart30, windowEnd);
      if (minutes == null) continue;
      counted += 1;
      minutes30 += minutes;
      const recent = overlapMinutes(sample.startDate, sample.endDate, cutoff7, windowEnd);
      if (recent != null) minutes7 += recent;
    }
    if (!counted) return undefined;
    return {
      minutes_7d: roundMetric(minutes7),
      minutes_30d: roundMetric(minutes30),
      trend: trendOf(minutes7 / 7, minutes30 / 30),
    };
  } catch {
    return undefined;
  }
}

async function readSleep(
  hk: typeof HealthKit,
  now: Date,
): Promise<HealthContextPayload['sleep']> {
  try {
    const samples = await hk.queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
      limit: 500,
      ascending: false,
      filter: { date: { startDate: daysAgo(30, now), endDate: now } },
    });
    const normalized = samples.map((sample) => ({
      value: Number(sample.value),
      startDate: sample.startDate,
      endDate: sample.endDate,
    }));
    const recent = normalized.filter((sample) => new Date(sample.endDate).getTime() >= daysAgo(8, now).getTime());
    const lastHours = mergeSleepHours(normalized, lastNightWindow(now));
    const avg7 = averageDailySleep(recent);
    const avg30 = averageDailySleep(normalized);
    if (lastHours == null && avg7 == null && avg30 == null) return undefined;
    return { last_hours: lastHours, avg_7d: avg7, avg_30d: avg30, trend: trendOf(avg7, avg30) };
  } catch {
    return undefined;
  }
}

async function readCategories(
  hk: typeof HealthKit,
  ids: readonly string[],
  now: Date,
): Promise<{ cycle?: HealthContextPayload['cycle']; categories?: HealthContextPayload['categories'] }> {
  const rows = await mapPool(ids, 2, async (id) => {
    try {
      const samples = await hk.queryCategorySamples(id as CategoryTypeIdentifier, {
        limit: 200,
        ascending: false,
        filter: { date: { startDate: daysAgo(30, now), endDate: now } },
      });
      if (!samples.length) return null;
      const latest = samples[0];
      const label = categoryLabel(id, Number(latest.value));
      return {
        id,
        count_30d: samples.length,
        ...(label ? { latest: label } : {}),
        ...(isoDay(latest.endDate) ? { latest_at: isoDay(latest.endDate) } : {}),
      };
    } catch {
      return null;
    }
  });
  const present = rows.filter((row): row is NonNullable<typeof row> => row != null);
  const cycle = present.filter((row) => CYCLE_IDS.has(row.id));
  const categories = present
    .filter((row) => !CYCLE_IDS.has(row.id))
    .sort((a, b) => b.count_30d - a.count_30d);
  return {
    ...(cycle.length ? { cycle } : {}),
    ...(categories.length ? { categories } : {}),
  };
}

async function readWorkouts(
  hk: typeof HealthKit,
  now: Date,
): Promise<HealthContextPayload['workouts']> {
  try {
    const workouts = await hk.queryWorkoutSamples({
      limit: 200,
      ascending: false,
      filter: { date: { startDate: daysAgo(30, now), endDate: now } },
    });
    if (!workouts.length) return undefined;
    const cutoff7 = daysAgo(7, now).getTime();
    let count7 = 0;
    let minutes7 = 0;
    let minutes30 = 0;
    const totals = new Map<string, { count: number; minutes: number; minutes7: number }>();
    const recent = workouts.slice(0, 16).map((workout) => {
      const minutes = quantityOf(workout.duration, 'minutes');
      const activityName = workoutLabel(Number(workout.workoutActivityType));
      const total = totals.get(activityName) ?? { count: 0, minutes: 0, minutes7: 0 };
      total.count += 1;
      total.minutes += minutes ?? 0;
      const start = new Date(workout.startDate).getTime();
      if (start >= cutoff7) {
        count7 += 1;
        minutes7 += minutes ?? 0;
        total.minutes7 += minutes ?? 0;
      }
      totals.set(activityName, total);
      minutes30 += minutes ?? 0;
      return {
        activity: activityName,
        minutes,
        energy_kcal: quantityOf(workout.totalEnergyBurned, 'kcal'),
        distance_m: quantityOf(workout.totalDistance, 'meters'),
        date: isoDay(workout.startDate) ?? '',
      };
    });
    for (const workout of workouts.slice(16)) {
      const minutes = quantityOf(workout.duration, 'minutes');
      const activityName = workoutLabel(Number(workout.workoutActivityType));
      const total = totals.get(activityName) ?? { count: 0, minutes: 0, minutes7: 0 };
      total.count += 1;
      total.minutes += minutes ?? 0;
      const start = new Date(workout.startDate).getTime();
      if (start >= cutoff7) {
        count7 += 1;
        minutes7 += minutes ?? 0;
        total.minutes7 += minutes ?? 0;
      }
      totals.set(activityName, total);
      minutes30 += minutes ?? 0;
    }
    return {
      count_7d: count7,
      count_30d: workouts.length,
      minutes_7d: roundMetric(minutes7),
      minutes_30d: roundMetric(minutes30),
      recent: recent.filter((item) => item.date),
      activities: [...totals.entries()].map(([activity, total]) => ({
        activity,
        count: total.count,
        minutes: roundMetric(total.minutes) ?? 0,
        minutes_7d: roundMetric(total.minutes7) ?? 0,
      })),
    };
  } catch {
    return undefined;
  }
}

function workoutLabel(value: number): string {
  const name = WorkoutActivityType[value];
  if (typeof name !== 'string') return 'workout';
  return name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
}

async function readActivityRings(
  hk: typeof HealthKit,
  now: Date,
): Promise<HealthContextPayload['activity_rings']> {
  try {
    const rows = await hk.queryActivitySummary({
      date: { startDate: daysAgo(7, now), endDate: now },
    });
    if (!rows.length) return undefined;
    const avg = (pick: (row: (typeof rows)[number]) => number | null) => {
      const values = rows.map(pick).filter((value): value is number => value != null);
      if (!values.length) return null;
      return roundMetric(values.reduce((sum, value) => sum + value, 0) / values.length);
    };
    return {
      move_kcal_7d_avg: avg((row) => quantityOf(row.activeEnergyBurned, 'kcal')),
      exercise_min_7d_avg: avg((row) => quantityOf(row.appleExerciseTime, 'minutes')),
      stand_hours_7d_avg: avg((row) => finite(row.appleStandHours?.quantity)),
    };
  } catch {
    return undefined;
  }
}

function fhirDetail(data: string | undefined): string | undefined {
  if (!data || data.length > 20_000) return undefined;
  try {
    const json = JSON.parse(data) as {
      code?: { text?: string; coding?: Array<{ display?: string }> };
      valueQuantity?: { value?: number; unit?: string };
      vaccineCode?: { text?: string; coding?: Array<{ display?: string }> };
    };
    const text =
      json.code?.text ||
      json.code?.coding?.[0]?.display ||
      json.vaccineCode?.text ||
      json.vaccineCode?.coding?.[0]?.display;
    const value = finite(json.valueQuantity?.value);
    const unit = json.valueQuantity?.unit ? String(json.valueQuantity.unit).slice(0, 24) : '';
    const name = text ? String(text).slice(0, 80) : undefined;
    if (value != null) return `${name ? `${name}: ` : ''}${value}${unit ? ` ${unit}` : ''}`.slice(0, 120);
    return name;
  } catch {
    return undefined;
  }
}

async function readClinical(
  records: ClinicalReader | null,
  ids: readonly string[],
): Promise<HealthContextPayload['clinical']> {
  if (!records) return undefined;
  let supported = false;
  try {
    supported = records.supportsHealthRecords();
  } catch {
    supported = false;
  }
  if (!supported) return undefined;
  const groups: NonNullable<HealthContextPayload['clinical']> = {};
  await mapPool(ids, 4, async (id) => {
    const group = CLINICAL_GROUPS[id as keyof typeof CLINICAL_GROUPS];
    if (!group) return;
    try {
      const samples = await records.queryClinicalRecords(id, { limit: 16, ascending: false });
      const items: ClinicalItem[] = [];
      for (const sample of samples) {
        const name = (sample.displayName || '').trim().slice(0, 80);
        if (!name) continue;
        const detail = group === 'labs' || group === 'vitals' ? fhirDetail(sample.fhirResource?.data) : undefined;
        items.push({
          name,
          ...(detail && detail !== name ? { detail } : {}),
          ...(isoDay(sample.startDate) ? { date: isoDay(sample.startDate) } : {}),
        });
      }
      if (items.length) groups[group as ClinicalGroup] = items.slice(0, 16);
    } catch {
      // This record type was not shared.
    }
  });
  return Object.keys(groups).length ? groups : undefined;
}

async function readEcg(hk: typeof HealthKit): Promise<HealthContextPayload['ecg']> {
  try {
    const samples = await hk.queryElectrocardiogramSamples({
      limit: 1,
      ascending: false,
      includeVoltages: false,
    });
    const sample = samples[0];
    if (!sample) return undefined;
    return {
      ...(sample.classification ? { classification: String(sample.classification) } : {}),
      ...(finite(sample.averageHeartRateBpm) != null
        ? { average_heart_rate_bpm: finite(sample.averageHeartRateBpm) ?? undefined }
        : {}),
      ...(sample.symptomsStatus ? { symptoms: String(sample.symptomsStatus) } : {}),
      ...(isoDay(sample.startDate) ? { date: isoDay(sample.startDate) } : {}),
    };
  } catch {
    return undefined;
  }
}

async function readStateOfMind(hk: typeof HealthKit): Promise<HealthContextPayload['state_of_mind']> {
  try {
    const samples = await hk.queryStateOfMindSamples({ limit: 1, ascending: false });
    const sample = samples[0];
    if (!sample) return undefined;
    const valence = enumName(
      StateOfMindValenceClassification as unknown as Record<number, string>,
      Number(sample.valenceClassification),
    );
    const labels = (sample.labels || [])
      .map((label) => enumName(StateOfMindLabel as unknown as Record<number, string>, Number(label)))
      .filter((label): label is string => Boolean(label))
      .slice(0, 4);
    return {
      ...(valence ? { valence } : {}),
      ...(labels.length ? { labels } : {}),
      ...(isoDay(sample.startDate) ? { date: isoDay(sample.startDate) } : {}),
    };
  } catch {
    return undefined;
  }
}

async function readMedications(hk: typeof HealthKit, now: Date): Promise<HealthContextPayload['medications']> {
  try {
    const listed = await hk.queryMedications();
    const names = listed
      .filter((item) => !item.isArchived)
      .map((item) => (item.nickname || item.medication?.displayText || '').trim())
      .filter((name) => name.length > 0)
      .slice(0, 20);
    let recent: Array<{ name?: string; status?: string; at?: string }> = [];
    try {
      const events = await hk.queryMedicationEvents({
        limit: 12,
        ascending: false,
        filter: { date: { startDate: daysAgo(14, now), endDate: now } },
      });
      recent = events.slice(0, 12).map((event) => ({
        ...(event.medicationDisplayText ? { name: String(event.medicationDisplayText).slice(0, 80) } : {}),
        status: DOSE_STATUS[Number(event.logStatus)] || undefined,
        ...(isoDay(event.startDate) ? { at: isoDay(event.startDate) } : {}),
      }));
    } catch {
      recent = [];
    }
    if (!names.length && !recent.length) return undefined;
    return { names, recent_doses: recent };
  } catch {
    return undefined;
  }
}

async function readTodaySteps(hk: typeof HealthKit, now: Date): Promise<number | null> {
  try {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const stats = await hk.queryStatisticsForQuantity(
      'HKQuantityTypeIdentifierStepCount',
      ['cumulativeSum'],
      { filter: { date: { startDate: start, endDate: now } } },
    );
    const steps = finite(stats.sumQuantity?.quantity);
    return steps == null ? null : Math.round(steps);
  } catch {
    return null;
  }
}

export async function buildHealthContext(
  hk: typeof HealthKit,
  requestedIds: readonly string[],
  records: ClinicalReader | null,
  includeMedications: boolean,
): Promise<BuiltHealth> {
  const now = new Date();
  const quantityIds = requestedIds.filter(isQuantityIdentifier);
  const categoryIds = requestedIds.filter(
    (id) =>
      isCategoryIdentifier(id) &&
      id !== 'HKCategoryTypeIdentifierSleepAnalysis' &&
      id !== 'HKCategoryTypeIdentifierMindfulSession',
  );
  const clinicalIds = requestedIds.filter((id) => id.startsWith('HKClinicalTypeIdentifier'));
  const wantsEcg = requestedIds.includes('HKElectrocardiogramType');
  const wantsMood = requestedIds.includes('HKStateOfMindTypeIdentifier');
  const wantsSleep = requestedIds.includes('HKCategoryTypeIdentifierSleepAnalysis');
  const wantsMindful = requestedIds.includes('HKCategoryTypeIdentifierMindfulSession');
  const wantsWorkouts = requestedIds.includes('HKWorkoutTypeIdentifier');
  const wantsRings = requestedIds.includes('HKActivitySummaryTypeIdentifier');

  const characteristics = await readCharacteristics(hk, now);
  const metrics = await readQuantities(hk, quantityIds, now);
  const todaySteps = await readTodaySteps(hk, now);
  const [sleep, mindful, categorySummary, workouts, rings, clinical, ecg, mood, medications] =
    await Promise.all([
      wantsSleep ? readSleep(hk, now) : Promise.resolve(undefined),
      wantsMindful ? readMindful(hk, now) : Promise.resolve(undefined),
      readCategories(hk, categoryIds, now),
      wantsWorkouts ? readWorkouts(hk, now) : Promise.resolve(undefined),
      wantsRings ? readActivityRings(hk, now) : Promise.resolve(undefined),
      readClinical(records, clinicalIds),
      wantsEcg ? readEcg(hk) : Promise.resolve(undefined),
      wantsMood ? readStateOfMind(hk) : Promise.resolve(undefined),
      includeMedications ? readMedications(hk, now) : Promise.resolve(undefined),
    ]);

  const heart = metrics.find((metric) => metric.id === 'HKQuantityTypeIdentifierHeartRate');
  const resting = metrics.find((metric) => metric.id === 'HKQuantityTypeIdentifierRestingHeartRate');
  const weight = metrics.find((metric) => metric.id === 'HKQuantityTypeIdentifierBodyMass');
  const bodyFat = metrics.find((metric) => metric.id === 'HKQuantityTypeIdentifierBodyFatPercentage');
  const lean = metrics.find((metric) => metric.id === 'HKQuantityTypeIdentifierLeanBodyMass');
  const bmiMetric = metrics.find((metric) => metric.id === 'HKQuantityTypeIdentifierBodyMassIndex');
  const context: HealthContextPayload = {
    generated_at: now.toISOString(),
    types_requested: requestedIds.length,
    ...(characteristics ? { characteristics } : {}),
    ...(metrics.length ? { metrics } : {}),
    ...(sleep ? { sleep } : {}),
    ...(mindful ? { mindful } : {}),
    ...(workouts ? { workouts } : {}),
    ...(categorySummary.cycle ? { cycle: categorySummary.cycle } : {}),
    ...(categorySummary.categories ? { categories: categorySummary.categories } : {}),
    ...(rings ? { activity_rings: rings } : {}),
    ...(clinical ? { clinical } : {}),
    ...(medications ? { medications } : {}),
    ...(ecg ? { ecg } : {}),
    ...(mood ? { state_of_mind: mood } : {}),
  };

  return {
    context,
    todaySteps,
    heartRateLatest: heart?.latest ?? null,
    heartRateAvg: heart?.avg_7d ?? null,
    restingHeartRate: resting?.latest ?? resting?.avg_7d ?? null,
    sleepHours: sleep?.last_hours ?? null,
    weightKg: weight?.latest ?? weight?.avg_7d ?? null,
    bodyFatPercent: bodyFat?.latest ?? bodyFat?.avg_7d ?? null,
    leanBodyMassKg: lean?.latest ?? lean?.avg_7d ?? null,
    bmi: bmiMetric?.latest ?? bmiMetric?.avg_7d ?? null,
  };
}
