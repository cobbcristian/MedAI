import React, { useState, useEffect, useRef } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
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
import { useNavigate, useParams } from 'react-router-dom';
import { ASYNC_RX_PRICING, CASH_PHARMACIES } from '../../data/memberships';
import api, { getApiErrorMessage } from '../../services/api';
import { appPath, appUrl } from '../../utils/appPaths';
import {
  brandedGlp1Estimate,
  buildVisitCostBreakdown,
  estimateForSelectedPharmacy,
  isBrandedGlp1Category,
  medicationSearchTerm,
} from '../../utils/costBreakdown';
import CostBreakdownCard from './CostBreakdownCard';

const REFERRAL_STORAGE_KEY = 'medai_referral_code';
const CHECKOUT_STORAGE_KEY = 'medai_async_rx_checkout';

const productTypeForCategory = (category) => {
  if (category === 'refill') return 'refill';
  if (category === 'multi_med') return 'bundle';
  return 'visit';
};

const categoryMapping = {
  glp1: 'glp1',
  hair: 'hair_loss',
  hair_loss: 'hair_loss',
  ed: 'ed',
  acne: 'acne',
  refill: 'refill',
  'multi-med': 'multi_med',
  multi_med: 'multi_med',
};

const SHARED_HISTORY_QUESTIONS = [
  { key: 'medical_history', label: 'Relevant medical history', type: 'text', required: true },
  { key: 'current_medications', label: 'Current medications (or none)', type: 'text', required: true },
  { key: 'allergies', label: 'Allergies (or none)', type: 'text', required: true },
];

const QUESTIONNAIRES = {
  glp1: [
    { key: 'weight_lbs', label: 'Current weight (lbs)', type: 'number', required: true },
    { key: 'height_in', label: 'Height (inches)', type: 'number', required: true },
    { key: 'diabetes', label: 'Have you been diagnosed with diabetes?', type: 'yesno', required: true },
    { key: 'thyroid_history', label: 'Personal or family history of medullary thyroid cancer or MEN2?', type: 'yesno', required: true },
    { key: 'pancreatitis_history', label: 'History of pancreatitis?', type: 'yesno', required: true },
    ...SHARED_HISTORY_QUESTIONS,
  ],
  hair_loss: [
    { key: 'duration', label: 'How long have you noticed hair loss?', type: 'text', required: true },
    { key: 'prior_treatment', label: 'Any prior hair-loss treatment?', type: 'text', required: true },
    { key: 'scalp_condition', label: 'Any scalp condition, sudden shedding, or contraindication?', type: 'text', required: true },
    ...SHARED_HISTORY_QUESTIONS,
  ],
  ed: [
    { key: 'nitrate_use', label: 'Do you take nitrate medications?', type: 'yesno', required: true },
    { key: 'heart_condition', label: 'Any heart condition or chest pain with activity?', type: 'yesno', required: true },
    ...SHARED_HISTORY_QUESTIONS,
  ],
  acne: [
    { key: 'current_treatment', label: 'Current acne treatments', type: 'text', required: true },
    { key: 'pregnant_or_planning', label: 'Pregnant, breastfeeding, or planning pregnancy?', type: 'yesno', required: true },
    ...SHARED_HISTORY_QUESTIONS,
  ],
  refill: [
    { key: 'medication_name', label: 'Medication name and strength', type: 'text', required: true },
    { key: 'last_fill', label: 'Approximate date of last fill', type: 'text', required: true },
    { key: 'condition_changed', label: 'Has your condition or medication list changed since the last fill?', type: 'yesno', required: true },
    ...SHARED_HISTORY_QUESTIONS,
  ],
  multi_med: [
    { key: 'medications', label: 'Medications requested', type: 'text', required: true },
    { key: 'reason', label: 'Reason for this visit', type: 'text', required: true },
    ...SHARED_HISTORY_QUESTIONS,
  ],
};

const referralMessage = (validation) => {
  if (!validation) return '';
  if (validation.valid) {
    return `Code looks valid. ${validation.discount_display} applies only to a first async Rx visit and is confirmed when you submit.`;
  }
  if (validation.reason === 'not_eligible') {
    return 'This referral cannot be applied to this visit. The $15 discount is for a first async Rx visit only.';
  }
  if (validation.reason === 'error') {
    return 'Could not check this referral right now. You can still submit; the confirmation page shows the final server price.';
  }
  return 'Invalid referral code.';
};

