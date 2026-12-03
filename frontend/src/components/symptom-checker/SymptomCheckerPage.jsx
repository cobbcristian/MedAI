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
  LinearProgress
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
  TrendingUp
} from '@mui/icons-material';
import aiService from '../../services/aiService';
import { getApiErrorMessage } from '../../services/api';

const SymptomCheckerPage = () => {
  const [symptoms, setSymptoms] = useState('');
  const [selectedSymptoms, setSelectedSymptoms] = useState([]);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [analysisError, setAnalysisError] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const commonSymptoms = [
    'Headache', 'Fever', 'Cough', 'Fatigue', 'Nausea', 'Dizziness',
    'Chest Pain', 'Shortness of Breath', 'Joint Pain', 'Abdominal Pain',
    'Rash', 'Swelling', 'Loss of Appetite', 'Insomnia', 'Anxiety', 'Depression',
    'Back Pain', 'Neck Pain', 'Sore Throat', 'Runny Nose', 'Sneezing',
    'Muscle Pain', 'Stiffness', 'Tingling', 'Numbness', 'Vision Problems'
  ];

  const handleSymptomToggle = (symptom) => {
    setSelectedSymptoms(prev => 
      prev.includes(symptom) 
        ? prev.filter(s => s !== symptom)
        : [...prev, symptom]
    );
  };

  const analyzeSymptoms = async () => {
    if (!symptoms.trim() && selectedSymptoms.length === 0) {
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    const allSymptoms = [
      ...selectedSymptoms,
      ...symptoms.split(',').map((s) => s.trim()).filter(Boolean),
    ];
    const symptomText = allSymptoms.join(', ');

    try {
      const analysis = await aiService.comprehensiveDiagnosis({
        symptoms: symptomText,
        freeText: symptoms.trim(),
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
        AI Symptom Checker
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
        Describe your symptoms and receive AI-powered analysis and recommendations
      </Typography>

      <Grid container spacing={4}>
        {/* Input Section */}
        <Grid item xs={12} md={6}>
          <Card sx={{ boxShadow: 2 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom sx={{ fontWeight: 'bold' }}>
                Select Your Symptoms
              </Typography>
              
              <TextField
                fullWidth
                multiline
                rows={4}
                label="Describe your symptoms in detail"
                value={symptoms}
                onChange={(e) => setSymptoms(e.target.value)}
                sx={{ mb: 3 }}
                placeholder="Describe your symptoms, when they started, and any other relevant details..."
              />

              <Typography variant="h6" gutterBottom sx={{ fontWeight: 'bold' }}>
                Common Symptoms (select all that apply)
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 3 }}>
                {commonSymptoms.map((symptom) => (
                  <Chip
                    key={symptom}
                    label={symptom}
                    onClick={() => handleSymptomToggle(symptom)}
                    color={selectedSymptoms.includes(symptom) ? 'primary' : 'default'}
                    variant={selectedSymptoms.includes(symptom) ? 'filled' : 'outlined'}
                    sx={{ cursor: 'pointer' }}
                  />
                ))}
              </Box>

              <Button
                fullWidth
                variant="contained"
                size="large"
                onClick={analyzeSymptoms}
                disabled={isAnalyzing || (!symptoms.trim() && selectedSymptoms.length === 0)}
                startIcon={<Psychology />}
                sx={{ py: 1.5 }}
              >
                {isAnalyzing ? 'Analyzing...' : 'ANALYZE SYMPTOMS'}
              </Button>

              {isAnalyzing && (
                <Box sx={{ mt: 2 }}>
                  <LinearProgress />
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    AI is analyzing your symptoms...
                  </Typography>
                </Box>
              )}
            </CardContent>
          </Card>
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

                  <Accordion>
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
                </Box>
              ) : (
                <Box sx={{ textAlign: 'center', py: 4 }}>
                  <Psychology sx={{ fontSize: 64, color: 'grey.400', mb: 2 }} />
                  <Typography variant="body1" color="text.secondary">
                    Enter your symptoms to get AI analysis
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

export default SymptomCheckerPage; 