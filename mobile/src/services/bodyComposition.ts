/** Same pounds factor the Hub screen uses, so the two screens match. */
const KG_TO_LB = 2.20462;
const METERS_TO_INCHES = 39.37007874;

export interface BodyMetricInput {
  id: string;
  latest?: number | null;
  avg_7d?: number | null;
  avg_30d?: number | null;
  unit?: string | null;
  trend?: string | null;
}

export interface PhoneBodySummary {
  weightKg?: number | null;
  bodyFatPercent?: number | null;
  leanBodyMassKg?: number | null;
  bmi?: number | null;
  heartRateLatest?: number | null;
  restingHeartRate?: number | null;
}

export interface CompositionReading {
  id: string;
  label: string;
  display: string;
  unit: string;
  detail: string;
  present: boolean;
}

export interface SegmentSlot {
  id: string;
  label: string;
  present: boolean;
}

export interface BodyCompositionModel {
  hasAnyReading: boolean;
  readings: CompositionReading[];
  /** Share of the body-fat bar, 0–100. Null when Apple Health has no body-fat reading. */
  fatShare: number | null;
  segments: SegmentSlot[];
  segmentNote: string;
}

type ReadingKind = 'mass' | 'percent' | 'bmi' | 'height' | 'waist' | 'bpm';

interface ReadingSpec {
  id: string;
  label: string;
  kind: ReadingKind;
}

const READING_SPECS: readonly ReadingSpec[] = [
  { id: 'HKQuantityTypeIdentifierBodyMass', label: 'Weight', kind: 'mass' },
  { id: 'HKQuantityTypeIdentifierBodyFatPercentage', label: 'Body fat', kind: 'percent' },
  { id: 'HKQuantityTypeIdentifierLeanBodyMass', label: 'Lean mass', kind: 'mass' },
  { id: 'HKQuantityTypeIdentifierBodyMassIndex', label: 'BMI', kind: 'bmi' },
  { id: 'HKQuantityTypeIdentifierHeight', label: 'Height', kind: 'height' },
  { id: 'HKQuantityTypeIdentifierWaistCircumference', label: 'Waist', kind: 'waist' },
  { id: 'HKQuantityTypeIdentifierHeartRate', label: 'Heart rate', kind: 'bpm' },
  { id: 'HKQuantityTypeIdentifierRestingHeartRate', label: 'Resting heart rate', kind: 'bpm' },
];

/**
 * Apple Health has no arm, leg, or torso quantity types. These slots stay empty
 * so the screen can show that gap without estimating a number.
 */
const SEGMENT_SLOTS: readonly { id: string; label: string }[] = [
  { id: 'right-arm', label: 'Right arm' },
  { id: 'left-arm', label: 'Left arm' },
  { id: 'torso', label: 'Torso' },
  { id: 'right-leg', label: 'Right leg' },
  { id: 'left-leg', label: 'Left leg' },
];

export const SEGMENT_NOTE =
  'Apple Health does not include separate arm, leg, or torso fat or lean mass. MedAI does not estimate those.';

const MISSING = 'No reading synced yet';

/** Same fraction-to-percent rule as displayBodyFatPercent in healthWindows.ts. */
function shownBodyFat(value: number, unit?: string | null): number | null {
  if (!Number.isFinite(value) || value < 0) return null;
  const label = (unit || '').toLowerCase();
  const percentUnit = label === '' || label === '%' || label.includes('percent');
  const shown = percentUnit && value <= 1 ? value * 100 : value;
  return Math.round(shown * 10) / 10;
}

