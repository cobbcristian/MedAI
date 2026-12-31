/** Group lab observations into next-step buckets. Educational only — no diagnosis. */

export const BORDERLINE_MARGIN = 0.05;

export const LAB_GLOSSARY = {
  glucose: {
    measures: 'Glucose is the sugar circulating in blood. Labs often check it after fasting.',
    source: 'MedlinePlus: Blood Glucose Test',
  },
  'fasting glucose': {
    measures: 'Fasting glucose is blood sugar measured after not eating, used to screen how the body handles sugar.',
    source: 'MedlinePlus: Blood Glucose Test',
  },
  a1c: {
    measures: 'A1c estimates average blood sugar over about three months.',
    source: 'MedlinePlus: Hemoglobin A1C (HbA1c) Test',
  },
  hba1c: {
    measures: 'HbA1c estimates average blood sugar over about three months.',
    source: 'MedlinePlus: Hemoglobin A1C (HbA1c) Test',
  },
  ldl: {
    measures: 'LDL cholesterol is a blood fat that can build up in arteries over time.',
    source: 'MedlinePlus: LDL: The "Bad" Cholesterol',
  },
  hdl: {
    measures: 'HDL cholesterol helps carry other cholesterol away from the arteries.',
    source: 'MedlinePlus: HDL: The "Good" Cholesterol',
  },
  triglycerides: {
    measures: 'Triglycerides are a type of fat in the blood used for energy.',
    source: 'MedlinePlus: Triglycerides',
  },
  apob: {
    measures: 'Apolipoprotein B is a protein on particles that carry cholesterol in the blood.',
    source: 'MedlinePlus: Apolipoprotein B100',
  },
  'apolipoprotein b': {
    measures: 'Apolipoprotein B is a protein on particles that carry cholesterol in the blood.',
    source: 'MedlinePlus: Apolipoprotein B100',
  },
  'vitamin d': {
    measures: 'Vitamin D helps the body absorb calcium and supports bone health.',
    source: 'MedlinePlus: Vitamin D Test',
  },
  tsh: {
    measures: 'TSH is a pituitary hormone that helps regulate the thyroid.',
    source: 'MedlinePlus: TSH (Thyroid-stimulating hormone) Test',
  },
  creatinine: {
    measures: 'Creatinine is a waste product filtered by the kidneys.',
    source: 'MedlinePlus: Creatinine Test',
  },
};

const DIAGNOSIS_BLOCKLIST = [
  'you have diabetes',
  'you have cancer',
  'start taking',
  'stop taking',
  'increase your dose',
  'decrease your dose',
  'prescribe',
];

export function parseNumericValue(value) {
  if (value == null) return null;
  const match = String(value).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}

export function parseReferenceRange(referenceRange) {
  const raw = String(referenceRange || '').trim();
  if (!raw) return { kind: 'missing' };
  const normalized = raw.replace(/[–—]/g, '-').replace(/,/g, '');
  const lt = normalized.match(/^(?:<|<=|less than)\s*(-?\d+(?:\.\d+)?)/i);
  if (lt) return { kind: 'lt', high: Number(lt[1]), inclusive: normalized.startsWith('<=') };
  const gt = normalized.match(/^(?:>|>=|greater than)\s*(-?\d+(?:\.\d+)?)/i);
  if (gt) return { kind: 'gt', low: Number(gt[1]), inclusive: normalized.startsWith('>=') };
  const between = normalized.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)/);
  if (between) return { kind: 'between', low: Number(between[1]), high: Number(between[2]) };
  return { kind: 'unparsed', raw };
}

function distanceOutside(value, range) {
  if (range.kind === 'between') {
    if (value < range.low) return range.low - value;
    if (value > range.high) return value - range.high;
    return 0;
  }
  if (range.kind === 'lt') {
    if (value > range.high) return value - range.high;
    if (!range.inclusive && value === range.high) return Number.EPSILON;
    return 0;
  }
  if (range.kind === 'gt') {
    if (value < range.low) return range.low - value;
    if (!range.inclusive && value === range.low) return Number.EPSILON;
    return 0;
  }
  return 0;
}

function isBorderline(value, range) {
  if (range.kind === 'between') {
    const span = Math.max(Math.abs(range.high - range.low), 0.0001);
    const margin = span * BORDERLINE_MARGIN;
    const inside = value >= range.low && value <= range.high;
    if (!inside) return false;
    return value - range.low <= margin || range.high - value <= margin;
  }
  if (range.kind === 'lt') {
    const margin = Math.abs(range.high) * BORDERLINE_MARGIN || BORDERLINE_MARGIN;
    return value <= range.high && range.high - value <= margin;
  }
  if (range.kind === 'gt') {
    const margin = Math.abs(range.low) * BORDERLINE_MARGIN || BORDERLINE_MARGIN;
    return value >= range.low && value - range.low <= margin;
  }
  return false;
}

