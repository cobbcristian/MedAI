export function isDemoLabPanel(panel: {
  summary_note?: string | null;
  clinician_name?: string | null;
  panel_name?: string | null;
}): boolean {
  const text = `${panel.summary_note || ''} ${panel.clinician_name || ''}`.toLowerCase();
  return (
    text.includes('sample biomarker') ||
    text.includes('demo sample') ||
    text.includes('not a clinician') ||
    text.includes('not pulled from') ||
    text.includes('demo data') ||
    text.includes('demo value')
  );
}

export const DEMO_LAB_EXPLANATION =
  'This preventive biomarker panel was not pulled from Quest, Labcorp, or any lab. It is demo data created by the lab-alert preview so the screen has numbers to test. These are not your results.';
