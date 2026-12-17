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

function detailOf(row) {
  return [row?.date, row?.detail, row?.collected_at, row?.status].filter(Boolean).join(' · ');
}

/** Short list of the real chart rows that replaced the sample block, plus where to open them. */
export function chartSummary(kind, labs, context) {
  if (sampleGateFor(kind, labs, context, false) !== 'hide') return null;
  if (kind === 'diagnostics') {
    const panels = (Array.isArray(labs) ? labs : []).filter((panel) => panel && !isDemoLabPanel(panel));
    const clinical = Array.isArray(context?.clinical?.labs) ? context.clinical.labs : [];
    const items = [
      ...panels.map((panel) => ({
        label: panel.panel_name || 'Lab panel',
        detail: detailOf(panel),
      })),
      ...clinical.map((row) => ({
        label: row?.name || 'Clinical lab',
        detail: detailOf(row),
      })),
    ].slice(0, 4);
    return {
      title: 'Your lab file',
      body: 'Sample numbers stay off this tab.',
      href: '/patient-dashboard',
      linkLabel: 'Open health hub',
      items,
    };
  }
  if (kind === 'imaging') {
    const rows = [...namedRows(context?.clinical?.procedures), ...namedRows(context?.clinical?.notes)].filter((row) =>
      IMAGING_HINT.test(`${row?.name || ''} ${row?.detail || ''}`),
    );
    return {
      title: 'Your imaging record',
      body: 'Sample studies stay off this tab.',
      href: '/patient-dashboard',
      linkLabel: 'Open health hub',
      items: rows.slice(0, 4).map((row) => ({
        label: row?.name || 'Imaging study',
        detail: detailOf(row),
      })),
    };
  }
  const metrics = Array.isArray(context?.metrics) ? context.metrics : [];
  const vo2 = metrics.find((metric) => metric?.id === 'HKQuantityTypeIdentifierVO2Max');
  const value = vo2?.latest ?? vo2?.avg_30d ?? vo2?.avg_7d;
  return {
    title: 'Your longevity reading',
    body: 'The sample snapshot stays off this tab.',
    href: '/patient-dashboard',
    linkLabel: 'Open health hub',
    items: typeof value === 'number' ? [{ label: 'VO2 max', detail: `${value} mL/kg/min` }] : [{ label: 'Longevity report', detail: 'On file' }],
  };
}