function finite(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatMass(value: number, unit?: string | null): { display: string; unit: string } | null {
  if (value <= 0) return null;
  const u = (unit || 'kg').toLowerCase();
  if (u === 'lb' || u === 'lbs' || u.includes('pound')) {
    return { display: value.toFixed(1), unit: 'lbs' };
  }
  return { display: (value * KG_TO_LB).toFixed(1), unit: 'lbs' };
}

function formatHeight(value: number, unit?: string | null): { display: string; unit: string } | null {
  if (value <= 0) return null;
  const u = (unit || 'm').toLowerCase();
  let inches: number;
  if (u === 'cm' || u.includes('centimeter')) inches = value / 2.54;
  else if (u === 'in' || u.startsWith('inch')) inches = value;
  else if (u === 'ft' || u.includes('foot') || u.includes('feet')) inches = value * 12;
  else inches = value * METERS_TO_INCHES;
  if (inches < 12 || inches > 96) return null;
  let feet = Math.floor(inches / 12);
  let remain = Math.round(inches - feet * 12);
  if (remain === 12) {
    feet += 1;
    remain = 0;
  }
  return { display: `${feet}' ${remain}"`, unit: '' };
}

function formatWaist(value: number, unit?: string | null): { display: string; unit: string } | null {
  if (value <= 0) return null;
  const u = (unit || 'm').toLowerCase();
  let inches: number;
  if (u === 'cm' || u.includes('centimeter')) inches = value / 2.54;
  else if (u === 'in' || u.startsWith('inch')) inches = value;
  else inches = value * METERS_TO_INCHES;
  if (inches < 10 || inches > 80) return null;
  return { display: inches.toFixed(1), unit: 'in' };
}

function formatBpm(value: number, unit?: string | null): { display: string; unit: string } | null {
  if (value <= 0) return null;
  const u = (unit || '').toLowerCase();
  // HealthKit's heart-rate unit is count/s. A stored summary can lose that unit and still be ~1.2.
  const perSecond = u === 'count/s' || u === 'hz' || u.includes('per second') || value < 5;
  const bpm = perSecond ? value * 60 : value;
  if (bpm < 20 || bpm > 250) return null;
  return { display: String(Math.round(bpm)), unit: 'bpm' };
}

function formatKind(
  kind: ReadingKind,
  value: number,
  unit?: string | null,
): { display: string; unit: string } | null {
  switch (kind) {
    case 'mass':
      return formatMass(value, unit);
    case 'percent': {
      const shown = shownBodyFat(value, unit);
      if (shown == null || shown <= 0 || shown > 80) return null;
      return { display: shown.toFixed(1), unit: '%' };
    }
    case 'bmi':
      if (value < 10 || value > 80) return null;
      return { display: value.toFixed(1), unit: '' };
    case 'height':
      return formatHeight(value, unit);
    case 'waist':
      return formatWaist(value, unit);
    case 'bpm':
      return formatBpm(value, unit);
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

function trendPhrase(trend: string | null | undefined): string | null {
  switch (trend) {
    case 'up':
      return 'Your recent window is higher than your 30-day window.';
    case 'down':
      return 'Your recent window is lower than your 30-day window.';
    case 'flat':
      return 'Your recent window matches your 30-day window.';
    default:
      return null;
  }
}

function withUnit(formatted: { display: string; unit: string }): string {
  if (!formatted.unit) return formatted.display;
  if (formatted.unit === '%') return `${formatted.display}%`;
  return `${formatted.display} ${formatted.unit}`;
}

function detailFor(
  metric: BodyMetricInput | undefined,
  kind: ReadingKind,
  unit: string | null | undefined,
): string {
  if (!metric) return 'Latest Apple Health reading';
  const parts: string[] = [];
  const week = finite(metric.avg_7d);
  const month = finite(metric.avg_30d);
  if (week != null) {
    const formatted = formatKind(kind, week, unit);
    if (formatted) parts.push(`7-day ${withUnit(formatted)}`);
  }
  if (month != null) {
    const formatted = formatKind(kind, month, unit);
    if (formatted) parts.push(`30-day ${withUnit(formatted)}`);
  }
  if (parts.length === 0) return 'Latest Apple Health reading';
  const trend = parts.length === 2 ? trendPhrase(metric.trend) : null;
  return trend ? `${parts.join(' · ')}. ${trend}` : parts.join(' · ');
}

function mergeMetric(existing: BodyMetricInput | undefined, incoming: BodyMetricInput): BodyMetricInput {
  if (!existing) return incoming;
  return {
    id: existing.id,
    latest: finite(existing.latest) ?? finite(incoming.latest),
    avg_7d: finite(existing.avg_7d) ?? finite(incoming.avg_7d),
    avg_30d: finite(existing.avg_30d) ?? finite(incoming.avg_30d),
    unit: existing.unit || incoming.unit || null,
    trend: existing.trend && existing.trend !== 'unknown' ? existing.trend : incoming.trend,
  };
}

function emptyReading(spec: ReadingSpec): CompositionReading {
  return {
    id: spec.id,
    label: spec.label,
    display: '—',
    unit: '',
    detail: MISSING,
    present: false,
  };
}

export function buildBodyComposition(input: {
  metrics?: readonly BodyMetricInput[] | null;
  extraMetrics?: readonly BodyMetricInput[] | null;
  ageYears?: number | null;
  summary?: PhoneBodySummary | null;
}): BodyCompositionModel {
  const byId = new Map<string, BodyMetricInput>();
  const absorb = (rows: readonly BodyMetricInput[] | null | undefined) => {
    for (const row of rows || []) {
      if (!row?.id) continue;
      byId.set(row.id, mergeMetric(byId.get(row.id), row));
    }
  };
  absorb(input.metrics);
  absorb(input.extraMetrics);

  const summary = input.summary;
  if (summary) {
    absorb([
      { id: 'HKQuantityTypeIdentifierBodyMass', latest: summary.weightKg, unit: 'kg' },
      { id: 'HKQuantityTypeIdentifierBodyFatPercentage', latest: summary.bodyFatPercent, unit: '%' },
      { id: 'HKQuantityTypeIdentifierLeanBodyMass', latest: summary.leanBodyMassKg, unit: 'kg' },
      { id: 'HKQuantityTypeIdentifierBodyMassIndex', latest: summary.bmi, unit: 'count' },
      { id: 'HKQuantityTypeIdentifierHeartRate', latest: summary.heartRateLatest, unit: 'count/min' },
      { id: 'HKQuantityTypeIdentifierRestingHeartRate', latest: summary.restingHeartRate, unit: 'count/min' },
    ]);
  }

  const readings: CompositionReading[] = READING_SPECS.map((spec) => {
    const metric = byId.get(spec.id);
    const latest = finite(metric?.latest) ?? finite(metric?.avg_7d) ?? finite(metric?.avg_30d);
    if (latest == null) return emptyReading(spec);
    const formatted = formatKind(spec.kind, latest, metric?.unit);
    if (!formatted) return emptyReading(spec);
    return {
      id: spec.id,
      label: spec.label,
      display: formatted.display,
      unit: formatted.unit,
      detail: detailFor(metric, spec.kind, metric?.unit),
      present: true,
    };
  });

  const age = finite(input.ageYears);
  const ageReading: CompositionReading =
    age != null && age >= 0 && age <= 130
      ? {
          id: 'age',
          label: 'Age',
          display: String(Math.floor(age)),
          unit: 'yrs',
          detail: 'From the date of birth shared in Apple Health.',
          present: true,
        }
      : {
          id: 'age',
          label: 'Age',
          display: '—',
          unit: '',
          detail: 'No date of birth shared in Apple Health.',
          present: false,
        };
  const heightIndex = readings.findIndex((row) => row.id === 'HKQuantityTypeIdentifierHeight');
  readings.splice(heightIndex + 1, 0, ageReading);

  const fat = readings.find((row) => row.id === 'HKQuantityTypeIdentifierBodyFatPercentage');
  const fatShare = fat?.present ? Math.min(100, Math.max(0, Number(fat.display))) : null;

  return {
    hasAnyReading: readings.some((row) => row.present),
    readings,
    fatShare: fatShare != null && Number.isFinite(fatShare) ? fatShare : null,
    segments: SEGMENT_SLOTS.map((slot) => ({ id: slot.id, label: slot.label, present: false })),
    segmentNote: SEGMENT_NOTE,
  };
}
