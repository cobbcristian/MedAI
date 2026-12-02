import React, { useState, useCallback } from 'react';
import {
  Container,
  Typography,
  Box,
  Paper,
  Tabs,
  Tab,
  TextField,
  Button,
  Alert,
  CircularProgress,
  MenuItem,
  Grid,
  IconButton,
  Tooltip,
} from '@mui/material';
import { ContentCopy, LocalHospital } from '@mui/icons-material';
import aiService from '../../services/aiService';

function TabPanel({ children, value, index }) {
  if (value !== index) return null;
  return <Box sx={{ pt: 2 }}>{children}</Box>;
}

function buildNoteContext(form) {
  const symptoms = form.symptoms
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  let vitalSigns = {};
  let labResults = {};
  let scanResults = {};
  try {
    if (form.vitalSignsJson.trim()) vitalSigns = JSON.parse(form.vitalSignsJson);
  } catch {
    vitalSigns = {};
  }
  try {
    if (form.labResultsJson.trim()) labResults = JSON.parse(form.labResultsJson);
  } catch {
    labResults = {};
  }
  try {
    if (form.scanResultsJson.trim()) scanResults = JSON.parse(form.scanResultsJson);
  } catch {
    scanResults = {};
  }
  const meds = form.medications
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allergies = form.allergies
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const visitIso = form.visitDate
    ? new Date(form.visitDate).toISOString()
    : new Date().toISOString();
  return {
    patient_id: form.patientId || 'demo-patient',
    visit_date: visitIso,
    chief_complaint: form.chiefComplaint || 'Not specified',
    symptoms,
    vital_signs: vitalSigns,
    physical_exam: form.physicalExam || '',
    lab_results: labResults,
    scan_results: scanResults,
    current_medications: meds,
    allergies,
    medical_history: form.medicalHistory || '',
    family_history: form.familyHistory || '',
    social_history: form.socialHistory || '',
  };
}

