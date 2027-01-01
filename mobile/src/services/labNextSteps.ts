export type LabObservationLike = {
  id?: string;
  name?: string;
  value?: string | null;
  unit?: string | null;
  reference_range?: string | null;
  observed_at?: string | null;
  status?: string | null;
  loinc?: string | null;
  sample?: boolean;
};

export type LabPanelLike = {
  id?: string;
  panel_name?: string;
  collected_at?: string | null;
  created_at?: string;
  summary_note?: string | null;
  clinician_name?: string | null;
  biomarkers?: Array<{
    name: string;
    value?: string;
    unit?: string;
    reference_range?: string;
    status?: string;
    loinc?: string;
  }>;
};

const BORDERLINE_MARGIN = 0.05;

function parseNumericValue(value?: string | null): number | null {
  if (value == null) return null;
  const match = String(value).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

function parseReferenceRange(referenceRange?: string | null) {
  const raw = String(referenceRange || '').trim();
  if (!raw) return { kind: 'missing' as const };
  const normalized = raw.replace(/[–—]/g, '-').replace(/,/g, '');
  const lt = normalized.match(/^(?:<|<=)\s*(-?\d+(?:\.\d+)?)/i);
  if (lt) return { kind: 'lt' as const, high: Number(lt[1]), inclusive: normalized.startsWith('<=') };
  const gt = normalized.match(/^(?:>|>=)\s*(-?\d+(?:\.\d+)?)/i);
  if (gt) return { kind: 'gt' as const, low: Number(gt[1]), inclusive: normalized.startsWith('>=') };
  const between = normalized.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)/);
  if (between) return { kind: 'between' as const, low: Number(between[1]), high: Number(between[2]) };
  return { kind: 'unparsed' as const };
}

export function classifyBucket(observation: LabObservationLike): 'out_of_range' | 'borderline' | 'in_range' | 'no_range' {
  const value = parseNumericValue(observation.value);
  const range = parseReferenceRange(observation.reference_range);
  if (value == null || range.kind === 'missing' || range.kind === 'unparsed') return 'no_range';
  if (range.kind === 'between') {
    if (value < range.low || value > range.high) return 'out_of_range';
    const span = Math.max(Math.abs(range.high - range.low), 0.0001);
    const margin = span * BORDERLINE_MARGIN;
    if (value - range.low <= margin || range.high - value <= margin) return 'borderline';
    return 'in_range';
  }
  if (range.kind === 'lt') {
    if (value > range.high || (!range.inclusive && value === range.high)) return 'out_of_range';
    const margin = Math.abs(range.high) * BORDERLINE_MARGIN || BORDERLINE_MARGIN;
    return range.high - value <= margin ? 'borderline' : 'in_range';
  }
  if (range.kind !== 'gt') return 'no_range';
  if (value < range.low || (!range.inclusive && value === range.low)) return 'out_of_range';
  const margin = Math.abs(range.low) * BORDERLINE_MARGIN || BORDERLINE_MARGIN;
  return value - range.low <= margin ? 'borderline' : 'in_range';
}

export function observationsFromPanels(panels: LabPanelLike[]): LabObservationLike[] {
  const rows: LabObservationLike[] = [];
  panels.forEach((panel) => {
    (panel.biomarkers || []).forEach((marker, index) => {
      const sampleText = `${panel.summary_note || ''} ${panel.clinician_name || ''}`.toLowerCase();
      rows.push({
        id: `${panel.id || panel.panel_name}-${marker.name}-${index}`,
        name: marker.name,
        value: marker.value,
        unit: marker.unit,
        reference_range: marker.reference_range,
        observed_at: panel.collected_at || panel.created_at,
        status: marker.status,
        loinc: marker.loinc,
        sample: sampleText.includes('demo') || sampleText.includes('sample'),
      });
    });
  });
  return rows;
}

export function groupObservations(observations: LabObservationLike[]) {
  const grouped = {
    out_of_range: [] as LabObservationLike[],
    borderline: [] as LabObservationLike[],
    in_range: [] as LabObservationLike[],
    no_range: [] as LabObservationLike[],
  };
  observations.forEach((observation) => {
    grouped[classifyBucket(observation)].push(observation);
  });
  return grouped;
}

export function questionsFor(observation: LabObservationLike): string[] {
  const name = observation.name || 'this marker';
  const value = observation.value ?? 'the reported value';
  const range = observation.reference_range || 'the listed range';
  return [
    `My ${name} is ${value}, compared with the range of ${range}. Should we repeat this test?`,
    `What follow-up, if any, do you recommend based on this ${name} result?`,
  ];
}
