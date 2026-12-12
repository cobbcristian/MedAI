/** Minutes of [start, end) that fall inside [clipStart, clipEnd). Times are epoch ms. */
export function overlapMinutes(
  start: Date | string,
  end: Date | string,
  clipStart: number,
  clipEnd: number,
): number | null {
  let from = new Date(start).getTime();
  let to = new Date(end).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  from = Math.max(from, clipStart);
  to = Math.min(to, clipEnd);
  if (to <= from) return null;
  return (to - from) / 60_000;
}

/**
 * Cumulative HealthKit quantities (steps, energy) must not use the last sample
 * increment as "latest". That increment is often a few steps. Today's sum is
 * the current total; discrete types still use the most recent sample.
 */
export function latestQuantity(
  cumulative: boolean,
  todayTotal: number | null,
  recentSample: number | null,
): number | null {
  return cumulative ? todayTotal : recentSample;
}

/**
 * Apple Health stores body fat as a fraction of 1 (0.18 means 18%) when the
 * unit is percent. A value above 1 is already in percent points.
 */
export function bodyFromMetrics(
  metrics: ReadonlyArray<{
    id: string;
    latest?: number | null;
    avg_7d?: number | null;
    unit?: string | null;
  }> | null | undefined,
): { weightKg: number | null; bodyFatPercent: number | null; leanBodyMassKg: number | null } {
  const find = (id: string) => metrics?.find((metric) => metric.id === id);
  const pick = (row?: { latest?: number | null; avg_7d?: number | null }) =>
    row?.latest ?? row?.avg_7d ?? null;
  const weight = find('HKQuantityTypeIdentifierBodyMass');
  const fat = find('HKQuantityTypeIdentifierBodyFatPercentage');
  const lean = find('HKQuantityTypeIdentifierLeanBodyMass');
  return {
    weightKg: pick(weight),
    bodyFatPercent: displayBodyFatPercent(pick(fat), fat?.unit),
    leanBodyMassKg: pick(lean),
  };
}

export function displayBodyFatPercent(
  value: number | null | undefined,
  unit?: string | null,
): number | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null;
  const label = (unit || '').toLowerCase();
  const percentUnit = label === '' || label === '%' || label.includes('percent');
  const shown = percentUnit && value <= 1 ? value * 100 : value;
  return Math.round(shown * 10) / 10;
}

export function hasHealthReadings(context: {
  metrics?: readonly unknown[] | null;
  sleep?: unknown;
  clinical?: unknown;
  medications?: { names?: readonly unknown[] | null } | null;
  workouts?: { count_30d?: number | null } | null;
  mindful?: unknown;
}): boolean {
  return Boolean(
    context.metrics?.length ||
      context.sleep ||
      context.clinical ||
      context.medications?.names?.length ||
      context.workouts?.count_30d ||
      context.mindful,
  );
}
