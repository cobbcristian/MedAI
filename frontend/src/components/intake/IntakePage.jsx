import React, { useState, useEffect } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Container,
  FormControl,
  FormControlLabel,
  FormHelperText,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Typography,
} from '@mui/material';
import { Check, LocalPharmacy, Share } from '@mui/icons-material';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { ASYNC_RX_PRICING, CASH_PHARMACIES } from '../../data/memberships';
import api, { getApiErrorMessage } from '../../services/api';

const categoryMapping = {
  glp1: 'glp1',
  hair: 'hair_loss',
  ed: 'ed',
  acne: 'acne',
  refill: 'refill',
  'multi-med': 'multi_med',
  multi_med: 'multi_med',
};

const IntakePage = () => {
  const { category: urlCategory } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  
  const category = categoryMapping[urlCategory] || urlCategory;
  const pricing = ASYNC_RX_PRICING[category];
  
  const [storedReferralCode, setStoredReferralCode] = useState('');
  const [referralValidation, setReferralValidation] = useState(null);
  
  useEffect(() => {
    const stored = sessionStorage.getItem('medai_referral_code');
    if (stored) {
      setStoredReferralCode(stored);
      validateReferralCode(stored);
    }
  }, []);
  
  const [formData, setFormData] = useState({
    email: '',
    phone: '',
    state: 'FL',
    floridaResidentConfirmed: false,
    consentGiven: false,
    selectedPharmacy: '',
    referralCode: '',
    medicalAnswers: {},
  });
  
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  
  const validateReferralCode = async (code) => {
    if (!code || code.length < 4) {
      setReferralValidation(null);
      return;
    }
    try {
      const { data } = await api.get(`/api/referrals/validate/${code}`);
      setReferralValidation(data);
    } catch (e) {
      setReferralValidation({ valid: false, reason: 'error' });
    }
  };
  
  const handleReferralCodeChange = (code) => {
    setFormData((prev) => ({ ...prev, referralCode: code }));
    if (code.length >= 4) {
      validateReferralCode(code);
    } else {
      setReferralValidation(null);
    }
  };
  
  const calculateFinalPrice = () => {
    if (!pricing) return 0;
    const base = pricing.priceCents;
    const discount = referralValidation?.valid ? (referralValidation.discount_cents || 1500) : 0;
    return Math.max(0, base - discount);
  };
  
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    
    try {
      const payload = {
        email: formData.email,
        phone: formData.phone || null,
        state: formData.state,
        category: category,
        medication_category: null,
        pharmacy_preference: formData.selectedPharmacy || null,
        selected_pharmacy: formData.selectedPharmacy || null,
        florida_resident_confirmed: formData.floridaResidentConfirmed,
        consent_given: formData.consentGiven,
        medical_answers: formData.medicalAnswers,
        referral_code: formData.referralCode || storedReferralCode || null,
      };
      
      const { data } = await api.post('/api/intake/submit', payload);
      setResult(data);
      sessionStorage.removeItem('medai_referral_code');
    } catch (e) {
      const msg = getApiErrorMessage(e);
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };
  
  if (!pricing) {
    return (
      <Container maxWidth="md" sx={{ py: 8 }}>
        <Alert severity="error">
          Invalid intake category. Please select a valid visit type from the{' '}
          <Button size="small" onClick={() => navigate('/memberships')}>
            pricing page
          </Button>
          .
        </Alert>
      </Container>
    );
  }
  
  if (result?.success) {
    return (
      <Container maxWidth="md" sx={{ py: 8 }}>
        <Card sx={{ p: 4, textAlign: 'center' }}>
          <Check sx={{ fontSize: 64, color: 'success.main', mb: 2 }} />
          <Typography variant="h4" sx={{ mb: 2 }}>
            Request Submitted
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Your {result.category_name} async Rx request has been submitted.
            A Florida-licensed clinician will review your information.
          </Typography>
          
          <Card sx={{ bgcolor: 'primary.light', p: 3, mb: 3, textAlign: 'left' }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>Visit Summary</Typography>
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <Typography variant="caption" color="text.secondary">Base Price</Typography>
                <Typography>${(result.base_price_cents / 100).toFixed(2)}</Typography>
              </Grid>
              {result.discount_cents > 0 && (
                <Grid item xs={6}>
                  <Typography variant="caption" color="text.secondary">Referral Discount</Typography>
                  <Typography color="success.main">-${(result.discount_cents / 100).toFixed(2)}</Typography>
                </Grid>
              )}
              <Grid item xs={6}>
                <Typography variant="caption" color="text.secondary">Amount Due</Typography>
                <Typography variant="h5" color="primary.main">
                  ${(result.final_price_cents / 100).toFixed(2)}
                </Typography>
              </Grid>
              <Grid item xs={6}>
                <Typography variant="caption" color="text.secondary">Status</Typography>
                <Typography>{result.status === 'pending_review' ? 'Pending Review' : result.status}</Typography>
              </Grid>
            </Grid>
          </Card>
          
          <Card sx={{ bgcolor: 'secondary.light', p: 3, mb: 3 }}>
            <Share sx={{ mb: 1 }} />
            <Typography variant="h6" sx={{ mb: 1 }}>
              Give $15, Get $15
            </Typography>
            <Typography variant="body2" sx={{ mb: 2 }}>
              Share your referral code with friends. They get $15 off their first visit, and you'll receive $15 credit.
            </Typography>
            <Box sx={{ bgcolor: 'background.paper', p: 2, borderRadius: 1, mb: 2 }}>
              <Typography variant="h4" sx={{ fontFamily: 'monospace', letterSpacing: 2 }}>
                {result.your_referral_code}
              </Typography>
            </Box>
            <Button
              variant="outlined"
              onClick={() => {
                const url = `${window.location.origin}/r/${result.your_referral_code}`;
                navigator.clipboard?.writeText(url);
              }}
            >
              Copy Referral Link
            </Button>
          </Card>
          
          <Alert severity="info" sx={{ mb: 3, textAlign: 'left' }}>
            <strong>Payment:</strong> ${(result.final_price_cents / 100).toFixed(2)} will be collected upon review approval.
            You'll receive an email with payment instructions.
          </Alert>
          
          <Button variant="contained" onClick={() => navigate('/')}>
            Return to Home
          </Button>
        </Card>
      </Container>
    );
  }
  
  const finalPrice = calculateFinalPrice();
  
  return (
    <Container maxWidth="md" sx={{ py: { xs: 4, md: 8 } }}>
      <Typography
        sx={{
          fontSize: 12,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: 'secondary.main',
          mb: 1,
        }}
      >
        Async Rx Visit
      </Typography>
      <Typography variant="h3" sx={{ mb: 1 }}>
        {pricing.name}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 4 }}>
        {pricing.description}
      </Typography>
      
      {error && (
        <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      
      <form onSubmit={handleSubmit}>
        <Grid container spacing={3}>
          <Grid item xs={12} md={8}>
            <Card sx={{ p: 3, mb: 3 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>Contact Information</Typography>
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    required
                    type="email"
                    label="Email"
                    value={formData.email}
                    onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    type="tel"
                    label="Phone (optional)"
                    value={formData.phone}
                    onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth required>
                    <InputLabel>State</InputLabel>
                    <Select
                      value={formData.state}
                      label="State"
                      onChange={(e) => setFormData((prev) => ({ ...prev, state: e.target.value }))}
                    >
                      <MenuItem value="FL">Florida</MenuItem>
                    </Select>
                    <FormHelperText>MedAI Async Rx is currently Florida-only</FormHelperText>
                  </FormControl>
                </Grid>
              </Grid>
            </Card>
            
            <Card sx={{ p: 3, mb: 3 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                <LocalPharmacy sx={{ mr: 1, verticalAlign: 'middle' }} />
                Pharmacy Selection
              </Typography>
              <FormControl fullWidth>
                <InputLabel>Preferred Pharmacy</InputLabel>
                <Select
                  value={formData.selectedPharmacy}
                  label="Preferred Pharmacy"
                  onChange={(e) => setFormData((prev) => ({ ...prev, selectedPharmacy: e.target.value }))}
                >
                  {CASH_PHARMACIES.map((p) => (
                    <MenuItem key={p.id} value={p.id}>
                      {p.name} — {p.description}
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>Your prescription will be routed to this cash pharmacy</FormHelperText>
              </FormControl>
            </Card>
            
            <Card sx={{ p: 3, mb: 3 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>Referral Code (Optional)</Typography>
              <TextField
                fullWidth
                label="Referral Code"
                value={formData.referralCode || storedReferralCode}
                onChange={(e) => handleReferralCodeChange(e.target.value.toUpperCase())}
                placeholder="Enter code for $15 off"
                inputProps={{ style: { textTransform: 'uppercase' } }}
              />
              {referralValidation && (
                <Alert
                  severity={referralValidation.valid ? 'success' : 'warning'}
                  sx={{ mt: 2 }}
                >
                  {referralValidation.valid
                    ? `Code applied! ${referralValidation.discount_display} will be deducted.`
                    : referralValidation.reason === 'self_referral'
                    ? 'You cannot use your own referral code.'
                    : referralValidation.reason === 'already_used'
                    ? 'You have already used this referral code.'
                    : 'Invalid referral code.'}
                </Alert>
              )}
            </Card>
            
            <Card sx={{ p: 3, mb: 3 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>Required Confirmations</Typography>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formData.floridaResidentConfirmed}
                    onChange={(e) => setFormData((prev) => ({ ...prev, floridaResidentConfirmed: e.target.checked }))}
                    required
                  />
                }
                label="I confirm that I am a Florida resident"
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={formData.consentGiven}
                    onChange={(e) => setFormData((prev) => ({ ...prev, consentGiven: e.target.checked }))}
                    required
                  />
                }
                label={
                  <Typography variant="body2">
                    I consent to an async clinical review and understand this is not a substitute
                    for in-person medical care. I agree to the{' '}
                    <a href="/terms" target="_blank" rel="noopener">Terms of Service</a> and{' '}
                    <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.
                  </Typography>
                }
              />
            </Card>
          </Grid>
          
          <Grid item xs={12} md={4}>
            <Card sx={{ p: 3, position: 'sticky', top: 100 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>Order Summary</Typography>
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                <Typography>{pricing.name}</Typography>
                <Typography>${(pricing.priceCents / 100).toFixed(2)}</Typography>
              </Box>
              
              {referralValidation?.valid && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, color: 'success.main' }}>
                  <Typography>Referral Discount</Typography>
                  <Typography>-${(referralValidation.discount_cents / 100).toFixed(2)}</Typography>
                </Box>
              )}
              
              <Box sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 2, mt: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 2 }}>
                  <Typography variant="h6">Total Due</Typography>
                  <Typography variant="h5" color="primary.main">
                    ${(finalPrice / 100).toFixed(2)}
                  </Typography>
                </Box>
              </Box>
              
              <Button
                type="submit"
                variant="contained"
                fullWidth
                size="large"
                disabled={submitting || !formData.floridaResidentConfirmed || !formData.consentGiven}
              >
                {submitting ? 'Submitting...' : `Submit Async Rx Request ($${(finalPrice / 100).toFixed(2)} due upon review)`}
              </Button>
              
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2, textAlign: 'center' }}>
                Payment collected upon clinician review approval
              </Typography>
            </Card>
          </Grid>
        </Grid>
      </form>
    </Container>
  );
};

export default IntakePage;
