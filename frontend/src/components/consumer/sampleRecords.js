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

const IMAGING_MODALITY =
  /\b(?:mri|magnetic resonance|computed tomography|dexa|dxa|ultrasound|sonogram|echocardiogram|cimt|coronary artery calcium|coronary calcium|cac score|x-ray|xray|radiograph|mammogram|pet scan|pet(?:\s*\/\s*|-|\s+)ct|hrct|cta)\b/i;

const WORD = /[A-Za-z0-9]+(?:[-/'][A-Za-z0-9]+)*/g;

/** "CT surgery" is an operation. The word in front of it does not make it a scan. */
const OPERATION = /^(?:surgery|surgeon|surgical)$/i;

/** A department name after CT is a scan only when the word before it names the exam. */
const DEPARTMENT = /^(?:team|service|clinic)$/i;

const STUDY_WORD =
  /^(?:chest|cardiac|heart|liver|head|brain|neck|abdomen|abdominal|abd|pelvis|pelvic|lung|pulmonary|sinus|sinuses|spine|lumbar|cervical|thoracic|thorax|coronary|renal|kidney|aorta|aortic|hip|extremity|shoulder|knee|ankle|wrist|elbow|foot|hand|arm|leg|breast|prostate|pancreas|spleen|adrenal|bowel|colon|bone|orbit|wholebody|cap|scan|imaging|diagnostic|contrast|noncontrast|lowdose|dose|screening|tissue|soft|enterography|angiogram|angiography|angio)$/i;

function namesStudy(token) {
  return STUDY_WORD.test(token.replace(/-/g, ''));
}

/**
 * A CT token is a study when the next word names the exam ("CT hip", "Liver CT").
 * "CT clinic" counts only after a study word ("Shoulder CT clinic", "Low dose CT clinic").
 * Visit labels such as "pre-op CT clinic" and "CT surgery" do not.
 */
function hasNamedCt(text) {
  const tokens = text.match(WORD) || [];
  for (let i = 0; i < tokens.length; i += 1) {
    if (!/^ct$/i.test(tokens[i])) continue;
    const prev = i > 0 ? tokens[i - 1] : '';
    const next = i + 1 < tokens.length ? tokens[i + 1] : '';
    if (OPERATION.test(next)) continue;
    if (DEPARTMENT.test(next)) {
      if (prev && namesStudy(prev)) return true;
      continue;
    }
    return true;
  }
  return false;
}

function namedRows(rows) {
  return Array.isArray(rows) ? rows : [];
}

function fieldIsStudy(text) {
  if (!text || /\bguid(?:ed|ance)\b/i.test(text)) return false;
  return IMAGING_MODALITY.test(text) || hasNamedCt(text);
}

/**
 * The procedure name is judged on its own, so a detail that starts with
 * clinic, service, or team cannot hide "Shoulder CT". Guidance does not count.
 */
export function isImagingStudy(row) {
  if (fieldIsStudy(row?.name || '')) return true;
  return fieldIsStudy(row?.detail || '');
}

export function hasImagingChart(clinical) {
  const rows = [...namedRows(clinical?.procedures), ...namedRows(clinical?.notes)];
  return rows.some((row) => isImagingStudy(row));
}

/** A watch VO2 max is not a longevity file. Only a stored longevity report replaces the sample. */
export function hasLongevityChart(context) {
  const report = context?.longevity;
  return Boolean(report && typeof report === 'object' && !Array.isArray(report) && Object.keys(report).length > 0);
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
      isImagingStudy(row),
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
  const report = context?.longevity && typeof context.longevity === 'object' ? context.longevity : {};
  const items = Object.entries(report)
    .filter(([, value]) => value != null && value !== '')
    .slice(0, 4)
    .map(([key, value]) => ({
      label: key.replace(/_/g, ' '),
      detail: typeof value === 'object' ? '' : String(value),
    }));
  return {
    title: 'Your longevity report',
    body: 'The sample snapshot stays off this tab.',
    href: '/patient-dashboard',
    linkLabel: 'Open health hub',
    items: items.length ? items : [{ label: 'Longevity report', detail: 'On file' }],
  };
}
