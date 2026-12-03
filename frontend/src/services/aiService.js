import api from './api';

// Use same URL logic as api.js - single source of truth for backend
const API_URL = process.env.REACT_APP_API_URL || process.env.REACT_APP_AI_BACKEND_URL;
const AI_BACKEND_URL = process.env.REACT_APP_AI_BACKEND_URL || API_URL;

class AIService {
  constructor() {
    this.baseURL = AI_BACKEND_URL || API_URL || 'https://medai-production-45a2.up.railway.app';
  }

  // Scan Analysis (uses api for auth token)
  async analyzeMedicalScan(file, patientId, scanType) {
    const formData = new FormData();
    formData.append('file', file);
    if (patientId) formData.append('patient_id', patientId);
    if (scanType) formData.append('scan_type', scanType);
    const { data } = await api.post('/analyze/scan', formData);
    return data;
  }

  // Bloodwork Analysis (uses api for auth token)
  async analyzeBloodwork(file, patientId) {
    const formData = new FormData();
    formData.append('file', file);
    if (patientId) formData.append('patient_id', patientId);
    const { data } = await api.post('/analyze/bloodwork', formData);
    return data;
  }

  async analyzeBloodworkEnhanced(file, patientId, patientAge, patientGender) {
    const formData = new FormData();
    formData.append('file', file);
    if (patientId) formData.append('patient_id', patientId);
    if (patientAge != null && patientAge !== '') formData.append('patient_age', String(patientAge));
    if (patientGender) formData.append('patient_gender', patientGender);
    const { data } = await api.post('/analyze/bloodwork/enhanced', formData);
    return data;
  }

  // Recovery Prediction (uses api for auth token)
  async predictRecovery(symptoms, diagnosis, scanAnalysis, bloodworkAnalysis, patientAge, patientGender, visitFrequency) {
    const formData = new FormData();
    formData.append('symptoms', symptoms);
    formData.append('diagnosis', diagnosis);
    if (scanAnalysis) formData.append('scan_analysis', JSON.stringify(scanAnalysis));
    if (bloodworkAnalysis) formData.append('bloodwork_analysis', JSON.stringify(bloodworkAnalysis));
    if (patientAge) formData.append('patient_age', patientAge);
    if (patientGender) formData.append('patient_gender', patientGender);
    if (visitFrequency) formData.append('visit_frequency', visitFrequency);
    const { data } = await api.post('/predict/recovery', formData);
    return data;
  }

  // Doctor Feedback
  async submitFeedback(analysisId, feedbackType, doctorId, patientId, comments, modifiedDiagnosis) {
    const formData = new FormData();
    formData.append('analysis_id', analysisId);
    formData.append('feedback_type', feedbackType);
    formData.append('doctor_id', doctorId);
    formData.append('patient_id', patientId);
    if (comments) formData.append('comments', comments);
    if (modifiedDiagnosis) formData.append('modified_diagnosis', modifiedDiagnosis);
    const { data } = await api.post('/feedback', formData);
    return data;
  }

  // Model Status
  async getModelStatus() {
    const { data } = await api.get('/models/status');
    return data;
  }

  // Health Check
  async healthCheck() {
    const { data } = await api.get('/health');
    return data;
  }

  /** POST /api/ai/comprehensive-diagnosis — maps API payload to UI-friendly shape */
  mapComprehensiveDiagnosisResponse(data) {
    const d = data?.diagnosis || {};
    const urgencyRaw = String(d.urgency || 'medium').toLowerCase();
    let urgency = 'MEDIUM';
    if (['high', 'critical', 'emergency'].includes(urgencyRaw)) urgency = 'HIGH';
    if (['low', 'routine', 'mild'].includes(urgencyRaw)) urgency = 'LOW';
    const c = d.confidence;
    const confidence = typeof c === 'number' ? Math.round(c <= 1 ? c * 100 : c) : 70;
    const rec = Array.isArray(data?.recommendations) ? data.recommendations : [];
    const tp = data?.treatmentPlan || {};
    const monitoring = Array.isArray(tp.monitoring) ? tp.monitoring : [];
    const follow = tp.followUp ? [String(tp.followUp)] : [];
    const riskLabs = (Array.isArray(data?.riskFactors) ? data.riskFactors : [])
      .map((r) => (r && typeof r === 'object' ? (r.description || r.factor || '') : String(r)))
      .filter(Boolean);
    return {
      urgency,
      confidence,
      diagnosis: d.primary || 'Clinical evaluation required',
      summary:
        rec[0] ||
        'These suggestions are informational only. Consult a licensed clinician for diagnosis and treatment.',
      recommendations: rec.length ? rec : ['Schedule care with your healthcare provider'],
      suggestedActions: [...monitoring, ...follow].filter(Boolean),
      labWorkRecommendations: riskLabs.length ? riskLabs : ['Review indicated tests with your clinician'],
      severity: urgency === 'HIGH' ? 'critical' : urgency === 'MEDIUM' ? 'moderate' : 'mild',
      raw: data,
    };
  }