const DoctorCopilotPage = () => {
  const demoCase = {
    patientId: 'demo-pt-1007',
    visitDate: new Date().toISOString().slice(0, 16),
    chiefComplaint: 'Shortness of breath with exertion and ankle swelling',
    symptoms: 'dyspnea on exertion, orthopnea, fatigue, bilateral ankle edema',
    vitalSignsJson: JSON.stringify({ bp: '148/92', hr: 104, rr: 20, spo2: '93%', temp_f: 98.7 }),
    physicalExam: 'Mild bibasilar crackles, 1+ bilateral pitting edema, no chest pain at rest.',
    labResultsJson: JSON.stringify({ bnp: 680, creatinine: 1.3, sodium: 134, potassium: 4.7 }),
    scanResultsJson: JSON.stringify({ cxr: 'mild pulmonary vascular congestion', ekg: 'sinus tachycardia' }),
    medications: 'lisinopril 20mg daily, metformin 500mg BID',
    allergies: 'penicillin',
    medicalHistory: 'Hypertension, type 2 diabetes, prior heart failure admission in 2024.',
    familyHistory: 'Father with coronary artery disease, mother with hypertension.',
    socialHistory: 'Former smoker, low activity level, high sodium diet.',
    doctorNotes:
      'Patient reports worsening dyspnea over 2 weeks, difficulty sleeping flat, swelling in both ankles. No active chest pain.',
    soapStyle: 'comprehensive',
    summaryType: 'comprehensive',
    chartText:
      'Past 12 months: 2 ED visits for volume overload. BNP trend rising from 220 to 680. Missed follow-up in January. Recurrent nonadherence to low-sodium plan. Prior echo with reduced EF. Last nephrology follow-up 8 months ago. Refill gaps noted in diuretic history.',
    chartFocusArea: 'clinical_risks',
    diagnosisForTasks: 'Acute on chronic heart failure exacerbation (suspected)',
    treatmentPlanForTasks:
      'Initiate diuretic adjustment, monitor renal function/electrolytes, reinforce sodium/fluid restrictions, cardiology follow-up.',
    candidateMedications: 'furosemide 40mg daily, spironolactone 25mg daily, carvedilol 6.25mg BID',
    visitTranscript:
      'Doctor: Tell me how you have been feeling this week. Patient: I get out of breath walking to the kitchen and my ankles are swollen. Doctor: Any chest pain? Patient: Not today, mostly shortness of breath and trouble lying flat. Doctor: We need to adjust meds, monitor labs closely, and schedule close follow-up.',
  };

  const [tab, setTab] = useState(0);
  const [form, setForm] = useState({
    patientId: '',
    visitDate: new Date().toISOString().slice(0, 16),
    chiefComplaint: '',
    symptoms: '',
    vitalSignsJson: '{}',
    physicalExam: '',
    labResultsJson: '{}',
    scanResultsJson: '{}',
    medications: '',
    allergies: '',
    medicalHistory: '',
    familyHistory: '',
    socialHistory: '',
    doctorNotes: '',
    soapStyle: 'comprehensive',
    summaryType: 'comprehensive',
    chartText: '',
    chartFocusArea: 'clinical_risks',
    diagnosisForTasks: '',
    treatmentPlanForTasks: '',
    candidateMedications: '',
    visitTranscript: '',
  });
  const [soapResult, setSoapResult] = useState(null);
  const [summaryResult, setSummaryResult] = useState(null);
  const [chartSummaryResult, setChartSummaryResult] = useState(null);
  const [followupTasksResult, setFollowupTasksResult] = useState(null);
  const [medicationReviewResult, setMedicationReviewResult] = useState(null);
  const [ambientDraftResult, setAmbientDraftResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const update = useCallback((key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
  }, []);

  const loadDemoCase = () => {
    setForm(demoCase);
    setSoapResult(null);
    setSummaryResult(null);
    setChartSummaryResult(null);
    setFollowupTasksResult(null);
    setMedicationReviewResult(null);
    setAmbientDraftResult(null);
    setError('');
  };

  const handleGenerateSoap = async () => {
    setError('');
    setSoapResult(null);
    setLoading(true);
    try {
      const ctx = buildNoteContext(form);
      const data = await aiService.generateSoapNote(
        ctx,
        form.doctorNotes || undefined,
        form.soapStyle
      );
      setSoapResult(data);
    } catch (e) {
      setError(e.response?.data?.detail || e.message || 'SOAP generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSummarizeVisit = async () => {
    setError('');
    setSummaryResult(null);
    if (!form.doctorNotes.trim()) {
      setError('Visit summary requires doctor notes from the encounter.');
      return;
    }
    setLoading(true);
    try {
      const ctx = buildNoteContext(form);
      const data = await aiService.summarizeVisit(
        ctx,
        form.doctorNotes,
        form.summaryType
      );
      setSummaryResult(data);
    } catch (e) {
      setError(e.response?.data?.detail || e.message || 'Visit summary failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSummarizeLongChart = async () => {
    setError('');
    setChartSummaryResult(null);
    if (!form.chartText.trim()) {
      setError('Long chart summary requires chart text.');
      return;
    }
    setLoading(true);
    try {
      const ctx = buildNoteContext(form);
      const data = await aiService.summarizeLongChart(
        ctx,
        form.chartText,
        form.chartFocusArea
      );
      setChartSummaryResult(data);
    } catch (e) {
      setError(e.response?.data?.detail || e.message || 'Long chart summary failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateFollowUpTasks = async () => {
    setError('');
    setFollowupTasksResult(null);
    if (!form.diagnosisForTasks.trim()) {
      setError('Follow-up task generation requires a diagnosis.');
      return;
    }
    setLoading(true);
    try {
      const ctx = buildNoteContext(form);
      const data = await aiService.generateFollowUpTasks(
        ctx,
        form.diagnosisForTasks,
        form.treatmentPlanForTasks || ''
      );
      setFollowupTasksResult(data);
    } catch (e) {
      setError(e.response?.data?.detail || e.message || 'Follow-up task generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleMedicationReview = async () => {
    setError('');
    setMedicationReviewResult(null);
    const meds = form.candidateMedications
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!meds.length) {
      setError('Medication review requires candidate medications.');
      return;
    }
    setLoading(true);
    try {
      const ctx = buildNoteContext(form);
      const data = await aiService.reviewMedications(ctx, meds);
      setMedicationReviewResult(data);
    } catch (e) {
      setError(e.response?.data?.detail || e.message || 'Medication review failed');
    } finally {
      setLoading(false);
    }
  };

  const handleAmbientDraft = async () => {
    setError('');
    setAmbientDraftResult(null);
    if (!form.visitTranscript.trim()) {
      setError('Ambient note draft requires a visit transcript.');
      return;
    }
    setLoading(true);
    try {
      const ctx = buildNoteContext(form);
      const data = await aiService.generateAmbientNoteDraft(ctx, form.visitTranscript);
      setAmbientDraftResult(data);
    } catch (e) {
      setError(e.response?.data?.detail || e.message || 'Ambient draft generation failed');
    } finally {
      setLoading(false);
    }
  };

  const copyText = (text) => {
    if (text) navigator.clipboard.writeText(text);
  };

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <LocalHospital color="primary" />
        <Typography variant="h4" component="h1">
          Doctor Copilot
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Documentation assist only: draft SOAP notes and visit summaries from structured context and
        your notes. A licensed provider must review and approve all output before use in a record.
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
        <Button variant="outlined" onClick={loadDemoCase}>
          Load demo case
        </Button>
      </Box>

      <Alert severity="warning" sx={{ mb: 2 }}>
        This is not medical advice or a diagnosis. Outputs are drafts for clinician review only.
      </Alert>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
          {typeof error === 'string' ? error : JSON.stringify(error)}
        </Alert>
      )}

      <Grid container spacing={2}>
        <Grid item xs={12} md={5}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="subtitle1" gutterBottom fontWeight={600}>
              Encounter context
            </Typography>
            <TextField
              fullWidth
              size="small"
              label="Patient ID (optional)"
              value={form.patientId}
              onChange={(e) => update('patientId', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              type="datetime-local"
              label="Visit date"
              InputLabelProps={{ shrink: true }}
              value={form.visitDate}
              onChange={(e) => update('visitDate', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Chief complaint"
              value={form.chiefComplaint}
              onChange={(e) => update('chiefComplaint', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Symptoms (comma-separated)"
              value={form.symptoms}
              onChange={(e) => update('symptoms', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Physical exam"
              multiline
              minRows={2}
              value={form.physicalExam}
              onChange={(e) => update('physicalExam', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Vital signs (JSON object)"
              value={form.vitalSignsJson}
              onChange={(e) => update('vitalSignsJson', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Lab results (JSON object)"
              value={form.labResultsJson}
              onChange={(e) => update('labResultsJson', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Imaging (JSON object)"
              value={form.scanResultsJson}
              onChange={(e) => update('scanResultsJson', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Medications (comma-separated)"
              value={form.medications}
              onChange={(e) => update('medications', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Allergies (comma-separated)"
              value={form.allergies}
              onChange={(e) => update('allergies', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Medical history"
              multiline
              minRows={2}
              value={form.medicalHistory}
              onChange={(e) => update('medicalHistory', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Family history"
              value={form.familyHistory}
              onChange={(e) => update('familyHistory', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              size="small"
              label="Social history"
              value={form.socialHistory}
              onChange={(e) => update('socialHistory', e.target.value)}
              sx={{ mb: 1 }}
            />
            <TextField
              fullWidth
              label="Doctor notes (dictation / scratch)"
              multiline
              minRows={4}
              value={form.doctorNotes}
              onChange={(e) => update('doctorNotes', e.target.value)}
              placeholder="Paste encounter bullets, dictation, or your short notes here."
            />
          </Paper>
        </Grid>

        <Grid item xs={12} md={7}>
          <Paper sx={{ p: 2 }}>
            <Tabs value={tab} onChange={(_, v) => setTab(v)}>
              <Tab label="SOAP draft" />
              <Tab label="Visit summary" />
              <Tab label="Long chart summary" />
              <Tab label="Follow-up tasks" />
              <Tab label="Medication safety" />
              <Tab label="Ambient draft" />
            </Tabs>

            <TabPanel value={tab} index={0}>
              <TextField
                select
                fullWidth
                size="small"
                label="SOAP style"
                value={form.soapStyle}
                onChange={(e) => update('soapStyle', e.target.value)}
                sx={{ mb: 2, maxWidth: 280 }}
              >
                <MenuItem value="comprehensive">Comprehensive</MenuItem>
                <MenuItem value="concise">Concise</MenuItem>
                <MenuItem value="billing_focused">Billing-oriented</MenuItem>
              </TextField>
              <Box sx={{ display: 'flex', gap: 1, mb: 2 }}>
                <Button
                  variant="contained"
                  onClick={handleGenerateSoap}
                  disabled={loading}
                  startIcon={loading ? <CircularProgress size={18} /> : null}
                >
                  Generate SOAP draft
                </Button>
              </Box>
              {soapResult?.content && (
                <Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                    <Typography variant="subtitle2">Draft</Typography>
                    <Tooltip title="Copy">
                      <IconButton size="small" onClick={() => copyText(soapResult.content)}>
                        <ContentCopy fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                  <Paper variant="outlined" sx={{ p: 2, whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                    {soapResult.content}
                  </Paper>
                </Box>
              )}
            </TabPanel>

            <TabPanel value={tab} index={1}>
              <TextField
                select
                fullWidth
                size="small"
                label="Summary type"
                value={form.summaryType}
                onChange={(e) => update('summaryType', e.target.value)}
                sx={{ mb: 2, maxWidth: 280 }}
              >
                <MenuItem value="comprehensive">Comprehensive</MenuItem>
                <MenuItem value="brief">Brief</MenuItem>
                <MenuItem value="patient_facing">Patient-facing (education tone)</MenuItem>
              </TextField>
              <Box sx={{ mb: 2 }}>
                <Button
                  variant="contained"
                  onClick={handleSummarizeVisit}
                  disabled={loading}
                  startIcon={loading ? <CircularProgress size={18} /> : null}
                >
                  Generate visit summary
                </Button>
              </Box>
              {summaryResult?.content && (
                <Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                    <Typography variant="subtitle2">Draft</Typography>
                    <Tooltip title="Copy">
                      <IconButton size="small" onClick={() => copyText(summaryResult.content)}>
                        <ContentCopy fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Box>
                  <Paper variant="outlined" sx={{ p: 2, whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                    {summaryResult.content}
                  </Paper>
                </Box>
              )}
            </TabPanel>

            <TabPanel value={tab} index={2}>
              <TextField
                select
                fullWidth
                size="small"
                label="Focus area"
                value={form.chartFocusArea}
                onChange={(e) => update('chartFocusArea', e.target.value)}
                sx={{ mb: 2, maxWidth: 320 }}
              >
                <MenuItem value="clinical_risks">Clinical risks</MenuItem>
                <MenuItem value="care_gaps">Care gaps</MenuItem>
                <MenuItem value="trend_changes">Trend changes</MenuItem>
              </TextField>
              <TextField
                fullWidth
                label="Historical chart text"
                multiline
                minRows={6}
                value={form.chartText}
                onChange={(e) => update('chartText', e.target.value)}
                sx={{ mb: 2 }}
              />
              <Button
                variant="contained"
                onClick={handleSummarizeLongChart}
                disabled={loading}
                startIcon={loading ? <CircularProgress size={18} /> : null}
                sx={{ mb: 2 }}
              >
                Generate chart summary
              </Button>
              {chartSummaryResult?.content && (
                <Paper variant="outlined" sx={{ p: 2, whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                  {chartSummaryResult.content}
                </Paper>
              )}
            </TabPanel>

            <TabPanel value={tab} index={3}>
              <TextField
                fullWidth
                size="small"
                label="Diagnosis"
                value={form.diagnosisForTasks}
                onChange={(e) => update('diagnosisForTasks', e.target.value)}
                sx={{ mb: 2 }}
              />
              <TextField
                fullWidth
                label="Treatment plan (optional)"
                multiline
                minRows={3}
                value={form.treatmentPlanForTasks}
                onChange={(e) => update('treatmentPlanForTasks', e.target.value)}
                sx={{ mb: 2 }}
              />
              <Button
                variant="contained"
                onClick={handleGenerateFollowUpTasks}
                disabled={loading}
                startIcon={loading ? <CircularProgress size={18} /> : null}
                sx={{ mb: 2 }}
              >
                Generate follow-up task plan
              </Button>
              {followupTasksResult?.content && (
                <Paper variant="outlined" sx={{ p: 2, whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                  {followupTasksResult.content}
                </Paper>
              )}
            </TabPanel>

            <TabPanel value={tab} index={4}>
              <TextField
                fullWidth
                label="Candidate medications (comma-separated)"
                value={form.candidateMedications}
                onChange={(e) => update('candidateMedications', e.target.value)}
                sx={{ mb: 2 }}
              />
              <Button
                variant="contained"
                onClick={handleMedicationReview}
                disabled={loading}
                startIcon={loading ? <CircularProgress size={18} /> : null}
                sx={{ mb: 2 }}
              >
                Run medication safety review
              </Button>
              {medicationReviewResult?.content && (
                <Paper variant="outlined" sx={{ p: 2, whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                  {medicationReviewResult.content}
                </Paper>
              )}
            </TabPanel>

            <TabPanel value={tab} index={5}>
              <TextField
                fullWidth
                label="Visit transcript / dictation"
                multiline
                minRows={8}
                value={form.visitTranscript}
                onChange={(e) => update('visitTranscript', e.target.value)}
                sx={{ mb: 2 }}
              />
              <Button
                variant="contained"
                onClick={handleAmbientDraft}
                disabled={loading}
                startIcon={loading ? <CircularProgress size={18} /> : null}
                sx={{ mb: 2 }}
              >
                Generate ambient note draft
              </Button>
              {ambientDraftResult?.content && (
                <Paper variant="outlined" sx={{ p: 2, whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                  {ambientDraftResult.content}
                </Paper>
              )}
            </TabPanel>
          </Paper>
        </Grid>
      </Grid>
    </Container>
  );
};

export default DoctorCopilotPage;