export function classifyObservation(observation) {
  const value = parseNumericValue(observation?.value);
  const range = parseReferenceRange(observation?.reference_range);
  if (range.kind === 'missing' || range.kind === 'unparsed' || value == null) {
    return { bucket: 'no_range', distance: 0, value, range };
  }
  const distance = distanceOutside(value, range);
  if (distance > 0) return { bucket: 'out_of_range', distance, value, range };
  if (isBorderline(value, range)) return { bucket: 'borderline', distance: 0, value, range };
  return { bucket: 'in_range', distance: 0, value, range };
}

function markerKey(observation) {
  return String(observation?.loinc || observation?.name || '').toLowerCase();
}

export function trendForObservation(observation, history) {
  const key = markerKey(observation);
  if (!key) return null;
  const earlier = (history || [])
    .filter((row) => markerKey(row) === key && row !== observation)
    .filter((row) => String(row.observed_at || '') < String(observation.observed_at || ''))
    .sort((a, b) => String(b.observed_at || '').localeCompare(String(a.observed_at || '')));
  if (!earlier.length) return null;
  const prev = parseNumericValue(earlier[0].value);
  const current = parseNumericValue(observation.value);
  if (prev == null || current == null) return null;
  if (current > prev) return 'up';
  if (current < prev) return 'down';
  return 'flat';
}

export function glossaryFor(name) {
  const key = String(name || '').toLowerCase();
  if (LAB_GLOSSARY[key]) return LAB_GLOSSARY[key];
  const found = Object.keys(LAB_GLOSSARY).find((item) => key.includes(item));
  return found ? LAB_GLOSSARY[found] : {
    measures: 'This lab marker is reported with the laboratory reference range for that test.',
    source: 'Laboratory reference range supplied with the result',
  };
}

export function questionsForMarker(observation) {
  const name = observation?.name || 'this marker';
  const value = observation?.value ?? 'the reported value';
  const unit = observation?.unit ? ` ${observation.unit}` : '';
  const range = observation?.reference_range || 'the listed range';
  return [
    `My ${name} is ${value}${unit}, compared with the range of ${range}. Should we repeat this test?`,
    `What follow-up, if any, do you recommend based on this ${name} result?`,
    `Are there lifestyle factors you want me to review before our next visit?`,
  ];
}

export function isCriticalObservation(observation) {
  const status = String(observation?.status || '').toLowerCase();
  return status === 'critical' || status === 'panic' || Boolean(observation?.critical);
}

export function isSampleObservation(observation, panel) {
  if (observation?.sample) return true;
  const text = `${panel?.summary_note || ''} ${panel?.clinician_name || ''} ${observation?.source || ''}`.toLowerCase();
  return text.includes('demo') || text.includes('sample') || text.includes('not a clinician');
}

export function observationsFromLabPanels(panels) {
  const rows = [];
  (panels || []).forEach((panel) => {
    (panel.biomarkers || []).forEach((marker, index) => {
      rows.push({
        id: `${panel.id || panel.panel_name}-${marker.name}-${index}`,
        name: marker.name,
        value: marker.value,
        unit: marker.unit,
        reference_range: marker.reference_range,
        observed_at: panel.collected_at || panel.created_at,
        status: marker.status,
        loinc: marker.loinc,
        sample: isSampleObservation(marker, panel),
        source: panel.panel_name,
      });
    });
  });
  return rows;
}

export function buildLabNextSteps(observations, panels = []) {
  const history = observations || [];
  const grouped = {
    out_of_range: [],
    borderline: [],
    in_range: [],
    no_range: [],
  };
  history.forEach((observation) => {
    const classified = classifyObservation(observation);
    const glossary = glossaryFor(observation.name);
    const item = {
      ...observation,
      bucket: classified.bucket,
      distance: classified.distance,
      trend: trendForObservation(observation, history),
      glossary,
      questions: classified.bucket === 'out_of_range' || classified.bucket === 'borderline'
        ? questionsForMarker(observation)
        : [],
      critical: isCriticalObservation(observation),
      sample: isSampleObservation(observation) || (panels || []).some((panel) => isSampleObservation(observation, panel)),
    };
    grouped[classified.bucket].push(item);
  });
  grouped.out_of_range.sort((a, b) => {
    if (a.critical !== b.critical) return a.critical ? -1 : 1;
    return (b.distance || 0) - (a.distance || 0);
  });
  const questions = [...grouped.out_of_range, ...grouped.borderline].flatMap((item) => item.questions);
  const metabolicFlag = [...grouped.out_of_range, ...grouped.borderline].some((item) =>
    /a1c|glucose|hba1c/i.test(item.name || ''),
  );
  const textBlob = JSON.stringify({ grouped, questions }).toLowerCase();
  const hasDiagnosisLanguage = DIAGNOSIS_BLOCKLIST.some((phrase) => textBlob.includes(phrase));
  return {
    grouped,
    questions,
    metabolicFlag,
    hasDiagnosisLanguage,
    disclaimer:
      'Educational grouping only. This is not a diagnosis or a treatment plan. Discuss results with a licensed clinician. For emergencies, call 911.',
  };
}

export function copyQuestionsText(questions) {
  return (questions || []).join('\n');
}