  async comprehensiveDiagnosis(patientData) {
    const { data } = await api.post('/api/ai/comprehensive-diagnosis', { patientData });
    return this.mapComprehensiveDiagnosisResponse(data);
  }

  // Doctor Copilot
  async generateSoapNote(context, doctorNotes, stylePreference) {
    const formData = new FormData();
    formData.append('context', JSON.stringify(context));
    if (doctorNotes) formData.append('doctor_notes', doctorNotes);
    formData.append('style_preference', stylePreference);
    const { data } = await api.post('/copilot/generate-soap', formData);
    return data;
  }

  async suggestDiagnosis(context, includeDifferential, includeConfidence) {
    const formData = new FormData();
    formData.append('context', JSON.stringify(context));
    formData.append('include_differential', includeDifferential);
    formData.append('include_confidence', includeConfidence);
    const { data } = await api.post('/copilot/suggest-diagnosis', formData);
    return data;
  }

  async summarizeVisit(context, doctorNotes, summaryType = 'comprehensive') {
    const formData = new FormData();
    formData.append('context', JSON.stringify(context));
    formData.append('doctor_notes', doctorNotes);
    formData.append('summary_type', summaryType);
    const { data } = await api.post('/copilot/summarize-visit', formData);
    return data;
  }

  async summarizeLongChart(context, chartText, focusArea = 'clinical_risks') {
    const formData = new FormData();
    formData.append('context', JSON.stringify(context));
    formData.append('chart_text', chartText);
    formData.append('focus_area', focusArea);
    const { data } = await api.post('/copilot/summarize-long-chart', formData);
    return data;
  }

  async generateFollowUpTasks(context, diagnosis, treatmentPlan = '') {
    const formData = new FormData();
    formData.append('context', JSON.stringify(context));
    formData.append('diagnosis', diagnosis);
    formData.append('treatment_plan', treatmentPlan);
    const { data } = await api.post('/copilot/generate-followup-tasks', formData);
    return data;
  }

  async reviewMedications(context, candidateMedications = []) {
    const formData = new FormData();
    formData.append('context', JSON.stringify(context));
    formData.append('candidate_medications', JSON.stringify(candidateMedications));
    const { data } = await api.post('/copilot/review-medications', formData);
    return data;
  }

  async generateAmbientNoteDraft(context, visitTranscript) {
    const formData = new FormData();
    formData.append('context', JSON.stringify(context));
    formData.append('visit_transcript', visitTranscript);
    const { data } = await api.post('/copilot/ambient-note-draft', formData);
    return data;
  }

  // Advanced AI Features
  async analyzeVoiceEmotion(audioFile, patientId, context) {
    const formData = new FormData();
    formData.append('audio_file', audioFile);
    formData.append('patient_id', patientId);
    if (context) formData.append('context', context);
    const { data } = await api.post('/ai/voice-emotion', formData);
    return data;
  }

  // Security & Compliance
  async encryptPHI(data) {
    const formData = new FormData();
    formData.append('data', data);
    const { data: result } = await api.post('/security/encrypt-phi', formData);
    return result;
  }

  async logAuditEvent(userId, action, resourceType, resourceId, ipAddress, userAgent, success, details) {
    const formData = new FormData();
    formData.append('user_id', userId);
    formData.append('action', action);
    formData.append('resource_type', resourceType);
    formData.append('resource_id', resourceId);
    formData.append('ip_address', ipAddress);
    formData.append('user_agent', userAgent);
    formData.append('success', success);
    if (details) formData.append('details', JSON.stringify(details));
    const { data } = await api.post('/security/audit-log', formData);
    return data;
  }

  // Surgical Guide (uses api for auth token)
  async getSurgicalProcedureGuide(procedureName, patientData) {
    const params = patientData ? `?patient_data=${encodeURIComponent(JSON.stringify(patientData))}` : '';
    const { data } = await api.get(`/medical-records/surgical-guide/${encodeURIComponent(procedureName)}${params}`);
    return data;
  }

  // Smart Card Generation
  async generateSmartCard(patientInfo, vaccineInfo, testInfo) {
    const { data } = await api.post('/smartcard/generate', {
      patient_info: patientInfo,
      vaccine_info: vaccineInfo,
      test_info: testInfo,
    });
    return data;
  }
}

export default new AIService(); 