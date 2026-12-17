/** Demo panels created by the lab-alert preview are not a chart on the account. */
export function isDemoLabPanel(panel) {
  if (!panel || typeof panel !== 'object') return true;
  const text = `${panel.summary_note || ''} ${panel.clinician_name || ''} ${panel.panel_name || ''}`.toLowerCase();
  return (
    text.includes('sample biomarker') ||
    text.includes('demo sample') ||
    text.includes('not a clinician') ||
    text.includes('not pulled from') ||
    text.includes('demo data') ||
    text.includes('demo value')
  );
}

export function hasRealLabPanels(results) {
  return Array.isArray(results) && results.some((panel) => panel && !isDemoLabPanel(panel));
}

const IMAGING_HINT =
  /\b(mri|computed tomography|ct scan|dexa|dxa|ultrasound|cac|cimt|x-ray|xray|pet scan|mammogram|coronary calcium|carotid)\b/i;

function namedRows(rows) {
  return Array.isArray(rows) ? rows : [];
}

export function hasImagingChart(clinical) {
  const rows = [...namedRows(clinical?.procedures), ...namedRows(clinical?.notes)];
  return rows.some((row) => IMAGING_HINT.test(`${row?.name || ''} ${row?.detail || ''}`));
}

export function hasLongevityChart(context) {
  if (!context || typeof context !== 'object') return false;
  if (context.longevity && typeof context.longevity === 'object') return true;
  const metrics = Array.isArray(context.metrics) ? context.metrics : [];
  return metrics.some(
    (metric) =>
      metric?.id === 'HKQuantityTypeIdentifierVO2Max' &&
      (typeof metric.latest === 'number' || typeof metric.avg_30d === 'number' || typeof metric.avg_7d === 'number'),
  );
}

export function hasRealDiagnostics(labs, context) {
  const clinicalLabs = context?.clinical?.labs;
  return hasRealLabPanels(labs) || (Array.isArray(clinicalLabs) && clinicalLabs.length > 0);
}

/**
 * Hide the sample block only after a successful read finds a real chart.
 * A failed request leaves the sample up, because the account state is unknown.
 */
export function sampleGateFor(kind, labs, context, requestsFailed) {
  if (requestsFailed) return 'show';
  if (kind === 'diagnostics' && hasRealDiagnostics(labs, context)) return 'hide';
  if (kind === 'imaging' && hasImagingChart(context?.clinical)) return 'hide';
  if (kind === 'longevity' && hasLongevityChart(context)) return 'hide';
  return 'show';
}
