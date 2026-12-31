export const COMMON_SIDE_EFFECTS = [
  'nausea',
  'vomiting',
  'diarrhea',
  'constipation',
  'headache',
  'fatigue',
  'injection-site reaction',
  'dizziness',
];

export const SEVERE_SYMPTOMS = [
  'trouble breathing',
  'swelling of the face or throat',
  'severe abdominal pain',
  'fainting',
];

export const URGENT_CARE_NOTE =
  'Severe symptoms such as trouble breathing, swelling of the face or throat, severe abdominal pain, or fainting need urgent care. Call 911 for emergencies.';

export function needsUrgentCareNote({ severity, sideEffects } = {}) {
  if (Number(severity) >= 5) return true;
  const selected = (sideEffects || []).map((item) => String(item).toLowerCase());
  return SEVERE_SYMPTOMS.some((symptom) => selected.includes(symptom));
}

export function refillCtaLabel(medication) {
  if (!medication) return 'Refill now';
  if (medication.overdue) return 'Refill overdue — request a $39 refill';
  if (medication.label) return `${medication.label} — request a $39 refill`;
  return 'Refill now';
}
