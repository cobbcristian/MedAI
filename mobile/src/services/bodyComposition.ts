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

/** 7-day average beside the 30-day average. No sample series, so there is nothing to chart. */
export interface WindowComparison {
  id: string;
  label: string;
  sevenDay: string | null;
  thirtyDay: string | null;
  phrase: string;
}

export interface UnavailableReading {
  id: string;
  label: string;
}

export interface BodyCompositionModel {
  hasAnyReading: boolean;
  readings: CompositionReading[];
  /** Share of the body-fat bar, 0–100. Null when Apple Health has no body-fat reading. */
  fatShare: number | null;
  comparisons: WindowComparison[];
  segments: SegmentSlot[];
  segmentNote: string;
  unavailable: readonly UnavailableReading[];
  unavailableNote: string;
}

type ReadingKind = 'mass' | 'percent' | 'bmi' | 'height' | 'waist' | 'bpm' | 'energy';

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
  { id: 'HKQuantityTypeIdentifierBasalEnergyBurned', label: 'Basal energy', kind: 'energy' },
];

const COMPARE_SPECS: readonly ReadingSpec[] = [
  { id: 'HKQuantityTypeIdentifierBodyMass', label: 'Weight', kind: 'mass' },
  { id: 'HKQuantityTypeIdentifierBodyFatPercentage', label: 'Body fat', kind: 'percent' },
  { id: 'HKQuantityTypeIdentifierLeanBodyMass', label: 'Lean mass', kind: 'mass' },
  { id: 'HKQuantityTypeIdentifierHeartRate', label: 'Heart rate', kind: 'bpm' },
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

export const UNAVAILABLE_NOTE = 'Not in Apple Health. MedAI does not estimate this.';

/** Hume-style sections Apple Health does not provide. Values stay empty on purpose. */
export const UNAVAILABLE_READINGS: readonly UnavailableReading[] = [
  { id: 'metabolic-age', label: 'Metabolic age' },
  { id: 'body-cell-mass', label: 'Body cell mass' },
  { id: 'body-water', label: 'Body water' },
  { id: 'extracellular-water', label: 'Extracellular water' },
  { id: 'intracellular-water', label: 'Intracellular water' },
  { id: 'mineral-mass', label: 'Mineral mass' },
  { id: 'skeletal-muscle', label: 'Skeletal muscle mass' },
  { id: 'skeletal-mass', label: 'Skeletal mass' },
  { id: 'bone-mineral', label: 'Bone mineral content' },
  { id: 'visceral-fat', label: 'Visceral fat' },
  { id: 'ag-ratio', label: 'A/G ratio' },
  { id: 'android-fat', label: 'Android fat' },
  { id: 'gynoid-fat', label: 'Gynoid fat' },
  { id: 'subcutaneous-fat', label: 'Subcutaneous fat' },
  { id: 'goal-weight', label: 'Goal weight' },
  { id: 'health-score', label: 'Health score' },
];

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
  const kg = massKg(value, unit || 'kg');
  if (kg == null) return null;
  return { display: (kg * KG_TO_LB).toFixed(1), unit: 'lbs' };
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

/** Basal energy from Apple Health, in kilocalories. This is the shared quantity, not a metabolic-age estimate. */
function formatEnergy(value: number, unit?: string | null): { display: string; unit: string } | null {
  if (value <= 0) return null;
  const u = (unit || 'kcal').toLowerCase();
  let kcal = value;
  if (u.includes('kj')) kcal = value / 4.184;
  else if (u === 'j' || u.includes('joule')) kcal = value / 4184;
  else if ((u === 'cal' || u.includes('calorie')) && !u.includes('kcal') && value >= 10000) kcal = value / 1000;
  if (kcal <= 0 || kcal > 20000) return null;
  return { display: String(Math.round(kcal)), unit: 'kcal' };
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
    case 'energy':
      return formatEnergy(value, unit);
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

function displayedNumber(formatted: { display: string } | null): number | null {
  if (!formatted) return null;
  const value = Number(formatted.display);
  return Number.isFinite(value) ? value : null;
}

/** Feet-and-inches text is not a number. Compare that height in inches instead. */
function comparableNumber(
  kind: ReadingKind,
  value: number,
  unit: string | null | undefined,
  formatted: { display: string } | null,
): number | null {
  const shown = displayedNumber(formatted);
  if (shown != null) return shown;
  if (kind !== 'height') return null;
  const meters = lengthMeters(value, unit || 'm');
  return meters == null ? null : metersToUnit(meters, 'in');
}

/** Prefer a trend that belongs to both windows. Otherwise compare the numbers shown on screen. */
function windowPhrase(week: number, month: number, trend: string | null | undefined): string {
  const named = trendPhrase(trend);
  if (named) return named;
  const delta = week - month;
  const scale = Math.max(Math.abs(month), 1e-9);
  if (Math.abs(delta) / scale < 0.005) return 'Your recent window matches your 30-day window.';
  return delta > 0
    ? 'Your recent window is higher than your 30-day window.'
    : 'Your recent window is lower than your 30-day window.';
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
  const weekFormatted = week == null ? null : formatKind(kind, week, unit);
  const monthFormatted = month == null ? null : formatKind(kind, month, unit);
  if (weekFormatted) parts.push(`7-day ${withUnit(weekFormatted)}`);
  if (monthFormatted) parts.push(`30-day ${withUnit(monthFormatted)}`);
  if (parts.length === 0) return 'Latest Apple Health reading';
  const weekShown = week == null ? null : comparableNumber(kind, week, unit, weekFormatted);
  const monthShown = month == null ? null : comparableNumber(kind, month, unit, monthFormatted);
  if (parts.length === 2 && weekShown != null && monthShown != null) {
    return `${parts.join(' · ')}. ${windowPhrase(weekShown, monthShown, metric.trend)}`;
  }
  if (parts.length === 2) {
    const named = trendPhrase(metric.trend);
    if (named) return `${parts.join(' · ')}. ${named}`;
  }
  return parts.join(' · ');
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

function summaryRows(summary: PhoneBodySummary): BodyMetricInput[] {
  return [
    { id: 'HKQuantityTypeIdentifierBodyMass', latest: summary.weightKg, unit: 'kg' },
    { id: 'HKQuantityTypeIdentifierBodyFatPercentage', latest: summary.bodyFatPercent, unit: '%' },
    { id: 'HKQuantityTypeIdentifierLeanBodyMass', latest: summary.leanBodyMassKg, unit: 'kg' },
    { id: 'HKQuantityTypeIdentifierBodyMassIndex', latest: summary.bmi, unit: 'count' },
    { id: 'HKQuantityTypeIdentifierHeartRate', latest: summary.heartRateLatest, unit: 'count/min' },
    { id: 'HKQuantityTypeIdentifierRestingHeartRate', latest: summary.restingHeartRate, unit: 'count/min' },
  ];
}

/** Phone cache replaces latest only. Window averages stay in the retained unit. */
function preferPhoneLatest(existing: BodyMetricInput, incoming: BodyMetricInput): BodyMetricInput {
  const latest = finite(incoming.latest);
  if (latest == null) return existing;
  if (isMassUnit(existing.unit) || isMassUnit(incoming.unit)) {
    const converted = convertMass(latest, incoming.unit || 'kg', existing.unit || 'kg');
    if (converted == null) return existing;
    return { ...existing, latest: converted };
  }
  const oldUnit = (existing.unit || '').toLowerCase();
  const oldPerSecond = oldUnit === 'count/s' || oldUnit === 'hz' || oldUnit.includes('per second');
  if (oldPerSecond && latest < 5) return { ...existing, latest };
  let avg7 = finite(existing.avg_7d);
  let avg30 = finite(existing.avg_30d);
  const nextUnit = incoming.unit || existing.unit || null;
  const newUnit = (nextUnit || '').toLowerCase();
  const newPerMinute = newUnit.includes('min') || newUnit === 'bpm';
  if (oldPerSecond && newPerMinute) {
    if (avg7 != null) avg7 *= 60;
    if (avg30 != null) avg30 *= 60;
  }
  return { ...existing, latest, avg_7d: avg7, avg_30d: avg30, unit: nextUnit };
}

function isMassUnit(unit?: string | null): boolean {
  const label = (unit || '').toLowerCase();
  return label === 'kg' || label === 'lb' || label === 'lbs' || label.includes('pound') || label === 'g' || label.includes('gram');
}

function convertMass(value: number, from: string | null | undefined, to: string | null | undefined): number | null {
  const kg = massKg(value, from || 'kg');
  if (kg == null) return null;
  const dest = (to || 'kg').toLowerCase();
  if (dest === 'lb' || dest === 'lbs' || dest.includes('pound')) return kg * KG_TO_LB;
  if (dest === 'g' || dest === 'gram' || dest === 'grams') return kg * 1000;
  return kg;
}

function kindFor(id: string): ReadingKind | null {
  const spec = READING_SPECS.find((item) => item.id === id);
  return spec ? spec.kind : null;
}

function unitsMatch(left?: string | null, right?: string | null): boolean {
  return (left || '').trim().toLowerCase() === (right || '').trim().toLowerCase();
}

function perSecondUnit(unit?: string | null): boolean {
  const label = (unit || '').toLowerCase();
  return label === 'count/s' || label === 'hz' || label.includes('per second');
}

function lengthMeters(value: number, unit?: string | null): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const label = (unit || 'm').toLowerCase();
  if (label === 'cm' || label.includes('centimeter')) return value / 100;
  if (label === 'mm' || label.includes('millimeter')) return value / 1000;
  if (label === 'in' || label.startsWith('inch')) return value * 0.0254;
  if (label === 'ft' || label.includes('foot') || label.includes('feet')) return value * 0.3048;
  return value;
}

function metersToUnit(meters: number, unit?: string | null): number {
  const label = (unit || 'm').toLowerCase();
  if (label === 'cm' || label.includes('centimeter')) return meters * 100;
  if (label === 'mm' || label.includes('millimeter')) return meters * 1000;
  if (label === 'in' || label.startsWith('inch')) return meters / 0.0254;
  if (label === 'ft' || label.includes('foot') || label.includes('feet')) return meters / 0.3048;
  return meters;
}

function energyKcal(value: number, unit?: string | null): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const label = (unit || 'kcal').toLowerCase();
  if (label.includes('kj')) return value / 4.184;
  if (label === 'j' || label.includes('joule')) return value / 4184;
  if ((label === 'cal' || label.includes('calorie')) && !label.includes('kcal')) return value / 1000;
  return value;
}

function alignUnit(
  value: number,
  from: string | null | undefined,
  to: string | null | undefined,
  kind: ReadingKind,
): number | null {
  // Percent and beats per minute can share a unit string and still use two scales.
  if (kind !== 'percent' && kind !== 'bpm' && unitsMatch(from, to)) return value;
  switch (kind) {
    case 'mass':
      return convertMass(value, from, to);
    case 'height':
    case 'waist': {
      const meters = lengthMeters(value, from || 'm');
      return meters == null ? null : metersToUnit(meters, to || 'm');
    }
    case 'bpm': {
      const fromPerSecond = perSecondUnit(from) || value < 5;
      const toPerSecond = perSecondUnit(to);
      if (fromPerSecond === toPerSecond) return value;
      return fromPerSecond ? value * 60 : value / 60;
    }
    case 'energy': {
      const kcal = energyKcal(value, from);
      if (kcal == null) return null;
      const dest = (to || 'kcal').toLowerCase();
      if (dest.includes('kj')) return kcal * 4.184;
      if (dest === 'j' || dest.includes('joule')) return kcal * 4184;
      if ((dest === 'cal' || dest.includes('calorie')) && !dest.includes('kcal')) return kcal * 1000;
      return kcal;
    }
    case 'percent':
      return shownBodyFat(value, from);
    case 'bmi':
      return value;
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

/**
 * A fresh dashboard row wins where it has a number. Missing windows stay from
 * the retained metric, converted into the dashboard unit. An empty row that
 * only carries a default unit does not relabel the retained reading.
 * A trend is kept only when both windows come from the same source.
 */
function overlayDashboard(existing: BodyMetricInput, incoming: BodyMetricInput): BodyMetricInput {
  const incomingLatest = finite(incoming.latest);
  const incomingWeek = finite(incoming.avg_7d);
  const incomingMonth = finite(incoming.avg_30d);
  if (incomingLatest == null && incomingWeek == null && incomingMonth == null) return existing;

  const unit = incoming.unit || existing.unit || null;
  const kind = kindFor(existing.id);
  const take = (incomingValue: number | null, existingValue: number | null): number | null => {
    if (incomingValue != null) {
      return kind ? alignUnit(incomingValue, incoming.unit || unit, unit, kind) : incomingValue;
    }
    if (existingValue == null) return null;
    return kind ? alignUnit(existingValue, existing.unit, unit, kind) : existingValue;
  };
  let trend: string | null | undefined = 'unknown';
  if (incomingWeek != null && incomingMonth != null) {
    trend = incoming.trend && incoming.trend !== 'unknown' ? incoming.trend : 'unknown';
  } else if (incomingWeek == null && incomingMonth == null) {
    trend = existing.trend && existing.trend !== 'unknown' ? existing.trend : incoming.trend;
  }
  return {
    id: existing.id,
    latest: take(incomingLatest, finite(existing.latest)),
    avg_7d: take(incomingWeek, finite(existing.avg_7d)),
    avg_30d: take(incomingMonth, finite(existing.avg_30d)),
    unit,
    trend,
  };
}

function massKg(value: number, unit?: string | null): number | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  const u = (unit || 'kg').toLowerCase();
  if (u === 'lb' || u === 'lbs' || u.includes('pound')) return value / KG_TO_LB;
  if (u === 'g' || u === 'gram' || u === 'grams') return value / 1000;
  return value;
}

function fatFraction(value: number, unit?: string | null): number | null {
  const shown = shownBodyFat(value, unit);
  if (shown == null || shown <= 0 || shown > 80) return null;
  return shown / 100;
}

function sameWindow(
  left: BodyMetricInput | undefined,
  right: BodyMetricInput | undefined,
): { field: 'latest' | 'avg_7d' | 'avg_30d'; left: number; right: number } | null {
  const fields = ['latest', 'avg_7d', 'avg_30d'] as const;
  for (const field of fields) {
    const a = finite(left?.[field]);
    const b = finite(right?.[field]);
    if (a != null && b != null) return { field, left: a, right: b };
  }
  return null;
}

function windowLabel(field: 'latest' | 'avg_7d' | 'avg_30d', subject: string): string {
  switch (field) {
    case 'latest':
      return `Calculated from weight and ${subject}.`;
    case 'avg_7d':
      return `Calculated from the 7-day weight and ${subject} averages.`;
    case 'avg_30d':
      return `Calculated from the 30-day weight and ${subject} averages.`;
    default: {
      const exhaustive: never = field;
      return exhaustive;
    }
  }
}

function missingCalculated(id: string, label: string, detail: string): CompositionReading {
  return { id, label, display: '—', unit: '', detail, present: false };
}

function fatMassReading(byId: Map<string, BodyMetricInput>): CompositionReading {
  const id = 'derived-body-fat-mass';
  const label = 'Body fat mass';
  const weight = byId.get('HKQuantityTypeIdentifierBodyMass');
  const fat = byId.get('HKQuantityTypeIdentifierBodyFatPercentage');
  const pair = sameWindow(weight, fat);
  if (!pair) return missingCalculated(id, label, 'Needs both weight and body fat from Apple Health.');
  const kg = massKg(pair.left, weight?.unit);
  const fraction = fatFraction(pair.right, fat?.unit);
  if (kg == null || fraction == null) return missingCalculated(id, label, 'Needs both weight and body fat from Apple Health.');
  const lbs = kg * fraction * KG_TO_LB;
  if (lbs <= 0) return missingCalculated(id, label, 'Needs both weight and body fat from Apple Health.');
  return {
    id,
    label,
    display: lbs.toFixed(1),
    unit: 'lbs',
    detail: windowLabel(pair.field, 'body fat'),
    present: true,
  };
}

function leanPercentReading(byId: Map<string, BodyMetricInput>): CompositionReading {
  const id = 'derived-lean-mass-percent';
  const label = 'Lean mass %';
  const lean = byId.get('HKQuantityTypeIdentifierLeanBodyMass');
  const weight = byId.get('HKQuantityTypeIdentifierBodyMass');
  const pair = sameWindow(lean, weight);
  if (!pair) return missingCalculated(id, label, 'Needs both lean mass and weight from Apple Health.');
  const leanKg = massKg(pair.left, lean?.unit);
  const weightKg = massKg(pair.right, weight?.unit);
  if (leanKg == null || weightKg == null) {
    return missingCalculated(id, label, 'Needs both lean mass and weight from Apple Health.');
  }
  const percent = (leanKg / weightKg) * 100;
  if (percent <= 0 || percent > 100) {
    return missingCalculated(id, label, 'Needs both lean mass and weight from Apple Health.');
  }
  return {
    id,
    label,
    display: percent.toFixed(1),
    unit: '%',
    detail: windowLabel(pair.field, 'lean mass'),
    present: true,
  };
}

function insertAfter(rows: CompositionReading[], label: string, row: CompositionReading): void {
  const index = rows.findIndex((item) => item.label === label);
  if (index === -1) rows.push(row);
  else rows.splice(index + 1, 0, row);
}

function comparisonPhrase(
  metric: BodyMetricInput | undefined,
  week: number | null,
  month: number | null,
  weekShown: boolean,
  monthShown: boolean,
): string {
  if (weekShown && monthShown && week != null && month != null) {
    return windowPhrase(week, month, metric?.trend);
  }
  if (weekShown) return 'Apple Health has no 30-day average for this reading.';
  if (monthShown) return 'Apple Health has no 7-day average for this reading.';
  return 'No 7-day or 30-day average in Apple Health.';
}

function comparisonsFor(byId: Map<string, BodyMetricInput>): WindowComparison[] {
  return COMPARE_SPECS.map((spec) => {
    const metric = byId.get(spec.id);
    const week = finite(metric?.avg_7d);
    const month = finite(metric?.avg_30d);
    const weekFormatted = week == null ? null : formatKind(spec.kind, week, metric?.unit);
    const monthFormatted = month == null ? null : formatKind(spec.kind, month, metric?.unit);
    return {
      id: spec.id,
      label: spec.label,
      sevenDay: weekFormatted ? withUnit(weekFormatted) : null,
      thirtyDay: monthFormatted ? withUnit(monthFormatted) : null,
      phrase: comparisonPhrase(
        metric,
        displayedNumber(weekFormatted),
        displayedNumber(monthFormatted),
        weekFormatted != null,
        monthFormatted != null,
      ),
    };
  });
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
  /** When both server refreshes failed, the phone cache is newer than the retained latest values. */
  preferSummaryLatest?: boolean;
  /** A successful dashboard response replaces a retained context latest value. */
  dashboardOverridesLatest?: boolean;
}): BodyCompositionModel {
  const byId = new Map<string, BodyMetricInput>();
  const absorb = (rows: readonly BodyMetricInput[] | null | undefined) => {
    for (const row of rows || []) {
      if (!row?.id) continue;
      byId.set(row.id, mergeMetric(byId.get(row.id), row));
    }
  };
  absorb(input.metrics);
  if (input.dashboardOverridesLatest) {
    for (const row of input.extraMetrics || []) {
      if (!row?.id) continue;
      const existing = byId.get(row.id);
      if (!existing) {
        byId.set(row.id, row);
        continue;
      }
      byId.set(row.id, overlayDashboard(existing, row));
    }
  } else {
    absorb(input.extraMetrics);
  }

  const summary = input.summary;
  if (summary) {
    const rows = summaryRows(summary);
    if (input.preferSummaryLatest) {
      for (const row of rows) {
        const existing = byId.get(row.id);
        byId.set(row.id, existing ? preferPhoneLatest(existing, row) : row);
      }
    } else {
      absorb(rows);
    }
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
  insertAfter(readings, 'Body fat', fatMassReading(byId));
  insertAfter(readings, 'Lean mass', leanPercentReading(byId));

  const fat = readings.find((row) => row.id === 'HKQuantityTypeIdentifierBodyFatPercentage');
  const fatShare = fat?.present ? Math.min(100, Math.max(0, Number(fat.display))) : null;

  return {
    hasAnyReading: readings.some((row) => row.present),
    readings,
    fatShare: fatShare != null && Number.isFinite(fatShare) ? fatShare : null,
    comparisons: comparisonsFor(byId),
    segments: SEGMENT_SLOTS.map((slot) => ({ id: slot.id, label: slot.label, present: false })),
    segmentNote: SEGMENT_NOTE,
    unavailable: UNAVAILABLE_READINGS,
    unavailableNote: UNAVAILABLE_NOTE,
  };
}
