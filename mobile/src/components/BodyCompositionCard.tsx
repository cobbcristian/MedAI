import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../config/env';
import {
  BodyCompositionModel,
  CompositionReading,
  SegmentSlot,
  WindowComparison,
} from '../services/bodyComposition';

type RegionMode = 'fat' | 'lean';
type WeightSpan = 'day' | 'week' | 'month';

const FAT_DISTRIBUTION = ['subcutaneous-fat', 'visceral-fat', 'android-fat', 'gynoid-fat', 'ag-ratio'];
const MUSCLE = ['skeletal-muscle', 'skeletal-mass', 'bone-mineral'];
const HYDRATION = ['body-water', 'extracellular-water', 'intracellular-water', 'mineral-mass'];
const METABOLIC_GAP = ['metabolic-age', 'body-cell-mass'];

function numericDisplay(display: string): number | null {
  if (!/^-?\d+(?:\.\d+)?$/.test(display)) return null;
  return Number(display);
}

function windowsFromDetail(detail: string): { seven: number | null; thirty: number | null } {
  const seven = detail.match(/7-day\s+(\d+(?:\.\d+)?)(?:%|\s|$)/);
  const thirty = detail.match(/30-day\s+(\d+(?:\.\d+)?)(?:%|\s|$)/);
  return {
    seven: seven ? Number(seven[1]) : null,
    thirty: thirty ? Number(thirty[1]) : null,
  };
}

function shownNumber(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = value.match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

function findReading(model: BodyCompositionModel, label: string): CompositionReading | undefined {
  return model.readings.find((row) => row.label === label);
}

function findComparison(model: BodyCompositionModel, label: string): WindowComparison | undefined {
  return model.comparisons.find((row) => row.label === label);
}

function namesFor(model: BodyCompositionModel, ids: readonly string[]): string[] {
  return ids
    .map((id) => model.unavailable.find((row) => row.id === id)?.label)
    .filter((label): label is string => Boolean(label));
}

function weightForSpan(
  span: WeightSpan,
  weight: CompositionReading | undefined,
  comparison: WindowComparison | undefined,
): string {
  switch (span) {
    case 'day':
      return weight?.present ? [weight.display, weight.unit].filter(Boolean).join(' ') : '—';
    case 'week':
      return comparison?.sevenDay ?? '—';
    case 'month':
      return comparison?.thirtyDay ?? '—';
    default: {
      const exhaustive: never = span;
      return exhaustive;
    }
  }
}

function weightCaption(span: WeightSpan, comparison: WindowComparison | undefined): string {
  switch (span) {
    case 'day':
      return 'Day shows the latest Apple Health weight. No daily sample series was shared, so this is not a day-by-day chart.';
    case 'week':
      return comparison?.sevenDay
        ? 'Week shows the 7-day average already stored from Apple Health.'
        : 'Apple Health has no 7-day weight average.';
    case 'month':
      return comparison?.thirtyDay
        ? 'Month shows the 30-day average already stored from Apple Health.'
        : 'Apple Health has no 30-day weight average.';
    default: {
      const exhaustive: never = span;
      return exhaustive;
    }
  }
}

function WindowTrack({
  latest,
  seven,
  thirty,
}: {
  latest: number | null;
  seven: number | null;
  thirty: number | null;
}) {
  const marks = [
    latest != null ? { key: 'latest', label: 'Latest', value: latest, color: COLORS.primary } : null,
    seven != null ? { key: 'seven', label: '7-day', value: seven, color: COLORS.primaryLight } : null,
    thirty != null ? { key: 'thirty', label: '30-day', value: thirty, color: COLORS.sun } : null,
  ].filter((mark): mark is { key: string; label: string; value: number; color: string } => mark != null);
  if (marks.length < 2) return null;
  const values = marks.map((mark) => mark.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const digits = marks.some((mark) => !Number.isInteger(mark.value)) ? 1 : 0;
  return (
    <View style={styles.trackBlock}>
      <View style={styles.track}>
        {marks.map((mark) => (
          <View
            key={mark.key}
            style={[
              styles.mark,
              { backgroundColor: mark.color, left: `${((mark.value - min) / span) * 100}%` },
            ]}
          />
        ))}
      </View>
      <View style={styles.legend}>
        {marks.map((mark) => (
          <Text key={mark.key} style={styles.legendText}>
            {mark.label} {mark.value.toFixed(digits)}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceOn]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextOn]}>{label}</Text>
    </TouchableOpacity>
  );
}

function Silhouette() {
  return (
    <View style={styles.figure} accessibilityElementsHidden>
      <View style={styles.head} />
      <View style={styles.limbRow}>
        <View style={styles.arm} />
        <View style={styles.torso} />
        <View style={styles.arm} />
      </View>
      <View style={styles.limbRow}>
        <View style={styles.leg} />
        <View style={styles.legGap} />
        <View style={styles.leg} />
      </View>
    </View>
  );
}

function RegionCard({ slot, mode }: { slot: SegmentSlot; mode: RegionMode }) {
  const kind = mode === 'fat' ? 'Fat' : 'Lean';
  return (
    <View style={styles.region} accessibilityLabel={`${slot.label} ${kind}, unavailable`}>
      <Text style={styles.regionLabel}>{slot.label}</Text>
      <Text style={styles.regionValue}>Unavailable</Text>
      <Text style={styles.regionKind}>{kind}</Text>
    </View>
  );
}

function StatCell({ reading, fallback }: { reading: CompositionReading | undefined; fallback?: string }) {
  const present = reading?.present;
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{reading?.label ?? fallback}</Text>
      <Text style={[styles.statValue, !present && styles.mutedValue]}>{present ? reading?.display : '—'}</Text>
      <Text style={styles.statUnit}>{present ? reading?.unit || ' ' : 'Unavailable'}</Text>
    </View>
  );
}

function MetricBlock({ reading }: { reading: CompositionReading | undefined }) {
  if (!reading) return null;
  const latest = numericDisplay(reading.display);
  const windows = windowsFromDetail(reading.detail);
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{reading.label}</Text>
      <View style={styles.valueRow}>
        <Text style={[styles.metricValue, !reading.present && styles.mutedValue]}>{reading.display}</Text>
        {reading.present && reading.unit ? <Text style={styles.metricUnit}>{reading.unit}</Text> : null}
      </View>
      <Text style={styles.metricDetail}>{reading.detail}</Text>
      {reading.present ? <WindowTrack latest={latest} seven={windows.seven} thirty={windows.thirty} /> : null}
    </View>
  );
}

