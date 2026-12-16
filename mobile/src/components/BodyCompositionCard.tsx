import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../config/env';
import {
  BodyCompositionModel,
  CompositionReading,
  SegmentSlot,
  UnavailableReading,
  WindowComparison,
} from '../services/bodyComposition';

function ReadingTile({ reading }: { reading: CompositionReading }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel}>{reading.label}</Text>
      <View style={styles.valueRow}>
        <Text style={[styles.tileValue, !reading.present && styles.tileEmpty]}>{reading.display}</Text>
        {reading.present && reading.unit ? <Text style={styles.tileUnit}>{reading.unit}</Text> : null}
      </View>
      <Text style={styles.tileDetail}>{reading.detail}</Text>
    </View>
  );
}

function SegmentCell({ slot }: { slot: SegmentSlot }) {
  return (
    <View style={styles.segment} accessibilityLabel={`${slot.label}, no segmental reading`}>
      <Text style={styles.segmentLabel}>{slot.label}</Text>
      <Text style={styles.segmentEmpty}>No segmental reading</Text>
    </View>
  );
}

function ComparisonRow({ row }: { row: WindowComparison }) {
  return (
    <View style={styles.compare}>
      <Text style={styles.tileLabel}>{row.label}</Text>
      <Text style={styles.compareValue}>7-day {row.sevenDay ?? '—'}</Text>
      <Text style={styles.compareValue}>30-day {row.thirtyDay ?? '—'}</Text>
      <Text style={styles.tileDetail}>{row.phrase}</Text>
    </View>
  );
}

function UnavailableRow({ row, note }: { row: UnavailableReading; note: string }) {
  return (
    <View style={styles.unavailableRow} accessibilityLabel={`${row.label}, ${note}`}>
      <Text style={styles.unavailableLabel}>{row.label}</Text>
      <Text style={styles.unavailableValue}>—</Text>
    </View>
  );
}

export function BodyCompositionCard({ model }: { model: BodyCompositionModel }) {
  const arms = model.segments.filter((slot) => slot.id.endsWith('arm'));
  const torso = model.segments.find((slot) => slot.id === 'torso');
  const legs = model.segments.filter((slot) => slot.id.endsWith('leg'));

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>Apple Health</Text>
      <Text style={styles.title}>Body composition</Text>
      <Text style={styles.sub}>
        Weight, body fat, lean mass, BMI, height, waist, heart rate, and basal energy appear here only when Apple
        Health has shared them. Body fat mass and lean mass percentage are calculated from those readings.
      </Text>

      {model.hasAnyReading ? (
        <>
          {model.fatShare != null ? (
            <View style={styles.barBlock}>
              <Text style={styles.barLabel}>Body fat {model.fatShare.toFixed(1)}%</Text>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { width: `${model.fatShare}%` }]} />
              </View>
            </View>
          ) : null}
          <View style={styles.grid}>
            {model.readings.map((reading) => (
              <ReadingTile key={reading.id} reading={reading} />
            ))}
          </View>
        </>
      ) : (
        <Text style={styles.empty}>
          No scale reading on this phone yet. Sync Apple Health and allow Body Mass, Body Fat Percentage, Lean Body
          Mass, BMI, Height, Waist Circumference, and Basal Energy Burned.
        </Text>
      )}

      <Text style={styles.section}>7-day and 30-day</Text>
      <Text style={styles.note}>
        Weight, body fat, lean mass, and heart rate compared with your own Apple Health averages. No chart is drawn
        when this phone has no sample history.
      </Text>
      {model.comparisons.map((row) => (
        <ComparisonRow key={row.id} row={row} />
      ))}

      <Text style={styles.section}>By region</Text>
      <View style={styles.segmentRow}>
        {arms.map((slot) => (
          <SegmentCell key={slot.id} slot={slot} />
        ))}
      </View>
      {torso ? <SegmentCell slot={torso} /> : null}
      <View style={styles.segmentRow}>
        {legs.map((slot) => (
          <SegmentCell key={slot.id} slot={slot} />
        ))}
      </View>
      <Text style={styles.note}>{model.segmentNote}</Text>

      <Text style={styles.section}>Not in Apple Health</Text>
      <Text style={styles.note}>{model.unavailableNote}</Text>
      {model.unavailable.map((row) => (
        <UnavailableRow key={row.id} row={row} note={model.unavailableNote} />
      ))}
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
    gap: 10,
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
  empty: { fontSize: 14, lineHeight: 20, color: COLORS.primaryDark },
  barBlock: { gap: 6 },
  barLabel: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  barTrack: {
    height: 10,
    borderRadius: 999,
    backgroundColor: COLORS.bg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  barFill: { height: '100%', backgroundColor: COLORS.primary, borderRadius: 999 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2,
  },
  tileLabel: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  valueRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  tileValue: { fontSize: 22, fontWeight: '700', color: COLORS.primaryDark },
  tileEmpty: { color: COLORS.muted },
  tileUnit: { fontSize: 12, color: COLORS.muted, marginBottom: 3 },
  tileDetail: { fontSize: 11, lineHeight: 15, color: COLORS.muted },
  section: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: COLORS.primary,
  },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    paddingVertical: 12,
    paddingHorizontal: 10,
    gap: 2,
  },
  segmentLabel: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  segmentEmpty: { fontSize: 12, color: COLORS.muted },
  note: { fontSize: 12, lineHeight: 17, color: COLORS.muted },
  compare: {
    backgroundColor: COLORS.bg,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 2,
  },
  compareValue: { fontSize: 14, fontWeight: '700', color: COLORS.primaryDark },
  unavailableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  unavailableLabel: { flex: 1, fontSize: 13, color: COLORS.ink },
  unavailableValue: { fontSize: 16, fontWeight: '700', color: COLORS.muted },
});
