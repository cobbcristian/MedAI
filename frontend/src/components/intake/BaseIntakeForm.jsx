import React, { useState } from 'react';
import {
  Container,
  Paper,
  Typography,
  Box,
  Stepper,
  Step,
  StepLabel,
  Button,
  TextField,
  FormControl,
  FormControlLabel,
  FormLabel,
  RadioGroup,
  Radio,
  Checkbox,
  Select,
  MenuItem,
  InputLabel,
  Grid,
  Alert,
  Chip,
  Divider,
  CircularProgress,
  Card,
  CardContent
} from '@mui/material';
import {
  ArrowBack,
  ArrowForward,
  LocalPharmacy,
  CheckCircle,
  Security
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';

const CASH_PHARMACY_OPTIONS = [
  { 
    id: 'costplus', 
    name: 'Cost Plus Drugs', 
    description: 'Mark Cuban\'s transparent pharmacy',
    url: 'https://costplusdrugs.com'
  },
  { 
    id: 'amazon', 
    name: 'Amazon Pharmacy / RxPass', 
    description: '$5/mo for 80+ generics',
    url: 'https://pharmacy.amazon.com'
  },
  { 
    id: 'healthwarehouse', 
    name: 'HealthWarehouse', 
    description: 'Licensed US online pharmacy',
    url: 'https://healthwarehouse.com'
  },
  { 
    id: 'lillydirect', 
    name: 'LillyDirect', 
    description: 'Direct from Eli Lilly (Zepbound)',
    url: 'https://lillydirect.com',
    forCategories: ['glp1']
  },
  { 
    id: 'novocare', 
    name: 'NovoCare', 
    description: 'Novo Nordisk savings (Wegovy)',
    url: 'https://novocare.com',
    forCategories: ['glp1']
  },
  { 
    id: 'local', 
    name: 'Local Florida Pharmacy', 
    description: 'We\'ll send to your chosen pharmacy',
    requiresAddress: true
  }
];

const FLORIDA_COUNTIES = [
  'Alachua', 'Baker', 'Bay', 'Bradford', 'Brevard', 'Broward', 'Calhoun', 'Charlotte',
  'Citrus', 'Clay', 'Collier', 'Columbia', 'DeSoto', 'Dixie', 'Duval', 'Escambia',
  'Flagler', 'Franklin', 'Gadsden', 'Gilchrist', 'Glades', 'Gulf', 'Hamilton', 'Hardee',
  'Hendry', 'Hernando', 'Highlands', 'Hillsborough', 'Holmes', 'Indian River', 'Jackson',
  'Jefferson', 'Lafayette', 'Lake', 'Lee', 'Leon', 'Levy', 'Liberty', 'Madison',
  'Manatee', 'Marion', 'Martin', 'Miami-Dade', 'Monroe', 'Nassau', 'Okaloosa', 'Okeechobee',
  'Orange', 'Osceola', 'Palm Beach', 'Pasco', 'Pinellas', 'Polk', 'Putnam', 'Santa Rosa',
  'Sarasota', 'Seminole', 'St. Johns', 'St. Lucie', 'Sumter', 'Suwannee', 'Taylor', 'Union',
  'Volusia', 'Wakulla', 'Walton', 'Washington'
];

const REFERRAL_DISCOUNT = 15;

const BaseIntakeForm = ({
  category,
  title,
  subtitle,
  questions,
  visitPrice = 49,
  onSubmit
}) => {
  const navigate = useNavigate();
  const [activeStep, setActiveStep] = useState(0);
  const [formData, setFormData] = useState({
    // Demographics
    firstName: '',
    lastName: '',
    dateOfBirth: '',
    email: '',
    phone: '',
    floridaCounty: '',
    confirmFloridaResident: false,
    
    // Medical history (will be extended by specific forms)
    medicalHistory: {},
    
    // Pharmacy selection
    preferredPharmacy: '',
    localPharmacyName: '',
    localPharmacyAddress: '',
    localPharmacyPhone: '',
    
    // Consent
    consentTelemedicine: false,
    consentPrivacy: false,
    consentNoTracking: true,

    // Category-specific answers
    answers: {}
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [storedReferralCode, setStoredReferralCode] = useState(null);
  const [referralValidated, setReferralValidated] = useState(false);

  // Load and validate referral code from localStorage on mount
  React.useEffect(() => {
    const validateReferral = async () => {
      const code = localStorage.getItem('medai_referral_code');
      if (code) {
        setStoredReferralCode(code); // Keep code for submit regardless of validation
        try {
          const response = await api.get(`/api/referrals/validate/${code}`);
          if (response.data.valid) {
            setReferralValidated(true);
          } else {
            // API explicitly said invalid - clear it
            localStorage.removeItem('medai_referral_code');
            setStoredReferralCode(null);
          }
        } catch (err) {
          // Network error - keep the code, let backend validate at submit time
          // Don't show discount in UI but still send code with submit
          console.warn('Could not validate referral code, will validate at submit');
        }
      }
    };
    validateReferral();
  }, []);

  // Only show discounted price if referral was validated by API
  const displayPrice = (storedReferralCode && referralValidated) ? Math.max(0, visitPrice - REFERRAL_DISCOUNT) : visitPrice;
  const hasValidReferral = storedReferralCode && referralValidated;

  const steps = ['Personal Info', 'Medical Questions', 'Pharmacy Selection', 'Review & Pay'];

  const handleInputChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const handleAnswerChange = (questionId, value) => {
    setFormData(prev => ({
      ...prev,
      answers: {
        ...prev.answers,
        [questionId]: value
      }
    }));
  };

  const validateStep = () => {
    switch (activeStep) {
      case 0: // Personal Info
        return (
          formData.firstName &&
          formData.lastName &&
          formData.dateOfBirth &&
          formData.email &&
          formData.phone &&
          formData.floridaCounty &&
          formData.confirmFloridaResident
        );
      case 1: // Medical Questions
        return questions.every(q => {
          if (!q.required) return true;
          const answer = formData.answers[q.id];
          if (answer === undefined || answer === null) return false;
          if (typeof answer === 'string' && answer.trim() === '') return false;
          if (Array.isArray(answer) && answer.length === 0) return false;
          return true;
        });
      case 2: // Pharmacy Selection
        if (!formData.preferredPharmacy) return false;
        if (formData.preferredPharmacy === 'local') {
          return formData.localPharmacyName && formData.localPharmacyAddress;
        }
        return true;
      case 3: // Review & Pay
        return formData.consentTelemedicine && formData.consentPrivacy;
      default:
        return true;
    }
  };

  const handleNext = () => {
    if (activeStep === steps.length - 1) {
      handleSubmit();
    } else {
      setActiveStep(prev => prev + 1);
    }
  };

  const handleBack = () => {
    setActiveStep(prev => prev - 1);
  };

  const handleSubmit = async () => {
    setLoading(true);
    setError(null);

    try {
      const payload = {
        category,
        visitPrice,
        patientInfo: {
          firstName: formData.firstName,
          lastName: formData.lastName,
          dateOfBirth: formData.dateOfBirth,
          email: formData.email,
          phone: formData.phone,
          floridaCounty: formData.floridaCounty
        },
        medicalAnswers: formData.answers,
        pharmacyPreference: {
          type: formData.preferredPharmacy,
          ...(formData.preferredPharmacy === 'local' && {
            name: formData.localPharmacyName,
            address: formData.localPharmacyAddress,
            phone: formData.localPharmacyPhone
          })
        },
        consents: {
          telemedicine: formData.consentTelemedicine,
          privacy: formData.consentPrivacy,
          noTracking: formData.consentNoTracking
        }
      };

      // Add referral code if present
      if (storedReferralCode) {
        payload.referralCode = storedReferralCode;
      }

      const response = await api.post('/api/intake/submit', payload);
      
      if (response.data.success) {
        // Clear referral code after successful submit to prevent reuse on same browser
        localStorage.removeItem('medai_referral_code');
        navigate(`/intake/confirmation/${response.data.intakeId}`);
      } else {
        setError(response.data.message || 'Failed to submit intake');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'An error occurred. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const availablePharmacies = CASH_PHARMACY_OPTIONS.filter(
    p => !p.forCategories || p.forCategories.includes(category)
  );

  const renderStepContent = () => {
    switch (activeStep) {
      case 0:
        return (
          <Grid container spacing={3}>
            <Grid item xs={12}>
              <Alert severity="info" sx={{ mb: 2 }}>
                You must be a Florida resident and physically located in Florida for this visit.
              </Alert>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="First Name"
                value={formData.firstName}
                onChange={(e) => handleInputChange('firstName', e.target.value)}
                required
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Last Name"
                value={formData.lastName}
                onChange={(e) => handleInputChange('lastName', e.target.value)}
                required
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Date of Birth"
                type="date"
                value={formData.dateOfBirth}
                onChange={(e) => handleInputChange('dateOfBirth', e.target.value)}
                InputLabelProps={{ shrink: true }}
                required
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth required>
                <InputLabel>Florida County</InputLabel>
                <Select
                  value={formData.floridaCounty}
                  label="Florida County"
                  onChange={(e) => handleInputChange('floridaCounty', e.target.value)}
                >
                  {FLORIDA_COUNTIES.map(county => (
                    <MenuItem key={county} value={county}>{county}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Email"
                type="email"
                value={formData.email}
                onChange={(e) => handleInputChange('email', e.target.value)}
                required
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Phone"
                type="tel"
                value={formData.phone}
                onChange={(e) => handleInputChange('phone', e.target.value)}
                required
              />
            </Grid>
            <Grid item xs={12}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formData.confirmFloridaResident}
                    onChange={(e) => handleInputChange('confirmFloridaResident', e.target.checked)}
                  />
                }
                label="I confirm I am a Florida resident and am currently physically located in Florida."
              />
            </Grid>
          </Grid>
        );

      case 1:
        return (
          <Grid container spacing={3}>
            {questions.map((question, index) => (
              <Grid item xs={12} key={question.id}>
                <Paper sx={{ p: 3 }} variant="outlined">
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold', mb: 2 }}>
                    {index + 1}. {question.text}
                    {question.required && <span style={{ color: 'red' }}> *</span>}
                  </Typography>
                  
                  {question.type === 'yesno' && (
                    <FormControl component="fieldset">
                      <RadioGroup
                        value={formData.answers[question.id] || ''}
                        onChange={(e) => handleAnswerChange(question.id, e.target.value)}
                      >
                        <FormControlLabel value="yes" control={<Radio />} label="Yes" />
                        <FormControlLabel value="no" control={<Radio />} label="No" />
                      </RadioGroup>
                    </FormControl>
                  )}

                  {question.type === 'select' && (
                    <FormControl fullWidth>
                      <Select
                        value={formData.answers[question.id] || ''}
                        onChange={(e) => handleAnswerChange(question.id, e.target.value)}
                      >
                        {question.options.map(opt => (
                          <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  )}

                  {question.type === 'text' && (
                    <TextField
                      fullWidth
                      multiline={question.multiline}
                      rows={question.multiline ? 3 : 1}
                      value={formData.answers[question.id] || ''}
                      onChange={(e) => handleAnswerChange(question.id, e.target.value)}
                      placeholder={question.placeholder}
                    />
                  )}

                  {question.type === 'checkbox' && (
                    <Box>
                      {question.options.map(opt => (
                        <FormControlLabel
                          key={opt.value}
                          control={
                            <Checkbox
                              checked={(formData.answers[question.id] || []).includes(opt.value)}
                              onChange={(e) => {
                                const current = formData.answers[question.id] || [];
                                const updated = e.target.checked
                                  ? [...current, opt.value]
                                  : current.filter(v => v !== opt.value);
                                handleAnswerChange(question.id, updated);
                              }}
                            />
                          }
                          label={opt.label}
                        />
                      ))}
                    </Box>
                  )}

                  {question.helpText && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      {question.helpText}
                    </Typography>
                  )}
                </Paper>
              </Grid>
            ))}
          </Grid>
        );

      case 2:
        return (
          <Grid container spacing={3}>
            <Grid item xs={12}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Choose Your Cash-Pay Pharmacy
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                Select where you'd like your prescription sent. All options offer transparent cash pricing.
              </Typography>
            </Grid>
            
            <Grid item xs={12}>
              <FormControl component="fieldset" fullWidth>
                <RadioGroup
                  value={formData.preferredPharmacy}
                  onChange={(e) => handleInputChange('preferredPharmacy', e.target.value)}
                >
                  {availablePharmacies.map(pharmacy => (
                    <Paper 
                      key={pharmacy.id}
                      sx={{ 
                        p: 2, 
                        mb: 2,
                        border: formData.preferredPharmacy === pharmacy.id ? 2 : 1,
                        borderColor: formData.preferredPharmacy === pharmacy.id ? 'primary.main' : 'divider',
                        cursor: 'pointer'
                      }}
                      onClick={() => handleInputChange('preferredPharmacy', pharmacy.id)}
                    >
                      <FormControlLabel
                        value={pharmacy.id}
                        control={<Radio />}
                        label={
                          <Box>
                            <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                              {pharmacy.name}
                            </Typography>
                            <Typography variant="body2" color="text.secondary">
                              {pharmacy.description}
                            </Typography>
                            {pharmacy.url && (
                              <Typography variant="caption" color="primary">
                                {pharmacy.url}
                              </Typography>
                            )}
                          </Box>
                        }
                        sx={{ width: '100%', m: 0 }}
                      />
                    </Paper>
                  ))}
                </RadioGroup>
              </FormControl>
            </Grid>

            {formData.preferredPharmacy === 'local' && (
              <>
                <Grid item xs={12}>
                  <Divider sx={{ my: 2 }} />
                  <Typography variant="subtitle2" sx={{ mb: 2 }}>
                    Local Pharmacy Details
                  </Typography>
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Pharmacy Name"
                    value={formData.localPharmacyName}
                    onChange={(e) => handleInputChange('localPharmacyName', e.target.value)}
                    required
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Pharmacy Address"
                    value={formData.localPharmacyAddress}
                    onChange={(e) => handleInputChange('localPharmacyAddress', e.target.value)}
                    required
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Pharmacy Phone"
                    value={formData.localPharmacyPhone}
                    onChange={(e) => handleInputChange('localPharmacyPhone', e.target.value)}
                  />
                </Grid>
              </>
            )}
          </Grid>
        );

      case 3:
        return (
          <Grid container spacing={3}>
            <Grid item xs={12}>
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 2 }}>
                    Visit Summary
                  </Typography>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                    <Typography>Patient</Typography>
                    <Typography sx={{ fontWeight: 'medium' }}>
                      {formData.firstName} {formData.lastName}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                    <Typography>Visit Type</Typography>
                    <Typography sx={{ fontWeight: 'medium' }}>{title}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                    <Typography>Pharmacy</Typography>
                    <Typography sx={{ fontWeight: 'medium' }}>
                      {availablePharmacies.find(p => p.id === formData.preferredPharmacy)?.name || 'Not selected'}
                    </Typography>
                  </Box>
                  <Divider sx={{ my: 2 }} />
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="h6">Visit Fee</Typography>
                    <Box sx={{ textAlign: 'right' }}>
                      {hasValidReferral ? (
                        <>
                          <Typography variant="body2" sx={{ textDecoration: 'line-through', color: 'text.secondary' }}>
                            ${visitPrice}
                          </Typography>
                          <Chip 
                            label={`$${displayPrice}`} 
                            color="success" 
                            sx={{ fontWeight: 'bold', fontSize: '1rem' }}
                          />
                          <Typography variant="caption" color="success.main" sx={{ display: 'block' }}>
                            $15 referral discount applied!
                          </Typography>
                        </>
                      ) : (
                        <Chip 
                          label={`$${visitPrice}`} 
                          color="primary" 
                          sx={{ fontWeight: 'bold', fontSize: '1rem' }}
                        />
                      )}
                    </Box>
                  </Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                    Medication cost paid separately at your chosen pharmacy
                  </Typography>
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12}>
              <Alert severity="success" icon={<Security />}>
                <strong>No tracking pixels:</strong> This page contains zero third-party advertising 
                or tracking scripts. Your health information stays private.
              </Alert>
            </Grid>

            <Grid item xs={12}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formData.consentTelemedicine}
                    onChange={(e) => handleInputChange('consentTelemedicine', e.target.checked)}
                  />
                }
                label="I consent to receive asynchronous telemedicine services and understand that a licensed Florida clinician will review my information and may prescribe medication if appropriate."
              />
            </Grid>
            <Grid item xs={12}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formData.consentPrivacy}
                    onChange={(e) => handleInputChange('consentPrivacy', e.target.checked)}
                  />
                }
                label="I have read and agree to the Privacy Policy and Terms of Service."
              />
            </Grid>
          </Grid>
        );

      default:
        return null;
    }
  };

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 'bold' }}>
          {title}
        </Typography>
        <Typography variant="body1" color="text.secondary">
          {subtitle}
        </Typography>
        {hasValidReferral ? (
          <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
            <Chip 
              label={`$${displayPrice} flat fee`} 
              color="success" 
            />
            <Typography variant="caption" color="success.main">
              (was ${visitPrice} - $15 referral discount)
            </Typography>
          </Box>
        ) : (
          <Chip 
            label={`$${visitPrice} flat fee`} 
            color="primary" 
            sx={{ mt: 1 }}
          />
        )}
      </Box>

      <Stepper activeStep={activeStep} sx={{ mb: 4 }}>
        {steps.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      <Paper sx={{ p: 4 }}>
        {renderStepContent()}

        <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 4 }}>
          <Button
            onClick={handleBack}
            disabled={activeStep === 0}
            startIcon={<ArrowBack />}
          >
            Back
          </Button>
          <Button
            variant="contained"
            onClick={handleNext}
            disabled={!validateStep() || loading}
            endIcon={loading ? <CircularProgress size={20} /> : (
              activeStep === steps.length - 1 ? <CheckCircle /> : <ArrowForward />
            )}
          >
            {activeStep === steps.length - 1 ? `Pay $${displayPrice} & Submit` : 'Continue'}
          </Button>
        </Box>
      </Paper>
    </Container>
  );
};

export default BaseIntakeForm;