const IntakePage = () => {
  const { category: urlCategory } = useParams();
  const navigate = useNavigate();

  const category = categoryMapping[urlCategory] || urlCategory;
  const pricing = ASYNC_RX_PRICING[category];
  const questions = QUESTIONNAIRES[category] || [];

  const [referralValidation, setReferralValidation] = useState(null);
  const [formData, setFormData] = useState({
    email: '',
    phone: '',
    state: 'FL',
    floridaResidentConfirmed: false,
    consentGiven: false,
    selectedPharmacy: '',
    medicationCategory: '',
    referralCode: '',
    medicalAnswers: {},
  });

  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [pendingPayment, setPendingPayment] = useState(null);
  const [error, setError] = useState(null);
  const [medicationEstimate, setMedicationEstimate] = useState(null);
  const [estimateLoading, setEstimateLoading] = useState(false);
  const validationSeq = useRef(0);

  const validateReferralCode = async (code, email) => {
    if (!code || code.length < 4) {
      validationSeq.current += 1;
      setReferralValidation(null);
      return;
    }
    const seq = ++validationSeq.current;
    try {
      const params = email && email.includes('@') ? { email } : undefined;
      const { data } = await api.get(`/api/referrals/validate/${code}`, { params });
      if (seq !== validationSeq.current) return;
      setReferralValidation(data);
      if (!data.valid) {
        const stored = sessionStorage.getItem(REFERRAL_STORAGE_KEY);
        if (stored && stored.toUpperCase() === code.toUpperCase() && data.reason !== 'not_eligible') {
          sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
        }
      }
    } catch (e) {
      if (seq !== validationSeq.current) return;
      setReferralValidation({ valid: false, reason: 'error' });
    }
  };

  useEffect(() => {
    setFormData((prev) => ({
      ...prev,
      medicationCategory: '',
      medicalAnswers: {},
    }));
    setResult(null);
    setError(null);
  }, [category]);

  useEffect(() => {
    const stored = sessionStorage.getItem(REFERRAL_STORAGE_KEY);
    if (stored) {
      setFormData((prev) => ({ ...prev, referralCode: stored }));
      validateReferralCode(stored);
    }
  }, []);

  useEffect(() => {
    if (formData.referralCode) {
      validateReferralCode(
        formData.referralCode,
        formData.email.includes('@') ? formData.email : undefined,
      );
    }
  }, [formData.email, formData.referralCode]);

  const handleReferralCodeChange = (code) => {
    const next = code.toUpperCase();
    setFormData((prev) => ({ ...prev, referralCode: next }));
    if (next) {
      sessionStorage.setItem(REFERRAL_STORAGE_KEY, next);
    } else {
      validationSeq.current += 1;
      sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
      setReferralValidation(null);
    }
  };

  const calculateFinalPrice = () => {
    if (!pricing) return 0;
    const base = pricing.priceCents;
    const discount = referralValidation?.valid ? (referralValidation.discount_cents || 1500) : 0;
    return Math.max(0, base - discount);
  };

  const questionnaireComplete = questions.every((question) => {
    const value = formData.medicalAnswers[question.key];
    return !question.required || (value !== undefined && String(value).trim() !== '');
  });
  const medicationRequired = (pricing?.medications || []).length > 0;
  const derivedMedication = medicationRequired
    ? formData.medicationCategory
    : formData.medicalAnswers.medication_name || formData.medicalAnswers.medications || '';

  useEffect(() => {
    let cancelled = false;
    setEstimateLoading(true);
    setMedicationEstimate({ available: false, amount: null, display: 'Price set by pharmacy' });
    const loadEstimate = async () => {
      try {
        if (isBrandedGlp1Category(category)) {
          if (!cancelled) setMedicationEstimate(brandedGlp1Estimate(derivedMedication, formData.selectedPharmacy));
          return;
        }
        if (formData.selectedPharmacy && formData.selectedPharmacy !== 'costplus') {
          if (!cancelled) {
            setMedicationEstimate(
              estimateForSelectedPharmacy({
                category,
                medication: derivedMedication,
                pharmacyId: formData.selectedPharmacy,
                costPlusRows: [],
              }),
            );
          }
          return;
        }
        const term = medicationSearchTerm(category, derivedMedication, formData.medicalAnswers.medication_name);
        if (!term || String(term).trim().length < 2) {
          if (!cancelled) {
            setMedicationEstimate({ available: false, amount: null, display: 'Price set by pharmacy' });
          }
          return;
        }
        const { data } = await api.get('/api/meds/prices', { params: { drug: term, quantity: 30 } });
        if (!cancelled) {
          setMedicationEstimate(
            estimateForSelectedPharmacy({
              category,
              medication: term,
              pharmacyId: formData.selectedPharmacy,
              costPlusRows: data?.cost_plus,
            }),
          );
        }
      } catch (e) {
        if (!cancelled) setMedicationEstimate({ available: false, amount: null, display: 'Price set by pharmacy' });
      } finally {
        if (!cancelled) setEstimateLoading(false);
      }
    };
    loadEstimate();
    return () => {
      cancelled = true;
    };
  }, [category, derivedMedication, formData.selectedPharmacy, formData.medicalAnswers.medication_name]);
  const canSubmit =
    formData.floridaResidentConfirmed &&
    formData.consentGiven &&
    questionnaireComplete &&
    (!medicationRequired || Boolean(formData.medicationCategory)) &&
    Boolean(String(derivedMedication).trim()) &&
    !estimateLoading;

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
        medication_category: derivedMedication || null,
        pharmacy_preference: formData.selectedPharmacy || null,
        selected_pharmacy: formData.selectedPharmacy || null,
        florida_resident_confirmed: formData.floridaResidentConfirmed,
        consent_given: formData.consentGiven,
        medical_answers: formData.medicalAnswers,
        referral_code: formData.referralCode || null,
      };

      const { data } = await api.post('/api/intake/submit', payload);
      sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
      sessionStorage.setItem(
        CHECKOUT_STORAGE_KEY,
        JSON.stringify({
          intakeId: data.intake_id,
          lookupToken: data.lookup_token,
          category,
          medicationEstimate,
          selectedPharmacy: formData.selectedPharmacy,
          medication: derivedMedication,
        }),
      );

      try {
        const checkout = await api.post('/api/payments/checkout', {
          intake_id: data.intake_id,
          lookup_token: data.lookup_token,
          product_type: productTypeForCategory(category),
        });
        if (checkout.data?.checkout_url) {
          sessionStorage.setItem(
            CHECKOUT_STORAGE_KEY,
            JSON.stringify({
              intakeId: data.intake_id,
              lookupToken: data.lookup_token,
              category,
              sessionId: checkout.data.session_id,
              medicationEstimate,
              selectedPharmacy: formData.selectedPharmacy,
              medication: derivedMedication,
            }),
          );
          window.location.assign(checkout.data.checkout_url);
          return;
        }
        if (checkout.data?.already_paid) {
          setResult({ ...data, status: 'pending_review', payment_status: 'paid' });
          return;
        }
        setPendingPayment({
          intakeId: data.intake_id,
          lookupToken: data.lookup_token,
          category,
          result: data,
        });
        setError('Checkout could not be started. Your visit is saved. Retry payment to send it for clinician review.');
        return;
      } catch (checkoutError) {
        const status = checkoutError.response?.status;
        if (status === 503 && data.status !== 'awaiting_payment') {
          setResult(data);
          return;
        }
        setPendingPayment({
          intakeId: data.intake_id,
          lookupToken: data.lookup_token,
          category,
          result: data,
        });
        setError(getApiErrorMessage(checkoutError) || 'Checkout could not be started. Retry payment to send this visit for clinician review.');
        return;
      }
    } catch (e) {
      const msg = getApiErrorMessage(e);
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const retryPendingCheckout = async () => {
    if (!pendingPayment?.intakeId || !pendingPayment?.lookupToken) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const checkout = await api.post('/api/payments/checkout', {
        intake_id: pendingPayment.intakeId,
        lookup_token: pendingPayment.lookupToken,
        product_type: productTypeForCategory(pendingPayment.category),
      });
      if (checkout.data?.checkout_url) {
        sessionStorage.setItem(
          CHECKOUT_STORAGE_KEY,
          JSON.stringify({
            intakeId: pendingPayment.intakeId,
            lookupToken: pendingPayment.lookupToken,
            category: pendingPayment.category,
            sessionId: checkout.data.session_id,
            medicationEstimate,
            selectedPharmacy: formData.selectedPharmacy,
            medication: derivedMedication,
          }),
        );
        window.location.assign(checkout.data.checkout_url);
        return;
      }
      if (checkout.data?.already_paid) {
        setResult({ ...pendingPayment.result, status: 'pending_review', payment_status: 'paid' });
        setPendingPayment(null);
        return;
      }
      setError('Checkout could not be started. Your visit is saved. Retry payment to send it for clinician review.');
    } catch (checkoutError) {
      setError(getApiErrorMessage(checkoutError) || 'Checkout could not be started. Retry payment to send this visit for clinician review.');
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

  if (pendingPayment && !result?.success) {
    return (
      <Container maxWidth="md" sx={{ py: 8 }}>
        <Card sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="h4" sx={{ mb: 2 }}>
            Payment needed
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Your visit request is saved, but checkout did not start. Retry payment to send it for clinician review.
          </Typography>
          {error && (
            <Alert severity="error" sx={{ mb: 3, textAlign: 'left' }}>
              {error}
            </Alert>
          )}
          <Button variant="contained" onClick={retryPendingCheckout} disabled={submitting} sx={{ mr: 1 }}>
            {submitting ? 'Starting checkout...' : 'Retry payment'}
          </Button>
          <Button variant="text" onClick={() => navigate('/')}>
            Return to Home
          </Button>
        </Card>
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
            Your {result.category_name} async Rx request is queued for clinician review.
            A Florida-licensed clinician will review your information.
          </Typography>

          <Card sx={{ bgcolor: 'grey.50', p: 3, mb: 3, textAlign: 'left', border: '1px solid', borderColor: 'divider' }}>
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
                <Typography>
                  {result.status === 'pending_review'
                    ? 'Pending Review'
                    : result.status === 'awaiting_payment'
                      ? 'Awaiting Payment'
                      : result.status}
                </Typography>
              </Grid>
            </Grid>
          </Card>

          <Card sx={{ bgcolor: 'grey.50', p: 3, mb: 3, border: '1px solid', borderColor: 'divider' }}>
            <Share sx={{ mb: 1 }} />
            <Typography variant="h6" sx={{ mb: 1 }}>
              Give $15, Get $15
            </Typography>
            <Typography variant="body2" sx={{ mb: 2 }}>
              Share your referral code with friends. They get $15 off their first visit, and $15 credit is recorded for you.
            </Typography>
            <Box sx={{ bgcolor: 'background.paper', p: 2, borderRadius: 1, mb: 2 }}>
              <Typography variant="h4" sx={{ fontFamily: 'monospace', letterSpacing: 2 }}>
                {result.your_referral_code}
              </Typography>
            </Box>
            <Button
              variant="outlined"
              onClick={() => {
                navigator.clipboard?.writeText(appUrl(`/r/${result.your_referral_code}`));
              }}
            >
              Copy Referral Link
            </Button>
          </Card>

          <Alert severity="info" sx={{ mb: 3, textAlign: 'left' }}>
            <strong>Queued for review.</strong> Payment of ${(result.final_price_cents / 100).toFixed(2)} is
            collected with Stripe Checkout when card payments are configured. Keep this confirmation for your records.
          </Alert>

          <Button variant="contained" onClick={() => navigate('/')}>
            Return to Home
          </Button>
        </Card>
      </Container>
    );
  }

  const finalPrice = calculateFinalPrice();
  const costBreakdown = buildVisitCostBreakdown({
    visitFeeCents: pricing.priceCents,
    discountCents: referralValidation?.valid ? referralValidation.discount_cents || 1500 : 0,
    medicationEstimate,
    pharmacyId: formData.selectedPharmacy,
  });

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
              <Typography variant="h6" sx={{ mb: 2 }}>Clinical Questionnaire</Typography>
              {medicationRequired && (
                <FormControl fullWidth required sx={{ mb: 2 }}>
                  <InputLabel>Preferred medication</InputLabel>
                  <Select
                    value={formData.medicationCategory}
                    label="Preferred medication"
                    onChange={(e) => setFormData((prev) => ({ ...prev, medicationCategory: e.target.value }))}
                  >
                    {pricing.medications.map((med) => (
                      <MenuItem key={med} value={med.toLowerCase()}>
                        {med}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}
              <Grid container spacing={2}>
                {questions.map((question) => (
                  <Grid item xs={12} key={question.key}>
                    {question.type === 'yesno' ? (
                      <FormControl fullWidth required={question.required}>
                        <InputLabel id={`${question.key}-label`}>{question.label}</InputLabel>
                        <Select
                          labelId={`${question.key}-label`}
                          id={question.key}
                          value={formData.medicalAnswers[question.key] || ''}
                          label={question.label}
                          onChange={(e) =>
                            setFormData((prev) => ({
                              ...prev,
                              medicalAnswers: { ...prev.medicalAnswers, [question.key]: e.target.value },
                            }))
                          }
                        >
                          <MenuItem value="yes">Yes</MenuItem>
                          <MenuItem value="no">No</MenuItem>
                        </Select>
                      </FormControl>
                    ) : (
                      <TextField
                        fullWidth
                        required={question.required}
                        type={question.type === 'number' ? 'number' : 'text'}
                        label={question.label}
                        value={formData.medicalAnswers[question.key] || ''}
                        onChange={(e) =>
                          setFormData((prev) => ({
                            ...prev,
                            medicalAnswers: { ...prev.medicalAnswers, [question.key]: e.target.value },
                          }))
                        }
                      />
                    )}
                  </Grid>
                ))}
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
                value={formData.referralCode}
                onChange={(e) => handleReferralCodeChange(e.target.value)}
                placeholder="Enter code for $15 off a first visit"
                inputProps={{ style: { textTransform: 'uppercase' } }}
              />
              <FormHelperText>
                The $15 referral discount applies only to a first async Rx visit. The confirmation page shows the final server price.
              </FormHelperText>
              {referralValidation && (
                <Alert
                  severity={referralValidation.valid ? 'success' : 'warning'}
                  sx={{ mt: 2 }}
                >
                  {referralMessage(referralValidation)}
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
                sx={{ alignItems: 'flex-start', mt: 1 }}
                control={
                  <Checkbox
                    checked={formData.consentGiven}
                    onChange={(e) => setFormData((prev) => ({ ...prev, consentGiven: e.target.checked }))}
                    required
                    sx={{ pt: 0 }}
                  />
                }
                label={
                  <Typography variant="body2">
                    I consent to an async clinical review and understand this is not a substitute
                    for in-person medical care. I agree to the{' '}
                    <a href={appPath('/terms')} target="_blank" rel="noopener noreferrer">Terms of Service</a> and{' '}
                    <a href={appPath('/privacy')} target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
                  </Typography>
                }
              />
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card sx={{ p: 3, position: 'sticky', top: 100 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>Order Summary</Typography>

              <CostBreakdownCard
                breakdown={costBreakdown}
                visitName={pricing.name}
                visitFeeCents={pricing.priceCents}
                referralDiscountCents={referralValidation?.valid ? referralValidation.discount_cents || 1500 : 0}
              />

              {medicationEstimate?.notes?.length > 0 && (
                <Box sx={{ mt: 2 }}>
                  <Typography variant="caption" color="text.secondary">
                    Published self-pay notes as of {medicationEstimate.asOf}:
                  </Typography>
                  {medicationEstimate.notes.map((note) => (
                    <Typography key={note.label} variant="caption" sx={{ display: 'block' }}>
                      {note.label}: {note.detail}
                    </Typography>
                  ))}
                  {(medicationEstimate.doseTiers || []).map((tier) => (
                    <Typography key={tier} variant="caption" sx={{ display: 'block' }}>
                      Dose tier: {tier}
                    </Typography>
                  ))}
                </Box>
              )}

              <Typography variant="body2" sx={{ mt: 2 }}>
                <a href={appPath(`/meds${derivedMedication ? `?drug=${encodeURIComponent(derivedMedication)}` : ''}`)}>
                  Do you have insurance?
                </a>
              </Typography>

              <Alert severity="info" sx={{ mt: 2, mb: 2 }}>
                {costBreakdown.oneTimeLine}
              </Alert>

              <Button
                type="submit"
                variant="contained"
                fullWidth
                size="large"
                disabled={submitting || !canSubmit}
              >
                {submitting ? 'Submitting...' : `Continue to payment ($${(finalPrice / 100).toFixed(2)})`}
              </Button>

              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2, textAlign: 'center' }}>
                Referral discounts are subject to first-visit eligibility. You will complete payment on Stripe Checkout.
              </Typography>
            </Card>
          </Grid>
        </Grid>
      </form>
    </Container>
  );
};

export default IntakePage;
