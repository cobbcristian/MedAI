import React, { useState } from 'react';
import {
  Container,
  Typography,
  Box,
  Grid,
  Card,
  CardContent,
  TextField,
  Button,
  Chip,
  Alert,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Divider,
  LinearProgress,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Checkbox,
  FormControlLabel,
  Radio,
  RadioGroup,
  FormLabel
} from '@mui/material';
import {
  Psychology,
  LocalHospital,
  Warning,
  CheckCircle,
  Info,
  ExpandMore,
  Medication,
  Schedule,
  TrendingUp,
  Description,
  Assessment,
  Upload,
  Send,
  Save,
  History
} from '@mui/icons-material';
import aiService from '../../services/aiService';
import { getApiErrorMessage } from '../../services/api';

const PatientReporting = () => {
  const [symptomDescription, setSymptomDescription] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState([]);
  const [labWork, setLabWork] = useState({
    hasLabWork: false,
    labResults: '',
    labDate: '',
    labType: ''
  });
  const [medicalHistory, setMedicalHistory] = useState({
    currentMedications: '',
    allergies: '',
    chronicConditions: '',
    recentSurgeries: ''
  });
  const [analysisResult, setAnalysisResult] = useState(null);
  const [analysisError, setAnalysisError] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const comprehensiveSymptoms = [
    // Physical Symptoms
    'Headache', 'Fever', 'Cough', 'Fatigue', 'Nausea', 'Dizziness',
    'Chest Pain', 'Shortness of Breath', 'Joint Pain', 'Abdominal Pain',
    'Rash', 'Swelling', 'Loss of Appetite', 'Insomnia', 'Anxiety', 'Depression',
    'Back Pain', 'Neck Pain', 'Sore Throat', 'Runny Nose', 'Sneezing',
    'Muscle Pain', 'Stiffness', 'Tingling', 'Numbness', 'Vision Problems',
    'Hearing Problems', 'Balance Issues', 'Tremors', 'Seizures',
    'Palpitations', 'Irregular Heartbeat', 'High Blood Pressure',
    'Low Blood Pressure', 'Edema', 'Weight Loss', 'Weight Gain',
    'Night Sweats', 'Hot Flashes', 'Cold Intolerance', 'Heat Intolerance',
    'Hair Loss', 'Skin Changes', 'Bruising', 'Bleeding', 'Constipation',
    'Diarrhea', 'Vomiting', 'Acid Reflux', 'Heartburn', 'Bloating',
    'Gas', 'Urinary Problems', 'Sexual Dysfunction', 'Menstrual Problems',
    'Erectile Dysfunction', 'Infertility', 'Pregnancy Symptoms',
    'Menopausal Symptoms', 'Memory Problems', 'Confusion', 'Mood Changes',
    'Irritability', 'Panic Attacks', 'Phobias', 'Obsessive Thoughts',
    'Compulsive Behaviors', 'Hallucinations', 'Delusions', 'Suicidal Thoughts'
  ];

  const labWorkTypes = [
    'CBC / complete blood count',
    'CMP / comprehensive metabolic panel',
    'BMP / basic metabolic panel',
    'Lipid panel / cholesterol',
    'ApoB / Lp(a)',
    'HbA1c / glycemic control',
    'Fasting glucose / OGTT',
    'Insulin / C-peptide / HOMA-IR',
    'Thyroid panel (TSH, free T4, free T3)',
    'Thyroid antibodies (TPO, TgAb)',
    'Liver panel (AST, ALT, GGT, ALP, bilirubin)',
    'Renal panel (BUN, creatinine, eGFR)',
    'Electrolytes (Na, K, Cl, CO2)',
    'Magnesium / phosphorus / calcium / PTH',
    'Iron studies (ferritin, iron, TIBC, transferrin sat)',
    'B12 / folate / methylmalonic acid',
    'Vitamin D (25-OH)',
    'Homocysteine',
    'hs-CRP / inflammatory markers',
    'ESR / sed rate',
    'UA / urinalysis with micro',
    'Urine microalbumin / ACR',
    'Coagulation (PT/INR, PTT)',
    'D-dimer',
    'Cardiac troponin',
    'BNP / NT-proBNP',
    'CK / CK-MB',
    'Blood gas / lactate',
    'Ammonia',
    'Celiac / tTG-IgA',
    'ANA / dsDNA / ENA panel',
    'RF / anti-CCP',
    'Complement C3/C4',
    'Quantitative immunoglobulins',
    'SPEP / serum protein electrophoresis',
    'UPEP / urine protein electrophoresis',
    'Serum free light chains',
    'Tumor markers (PSA, CEA, CA-125, etc.)',
    'Sex hormones (testosterone, estradiol, LH/FSH, SHBG)',
    'DHEA-S / cortisol / ACTH',
    'Metanephrines / catecholamines',
    'Pregnancy / beta-hCG',
    'STI panel',
    'Hepatitis B/C serology',
    'HIV screening',
    'Quantiferon / TB testing',
    'Blood type / antibody screen',
    'Hemoglobin electrophoresis',
    'G6PD',
    'Lead / heavy metals',
    'Therapeutic drug monitoring',
    'Allergy-specific IgE',
    'Pharmacogenomics / PGx panel',
    'Whole-genome / exome (research context)',
    'Stool studies (culture, O&P, calprotectin)',
    'Other / custom panel',
  ];

  const handleSymptomToggle = (symptom) => {
    setSelectedSymptoms(prev => 
      prev.includes(symptom) 
        ? prev.filter(s => s !== symptom)
        : [...prev, symptom]
    );
  };

  const handleLabWorkChange = (field, value) => {
    setLabWork(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleMedicalHistoryChange = (field, value) => {
    setMedicalHistory(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const submitReport = async () => {
    if (!symptomDescription.trim() && selectedSymptoms.length === 0) {
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    const symptomList = [
      ...selectedSymptoms,
      ...symptomDescription.split(',').map((s) => s.trim()).filter(Boolean),
    ];
    const symptomText = symptomList.join(', ');

    try {
      const analysis = await aiService.comprehensiveDiagnosis({
        symptoms: symptomText,
        freeText: symptomDescription.trim(),
        labWork,
        medicalHistory,
      });
      setAnalysisResult({
        ...analysis,
        suggestedActions:
          analysis.suggestedActions?.length > 0
            ? analysis.suggestedActions
            : ['Follow the plan from your treating clinician'],
      });
    } catch (e) {
      setAnalysisResult(null);
      setAnalysisError(getApiErrorMessage(e));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const getUrgencyColor = (urgency) => {
    switch (urgency) {
      case 'HIGH': return 'error';
      case 'MEDIUM': return 'warning';
      case 'LOW': return 'success';
      default: return 'info';
    }
  };

  const getSeverityIcon = (severity) => {
    switch (severity) {
      case 'critical': return <Warning color="error" />;
      case 'moderate': return <Warning color="warning" />;
      case 'mild': return <CheckCircle color="success" />;
      default: return <Info color="info" />;
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h4" component="h1" gutterBottom sx={{ fontWeight: 'bold', color: 'primary.main' }}>
        Comprehensive Patient Reporting
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        Provide detailed information about your symptoms, lab work, and medical history for comprehensive AI analysis
      </Typography>

      <Grid container spacing={4}>
        {/* Input Section */}
        <Grid item xs={12} md={6}>
          <Card sx={{ boxShadow: 2, mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 'bold' }}>
                Symptom Description
              </Typography>
              
              <TextField
                fullWidth
                multiline
                rows={6}
                label="Describe your symptoms in detail"
                value={symptomDescription}
                onChange={(e) => setSymptomDescription(e.target.value)}
                sx={{ mb: 3 }}
                placeholder="Please describe your symptoms in detail, including when they started, how long they last, what makes them better or worse, and any other relevant information..."
              />

              <Typography variant="h6" gutterBottom sx={{ fontWeight: 'bold' }}>
                Select Symptoms (check all that apply)
              </Typography>
              <Box sx={{ maxHeight: 300, overflow: 'auto', mb: 3 }}>
                <Grid container spacing={1}>
                  {comprehensiveSymptoms.map((symptom) => (
                    <Grid item xs={6} key={symptom}>
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={selectedSymptoms.includes(symptom)}
                            onChange={() => handleSymptomToggle(symptom)}
                          />
                        }
                        label={symptom}
                      />
                    </Grid>
                  ))}
                </Grid>
              </Box>
            </CardContent>
          </Card>

          <Card sx={{ boxShadow: 2, mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 'bold' }}>
                Lab Work Information
              </Typography>
              
              <FormControlLabel
                control={
                  <Checkbox
                    checked={labWork.hasLabWork}
                    onChange={(e) => handleLabWorkChange('hasLabWork', e.target.checked)}
                  />
                }
                label="I have recent lab work to include"
                sx={{ mb: 2 }}
              />

              {labWork.hasLabWork && (
                <Box>
                  <FormControl fullWidth sx={{ mb: 2 }}>
                    <InputLabel>Type of Lab Work</InputLabel>
                    <Select
                      value={labWork.labType}
                      label="Type of Lab Work"
                      onChange={(e) => handleLabWorkChange('labType', e.target.value)}
                    >
                      {labWorkTypes.map((type) => (
                        <MenuItem key={type} value={type}>{type}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>

                  <TextField
                    fullWidth
                    label="Date of Lab Work"
                    type="date"
                    value={labWork.labDate}
                    onChange={(e) => handleLabWorkChange('labDate', e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ mb: 2 }}
                  />

                  <TextField
                    fullWidth
                    multiline
                    rows={4}
                    label="Lab Results Summary"
                    value={labWork.labResults}
                    onChange={(e) => handleLabWorkChange('labResults', e.target.value)}
                    placeholder="Please describe your lab results, including any abnormal values, normal ranges, and what your doctor said about the results..."
                  />
                </Box>
              )}
            </CardContent>
          </Card>

          <Card sx={{ boxShadow: 2, mb: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 'bold' }}>
                Medical History
              </Typography>
              
              <TextField
                fullWidth
                multiline
                rows={3}
                label="Current Medications"
                value={medicalHistory.currentMedications}
                onChange={(e) => handleMedicalHistoryChange('currentMedications', e.target.value)}
                sx={{ mb: 2 }}
                placeholder="List all current medications, including dosages and how long you've been taking them..."
              />

              <TextField
                fullWidth
                multiline
                rows={2}
                label="Allergies"
                value={medicalHistory.allergies}
                onChange={(e) => handleMedicalHistoryChange('allergies', e.target.value)}
                sx={{ mb: 2 }}
                placeholder="List any known allergies to medications, foods, or environmental factors..."
              />

              <TextField
                fullWidth
                multiline
                rows={3}
                label="Chronic Conditions"
                value={medicalHistory.chronicConditions}
                onChange={(e) => handleMedicalHistoryChange('chronicConditions', e.target.value)}
                sx={{ mb: 2 }}
                placeholder="List any chronic medical conditions, when they were diagnosed, and how they're being managed..."
              />

              <TextField
                fullWidth
                multiline
                rows={2}
                label="Recent Surgeries or Procedures"
                value={medicalHistory.recentSurgeries}
                onChange={(e) => handleMedicalHistoryChange('recentSurgeries', e.target.value)}
                placeholder="List any recent surgeries, procedures, or hospitalizations..."
              />
            </CardContent>
          </Card>

          <Button
            fullWidth
            variant="contained"
            size="large"
            onClick={submitReport}
            disabled={isAnalyzing || (!symptomDescription.trim() && selectedSymptoms.length === 0)}
            startIcon={<Send />}
            sx={{ py: 1.5 }}
          >
            {isAnalyzing ? 'Analyzing...' : 'SUBMIT COMPREHENSIVE REPORT'}
          </Button>

          {isAnalyzing && (
            <Box sx={{ mt: 2 }}>
              <LinearProgress />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                AI is analyzing your comprehensive report...
              </Typography>
            </Box>
          )}
        </Grid>

        {/* Results Section */}
        <Grid item xs={12} md={6}>
          <Card sx={{ boxShadow: 2 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 'bold' }}>
                AI Analysis Results
              </Typography>

              {analysisError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {analysisError}
                </Alert>
              )}

              {analysisResult ? (
                <Box>
                  <Alert 
                    severity={getUrgencyColor(analysisResult.urgency)} 
                    sx={{ mb: 3 }}
                    icon={getSeverityIcon(analysisResult.severity)}
                  >
                    <Typography variant="h6">
                      Urgency: {analysisResult.urgency}
                    </Typography>
                  </Alert>

                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                    <Chip 
                      label={`Confidence: ${analysisResult.confidence}%`} 
                      color="primary" 
                      sx={{ mr: 2 }}
                    />
                    <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                      {analysisResult.diagnosis}
                    </Typography>
                  </Box>

                  <Typography variant="body1" paragraph>
                    {analysisResult.summary}
                  </Typography>

                  <Accordion sx={{ mb: 2 }}>
                    <AccordionSummary expandIcon={<ExpandMore />}>
                      <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                        Recommendations
                      </Typography>
                    </AccordionSummary>
                    <AccordionDetails>
                      <List dense>
                        {analysisResult.recommendations.map((rec, index) => (
                          <ListItem key={index}>
                            <ListItemIcon>
                              <CheckCircle color="success" />
                            </ListItemIcon>
                            <ListItemText primary={rec} />
                          </ListItem>
                        ))}
                      </List>
                    </AccordionDetails>
                  </Accordion>

                  <Accordion sx={{ mb: 2 }}>
                    <AccordionSummary expandIcon={<ExpandMore />}>
                      <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                        Suggested Actions
                      </Typography>
                    </AccordionSummary>
                    <AccordionDetails>
                      <List dense>
                        {analysisResult.suggestedActions.map((action, index) => (
                          <ListItem key={index}>
                            <ListItemIcon>
                              <Schedule color="primary" />
                            </ListItemIcon>
                            <ListItemText primary={action} />
                          </ListItem>
                        ))}
                      </List>
                    </AccordionDetails>
                  </Accordion>

                  <Accordion>
                    <AccordionSummary expandIcon={<ExpandMore />}>
                      <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                        Recommended Lab Work
                      </Typography>
                    </AccordionSummary>
                    <AccordionDetails>
                      <List dense>
                        {analysisResult.labWorkRecommendations.map((lab, index) => (
                          <ListItem key={index}>
                            <ListItemIcon>
                              <Assessment color="secondary" />
                            </ListItemIcon>
                            <ListItemText primary={lab} />
                          </ListItem>
                        ))}
                      </List>
                    </AccordionDetails>
                  </Accordion>
                </Box>
              ) : (
                <Box sx={{ textAlign: 'center', py: 4 }}>
                  <Description sx={{ fontSize: 64, color: 'grey.400', mb: 2 }} />
                  <Typography variant="body1" color="text.secondary">
                    Submit your comprehensive report to get AI analysis
                  </Typography>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Alert severity="info" sx={{ mt: 4 }}>
        <Typography variant="body2">
          <strong>Disclaimer:</strong> This AI analysis is for informational purposes only and should not replace professional medical advice. Always consult with a healthcare provider for proper diagnosis and treatment.
        </Typography>
      </Alert>
    </Container>
  );
};

export default PatientReporting;