function UnavailablePanel({ title, note, names, nativeID }: { title: string; note: string; names: string[]; nativeID: string }) {
  return (
    <View nativeID={nativeID}>
      <Text style={styles.section}>{title}</Text>
      <View style={styles.gapPanel}>
        <Text style={styles.gapTitle}>Unavailable</Text>
        <Text style={styles.note}>{note}</Text>
        <View style={styles.chips}>
          {names.map((name) => (
            <View key={name} style={styles.chip}>
              <Text style={styles.chipText}>{name}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

export function BodyCompositionCard({ model }: { model: BodyCompositionModel }) {
  const [mode, setMode] = useState<RegionMode>('fat');
  const [span, setSpan] = useState<WeightSpan>('week');
  const weight = findReading(model, 'Weight');
  const weightCompare = findComparison(model, 'Weight');
  const age = findReading(model, 'Age');
  const height = findReading(model, 'Height');
  const arms = model.segments.filter((slot) => slot.id.endsWith('arm'));
  const legs = model.segments.filter((slot) => slot.id.endsWith('leg'));
  const torso = model.segments.find((slot) => slot.id === 'torso');
  const rightArm = arms.find((slot) => slot.id.startsWith('right'));
  const leftArm = arms.find((slot) => slot.id.startsWith('left'));
  const rightLeg = legs.find((slot) => slot.id.startsWith('right'));
  const leftLeg = legs.find((slot) => slot.id.startsWith('left'));
  const seven = shownNumber(weightCompare?.sevenDay);
  const thirty = shownNumber(weightCompare?.thirtyDay);
  const fundamentals = ['Weight', 'BMI', 'Body fat', 'Body fat mass', 'Lean mass', 'Lean mass %', 'Height', 'Waist'];
  const metabolic = ['Basal energy', 'Heart rate', 'Resting heart rate'];

  return (
    <View style={styles.card} nativeID="body-composition">
      <Text style={styles.eyebrow}>Apple Health</Text>
      <Text style={styles.title}>Body composition</Text>
      <Text style={styles.sub}>
        Readings appear when Apple Health has shared them. Body fat mass and lean mass percentage are calculated from
        those readings. Sections Apple Health does not provide stay in place and stay empty.
      </Text>

      <View nativeID="body-figure" style={styles.stage}>
        <View style={styles.statRow}>
          <StatCell reading={age} />
          <View style={styles.stat}>
            <Text style={styles.statLabel}>Metabolic age</Text>
            <Text style={[styles.statValue, styles.mutedValue]}>—</Text>
            <Text style={styles.statUnit}>Unavailable</Text>
          </View>
          <StatCell reading={height} />
        </View>

        <View style={styles.choiceRow}>
          <Choice label="Lean" selected={mode === 'lean'} onPress={() => setMode('lean')} />
          <Choice label="Fat" selected={mode === 'fat'} onPress={() => setMode('fat')} />
        </View>

        <View style={styles.stageBody}>
          <View style={styles.figureWrap}>
            <Silhouette />
          </View>
          {rightArm ? (
            <View style={styles.slotLeftTop}>
              <RegionCard slot={rightArm} mode={mode} />
            </View>
          ) : null}
          {leftArm ? (
            <View style={styles.slotRightTop}>
              <RegionCard slot={leftArm} mode={mode} />
            </View>
          ) : null}
          {torso ? (
            <View style={styles.slotCenter}>
              <RegionCard slot={torso} mode={mode} />
            </View>
          ) : null}
          {rightLeg ? (
            <View style={styles.slotLeftBottom}>
              <RegionCard slot={rightLeg} mode={mode} />
            </View>
          ) : null}
          {leftLeg ? (
            <View style={styles.slotRightBottom}>
              <RegionCard slot={leftLeg} mode={mode} />
            </View>
          ) : null}
        </View>
        <Text style={styles.note}>{model.segmentNote}</Text>
      </View>

      <View nativeID="body-fundamentals">
        <Text style={styles.section}>Body composition fundamentals</Text>
        {fundamentals.map((label) => (
          <MetricBlock key={label} reading={findReading(model, label)} />
        ))}
        <View style={styles.goalRow}>
          <Text style={styles.metricLabel}>Goal weight</Text>
          <Text style={styles.note}>No goal weight is stored in Apple Health.</Text>
        </View>
      </View>

      <View nativeID="body-weight-window">
        <Text style={styles.section}>Weight over time</Text>
        <View style={styles.choiceRow}>
          <Choice label="D" selected={span === 'day'} onPress={() => setSpan('day')} />
          <Choice label="W" selected={span === 'week'} onPress={() => setSpan('week')} />
          <Choice label="M" selected={span === 'month'} onPress={() => setSpan('month')} />
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Weight</Text>
          <Text style={styles.metricValue}>{weightForSpan(span, weight, weightCompare)}</Text>
          <Text style={styles.metricDetail}>{weightCaption(span, weightCompare)}</Text>
          <WindowTrack latest={numericDisplay(weight?.display ?? '')} seven={seven} thirty={thirty} />
        </View>
      </View>

      <UnavailablePanel
        nativeID="body-fat-distribution"
        title="Fat distribution"
        note="Apple Health does not include subcutaneous fat, visceral fat, android or gynoid fat, or an A/G ratio."
        names={namesFor(model, FAT_DISTRIBUTION)}
      />
      <UnavailablePanel
        nativeID="body-muscle"
        title="Muscle and skeleton"
        note="Apple Health does not include skeletal muscle mass, skeletal mass, or bone mineral content."
        names={namesFor(model, MUSCLE)}
      />
      <UnavailablePanel
        nativeID="body-hydration"
        title="Hydration and minerals"
        note="Apple Health does not include body water, extracellular or intracellular water, or mineral mass."
        names={namesFor(model, HYDRATION)}
      />

      <View nativeID="body-metabolic">
        <Text style={styles.section}>Metabolic indicators</Text>
        <Text style={styles.note}>Basal energy is the Apple Health total, not a metabolic-age estimate.</Text>
        {metabolic.map((label) => (
          <MetricBlock key={label} reading={findReading(model, label)} />
        ))}
        <View style={styles.chips}>
          {namesFor(model, METABOLIC_GAP).map((name) => (
            <View key={name} style={styles.chip}>
              <Text style={styles.chipText}>{name} · Unavailable</Text>
            </View>
          ))}
        </View>
      </View>

      <View nativeID="body-score" style={styles.score}>
        <Text style={styles.section}>Health score</Text>
        <Text style={styles.gapTitle}>Unavailable</Text>
        <Text style={styles.note}>Apple Health does not include a health score. MedAI does not calculate one.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: COLORS.primaryLight,
  },
  title: { fontSize: 22, fontWeight: '700', color: COLORS.ink },
  sub: { fontSize: 13, lineHeight: 19, color: COLORS.muted },
  section: {
    marginTop: 6,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: COLORS.primary,
  },
  note: { fontSize: 12, lineHeight: 17, color: COLORS.muted },
  stage: {
    backgroundColor: COLORS.mint,
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  statRow: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statLabel: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  statValue: { fontSize: 18, fontWeight: '700', color: COLORS.primaryDark, marginTop: 2 },
  statUnit: { fontSize: 11, color: COLORS.muted },
  choiceRow: { flexDirection: 'row', gap: 8 },
  choice: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.card,
    paddingVertical: 8,
    alignItems: 'center',
  },
  choiceOn: { backgroundColor: COLORS.primary },
  choiceText: { fontSize: 14, fontWeight: '700', color: COLORS.primary },
  choiceTextOn: { color: '#FFFFFF' },
  stageBody: { height: 360, position: 'relative' },
  figureWrap: { position: 'absolute', left: 0, right: 0, top: 28, alignItems: 'center', zIndex: 1 },
  figure: { alignItems: 'center', opacity: 0.55 },
  head: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    marginBottom: 6,
  },
  limbRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center' },
  arm: {
    width: 16,
    height: 78,
    borderRadius: 10,
    backgroundColor: COLORS.primaryLight,
    marginTop: 8,
  },
  torso: {
    width: 58,
    height: 96,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    marginHorizontal: 6,
  },
  leg: {
    width: 20,
    height: 92,
    borderRadius: 10,
    backgroundColor: COLORS.primaryLight,
  },
  legGap: { width: 16 },
  region: {
    width: 108,
    backgroundColor: COLORS.card,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  regionLabel: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  regionValue: { fontSize: 13, fontWeight: '700', color: COLORS.muted, marginTop: 2 },
  regionKind: { fontSize: 11, color: COLORS.primaryLight, marginTop: 2 },
  slotLeftTop: { position: 'absolute', left: 0, top: 0, zIndex: 2 },
  slotRightTop: { position: 'absolute', right: 0, top: 0, zIndex: 2 },
  slotCenter: { position: 'absolute', left: '50%', marginLeft: -54, top: 132, zIndex: 2 },
  slotLeftBottom: { position: 'absolute', left: 0, bottom: 0, zIndex: 2 },
  slotRightBottom: { position: 'absolute', right: 0, bottom: 0, zIndex: 2 },
  metric: {
    backgroundColor: COLORS.bg,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2,
    marginTop: 8,
  },
  metricLabel: { fontSize: 13, fontWeight: '700', color: COLORS.muted },
  valueRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  metricValue: { fontSize: 28, fontWeight: '700', color: COLORS.primaryDark },
  mutedValue: { color: COLORS.muted },
  metricUnit: { fontSize: 14, color: COLORS.muted, marginBottom: 4 },
  metricDetail: { fontSize: 12, lineHeight: 17, color: COLORS.muted },
  goalRow: {
    marginTop: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.cream,
    gap: 4,
  },
  trackBlock: { marginTop: 8, gap: 6 },
  track: {
    height: 8,
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    position: 'relative',
  },
  mark: {
    position: 'absolute',
    top: -4,
    width: 14,
    height: 14,
    borderRadius: 7,
    marginLeft: -7,
    borderWidth: 2,
    borderColor: COLORS.card,
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  legendText: { fontSize: 11, color: COLORS.muted },
  gapPanel: {
    marginTop: 8,
    backgroundColor: COLORS.cream,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  gapTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderRadius: 999,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  chipText: { fontSize: 12, color: COLORS.ink },
  score: {
    backgroundColor: COLORS.bg,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 4,
  },
});
