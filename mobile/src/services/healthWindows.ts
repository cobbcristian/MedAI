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
