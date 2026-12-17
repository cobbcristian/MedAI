export interface LocalDashboardItem {
  id: string;
  label: string;
  unit: string;
  latest: number | null;
  avg_7d: number | null;
  avg_30d: number | null;
  trend: string;
  present: boolean;
  detail?: string | null;
}

export interface LocalDashboardGroup {
  id: string;
  title: string;
  items: LocalDashboardItem[];
}

export interface LocalHealthSnapshot {
  weightKg?: number | null;
  bodyFatPercent?: number | null;
  leanBodyMassKg?: number | null;
  bmi?: number | null;
  steps?: number | null;
  heartRateLatest?: number | null;
  restingHeartRate?: number | null;
  sleepHours?: number | null;
}

function item(
  id: string,
  label: string,
  unit: string,
  latest: number | null | undefined,
): LocalDashboardItem {
  const value = latest == null || Number.isNaN(latest) ? null : latest;
  return {
    id,
    label,
    unit,
    latest: value,
    avg_7d: null,
    avg_30d: null,
    trend: 'unknown',
    present: value != null,
    detail: value == null ? 'No reading on this phone yet' : null,
  };
}

/** Readings already saved on the phone, used when the server health chart is missing. */
export function localDashboardGroups(summary: LocalHealthSnapshot | null): LocalDashboardGroup[] {
  const source = summary || {};
  return [
    {
      id: 'body',
      title: 'Body · Hume scale',
      items: [
        item('HKQuantityTypeIdentifierBodyMass', 'Weight', 'kg', source.weightKg),
        item('HKQuantityTypeIdentifierBodyFatPercentage', 'Body fat', '%', source.bodyFatPercent),
        item('HKQuantityTypeIdentifierLeanBodyMass', 'Lean mass', 'kg', source.leanBodyMassKg),
        item('HKQuantityTypeIdentifierBodyMassIndex', 'BMI', '', source.bmi),
      ],
    },
    {
      id: 'activity',
      title: 'Activity and vitals',
      items: [
        item('HKQuantityTypeIdentifierStepCount', 'Steps today', 'count', source.steps),
        item('HKQuantityTypeIdentifierHeartRate', 'Heart rate', 'bpm', source.heartRateLatest),
        item('HKQuantityTypeIdentifierRestingHeartRate', 'Resting heart rate', 'bpm', source.restingHeartRate),
        item('sleep', 'Sleep', 'hr', source.sleepHours),
      ],
    },
  ];
}
