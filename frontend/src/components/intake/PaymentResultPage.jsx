import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Container,
  Typography,
} from '@mui/material';
import { Check, ErrorOutline } from '@mui/icons-material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../services/api';
import { appUrl } from '../../utils/appPaths';
import CostBreakdownCard from './CostBreakdownCard';
import { brandedGlp1Estimate, buildVisitCostBreakdown } from '../../utils/costBreakdown';

const CHECKOUT_STORAGE_KEY = 'medai_async_rx_checkout';

const categoryPath = {
  glp1: 'glp1',
  hair_loss: 'hair',
  ed: 'ed',
  acne: 'acne',
  refill: 'refill',
  multi_med: 'multi-med',
};

const readStoredCheckout = () => {
  try {
    const raw = sessionStorage.getItem(CHECKOUT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
};

const PaymentResultPage = ({ outcome }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const stored = useMemo(() => readStoredCheckout(), []);
  const sessionId = searchParams.get('session_id') || stored?.sessionId || '';
  const token = stored?.lookupToken || '';
  const intakeId = searchParams.get('intake_id') || stored?.intakeId || '';
  const category = searchParams.get('category') || stored?.category || '';

  const [loading, setLoading] = useState(outcome === 'success');
  const [status, setStatus] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState(null);
  const [retrying, setRetrying] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (outcome !== 'success') {
      setLoading(false);
      return undefined;
    }
    if (!sessionId || !token) {
      setLoading(false);
      setError('This payment confirmation link is missing details. Return to your visit form and try again.');
      return undefined;
    }

    let cancelled = false;
    let attempts = 0;

    const poll = async () => {
      attempts += 1;
      try {
        const { data } = await api.get(`/api/payments/session/${sessionId}`, {
          headers: { 'X-Async-Rx-Lookup-Token': token },
        });
        if (cancelled) return;
        setStatus(data);
        if (data.paid || data.payment_status === 'paid' || data.payment_status === 'refunded' || data.payment_status === 'partially_refunded') {
          setLoading(false);
          return;
        }
        if (attempts >= 8) {
          setLoading(false);
          return;
        }
        window.setTimeout(poll, 1500);
      } catch (e) {
        if (cancelled) return;
        setLoading(false);
        setError(getApiErrorMessage(e));
      }
    };

    poll();
    return () => {
      cancelled = true;
    };
  }, [outcome, sessionId, token]);

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    Promise.resolve(api.get(`/api/intake/confirm/${encodeURIComponent(token)}`))
      .then((response) => {
        if (!cancelled) setConfirm(response?.data || null);
      })
      .catch(() => {
        if (!cancelled) setConfirm(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const retryCheckout = async () => {
    if (!intakeId || !token) {
      navigate(categoryPath[category] ? `/intake/${categoryPath[category]}` : '/memberships');
      return;
    }
    setRetrying(true);
    setError(null);
    try {
      const { data } = await api.post('/api/payments/checkout', {
        intake_id: intakeId,
        lookup_token: token,
      });
      if (data.checkout_url) {
        sessionStorage.setItem(
          CHECKOUT_STORAGE_KEY,
          JSON.stringify({
            ...stored,
            intakeId,
            lookupToken: token,
            category,
            sessionId: data.session_id,
          }),
        );
        window.location.assign(data.checkout_url);
        return;
      }
      if (data.already_paid) {
        const paidSessionId = data.payment?.stripe_checkout_session_id || '';
        if (paidSessionId) {
          sessionStorage.setItem(
            CHECKOUT_STORAGE_KEY,
            JSON.stringify({
              ...stored,
              intakeId,
              lookupToken: token,
              category,
              sessionId: paidSessionId,
            }),
          );
          navigate(
            `/intake/payment/success?session_id=${encodeURIComponent(paidSessionId)}&intake_id=${encodeURIComponent(intakeId)}`,
          );
          return;
        }
        navigate(`/intake/payment/success?intake_id=${encodeURIComponent(intakeId)}`);
        return;
      }
      setError('Checkout could not be started. Please try again.');
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setRetrying(false);
    }
  };

  if (outcome === 'cancel') {
    return (
      <Container maxWidth="sm" sx={{ py: 8 }}>
        <Card sx={{ p: 4, textAlign: 'center' }}>
          <ErrorOutline sx={{ fontSize: 56, color: 'warning.main', mb: 2 }} />
          <Typography variant="h4" sx={{ mb: 2 }}>
            Payment canceled
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Your async Rx request is saved. Complete payment to send it for clinician review.
          </Typography>
          {error && (
            <Alert severity="error" sx={{ mb: 3, textAlign: 'left' }}>
              {error}
            </Alert>
          )}
          <Button variant="contained" onClick={retryCheckout} disabled={retrying} sx={{ mr: 1 }}>
            {retrying ? 'Starting checkout...' : 'Return to checkout'}
          </Button>
          <Button variant="text" onClick={() => navigate('/')}>
            Return to Home
          </Button>
        </Card>
      </Container>
    );
  }

  return (
    <Container maxWidth="sm" sx={{ py: 8 }}>
      <Card sx={{ p: 4, textAlign: 'center' }}>
        {loading ? (
          <>
            <CircularProgress sx={{ mb: 2 }} />
            <Typography variant="h5">Confirming your payment</Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              This usually takes a few seconds.
            </Typography>
          </>
        ) : error ? (
          <>
            <ErrorOutline sx={{ fontSize: 56, color: 'error.main', mb: 2 }} />
            <Typography variant="h4" sx={{ mb: 2 }}>
              Payment confirmation unavailable
            </Typography>
            <Alert severity="error" sx={{ mb: 3, textAlign: 'left' }}>
              {error}
            </Alert>
            <Button variant="contained" onClick={() => navigate('/')}>
              Return to Home
            </Button>
          </>
        ) : (
          <>
            <Check sx={{ fontSize: 64, color: status?.paid ? 'success.main' : 'warning.main', mb: 2 }} />
            <Typography variant="h4" sx={{ mb: 2 }}>
              {status?.paid ? 'Payment received' : 'Payment submitted'}
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>
              {status?.paid
                ? 'Your async Rx visit is paid and queued for clinician review.'
                : 'We are still confirming this payment. Keep this page open or check back shortly.'}
            </Typography>
            {status && (
              <Alert severity={status.paid ? 'success' : 'info'} sx={{ mb: 3, textAlign: 'left' }}>
                Amount paid to MedAI: ${((status.amount_cents || 0) / 100).toFixed(2)}
                {status.product_type ? ` · ${status.product_type}` : ''}
              </Alert>
            )}
            <Box sx={{ mb: 3, textAlign: 'left' }}>
              <CostBreakdownCard
                breakdown={buildVisitCostBreakdown({
                  visitFeeCents: status?.amount_cents || confirm?.final_price_cents || 0,
                  medicationEstimate:
                    stored?.medicationEstimate ||
                    (category === 'glp1' || confirm?.category === 'glp1'
                      ? brandedGlp1Estimate(stored?.medication, confirm?.selected_pharmacy || stored?.selectedPharmacy)
                      : { available: false, display: 'Price set by pharmacy' }),
                  pharmacyId: confirm?.selected_pharmacy || stored?.selectedPharmacy,
                })}
              />
              <Typography variant="body2" sx={{ mt: 1 }}>
                Medication billed separately by {confirm?.pharmacy_name || 'your chosen pharmacy'}.
              </Typography>
            </Box>
            {token && (
              <Box sx={{ mb: 2 }}>
                <Button variant="outlined" onClick={() => navigate(`/visit/status/${token}`)} sx={{ mr: 1 }}>
                  Check your visit status
                </Button>
                <Button
                  variant="text"
                  onClick={async () => {
                    try {
                      await navigator.clipboard?.writeText(appUrl(`/visit/status/${token}`));
                      setCopied(true);
                    } catch (e) {
                      setCopied(false);
                    }
                  }}
                >
                  {copied ? 'Copied status link' : 'Copy status link'}
                </Button>
              </Box>
            )}
            <Button variant="contained" onClick={() => navigate('/')}>
              Return to Home
            </Button>
          </>
        )}
      </Card>
    </Container>
  );
};

export default PaymentResultPage;
