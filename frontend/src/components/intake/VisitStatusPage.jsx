import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Card, Container, TextField, Typography } from '@mui/material';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../services/api';
import { appUrl } from '../../utils/appPaths';
import { buildVisitTimeline, canRetryPayment, formatSubmittedAtEt, paymentLabel, reviewLabel } from '../../utils/visitTimeline';

const CHECKOUT_STORAGE_KEY = 'medai_async_rx_checkout';

const VisitStatusPage = () => {
  const { lookupToken: tokenFromPath } = useParams();
  const navigate = useNavigate();
  const stored = useMemo(() => {
    try {
      return JSON.parse(sessionStorage.getItem(CHECKOUT_STORAGE_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }, []);
  const [tokenInput, setTokenInput] = useState(tokenFromPath || stored?.lookupToken || '');
  const token = tokenFromPath || tokenInput;
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenFromPath || stored?.lookupToken));
  const [copied, setCopied] = useState(false);
  const [paying, setPaying] = useState(false);

  const load = async (lookupToken) => {
    if (!lookupToken) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get(`/api/intake/confirm/${encodeURIComponent(lookupToken)}`);
      setConfirm(data);
    } catch (e) {
      setConfirm(null);
      setError("We couldn't find that visit");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tokenFromPath) load(tokenFromPath);
    else if (stored?.lookupToken) load(stored.lookupToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenFromPath]);

  const statusLink = token ? appUrl(`/visit/status/${token}`) : '';

  const copyLink = async () => {
    if (!statusLink) return;
    try {
      await navigator.clipboard?.writeText(statusLink);
      setCopied(true);
    } catch (e) {
      setCopied(false);
    }
  };

  const completePayment = async () => {
    if (!confirm?.intake_id || !token) return;
    setPaying(true);
    try {
      const { data } = await api.post('/api/payments/checkout', {
        intake_id: confirm.intake_id,
        lookup_token: token,
      });
      if (data.checkout_url) {
        const sameVisit = stored?.intakeId === confirm.intake_id && stored?.lookupToken === token;
        sessionStorage.setItem(
          CHECKOUT_STORAGE_KEY,
          JSON.stringify({
            ...(sameVisit ? stored : {}),
            intakeId: confirm.intake_id,
            lookupToken: token,
            category: confirm.category || (sameVisit ? stored?.category : undefined),
            sessionId: data.session_id,
          }),
        );
        window.location.assign(data.checkout_url);
        return;
      }
      setError(getApiErrorMessage({ message: 'Checkout could not be started.' }));
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setPaying(false);
    }
  };

  const unpaid = confirm && canRetryPayment(confirm.payment_status);
  const steps = buildVisitTimeline(confirm);

  return (
    <Container maxWidth="sm" sx={{ py: { xs: 4, md: 8 } }}>
      <Typography variant="h3" sx={{ mb: 1 }}>
        Visit status
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Check payment and review status with the link from your confirmation. This is not emergency care.
      </Typography>

      {!tokenFromPath && (
        <Card sx={{ p: 3, mb: 3 }}>
          <TextField
            fullWidth
            label="Visit lookup token"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value.trim())}
          />
          <Button sx={{ mt: 2 }} variant="contained" onClick={() => load(tokenInput)}>
            Check status
          </Button>
        </Card>
      )}

      {loading && <Typography>Loading visit status…</Typography>}

      {error && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          We couldn't find that visit.{' '}
          <Button size="small" onClick={() => navigate('/')}>
            Return home
          </Button>
        </Alert>
      )}

      {confirm && (
        <Card sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>
            {confirm.category_name || confirm.category}
          </Typography>
          <Typography variant="body2">Submitted: {formatSubmittedAtEt(confirm.submitted_at)}</Typography>
          <Typography variant="body2">Payment: {paymentLabel(confirm.payment_status)}</Typography>
          <Typography variant="body2">Review: {reviewLabel(confirm.clinician_status, confirm.status)}</Typography>
          <Typography variant="body2" sx={{ mb: 2 }}>
            Amount: ${((confirm.final_price_cents || 0) / 100).toFixed(2)}
          </Typography>

          <Box sx={{ mb: 2 }}>
            {steps.map((step) => (
              <Box key={step.id} sx={{ mb: 1.5 }}>
                <Typography fontWeight={700}>
                  {step.complete ? '✓ ' : '○ '}
                  {step.title}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {step.detail}
                </Typography>
              </Box>
            ))}
          </Box>

          {unpaid && (
            <Button variant="contained" onClick={completePayment} disabled={paying} sx={{ mb: 2 }}>
              {paying ? 'Starting checkout…' : 'Complete payment'}
            </Button>
          )}

          <Box sx={{ mb: 2 }}>
            <Typography variant="subtitle2">Status link</Typography>
            <Typography variant="body2" sx={{ wordBreak: 'break-all', mb: 1 }}>
              {statusLink}
            </Typography>
            <Button variant="outlined" onClick={copyLink}>
              {copied ? 'Copied' : 'Copy status link'}
            </Button>
          </Box>

          <Alert severity="info" sx={{ mb: 2 }}>
            A clinician will review your request. Refunds, if issued, appear here as Refunded.
            This page is not a substitute for emergency care — call 911. Contact: cobbcristian17@gmail.com
          </Alert>
          <Button component={RouterLink} to="/">
            Return home
          </Button>
        </Card>
      )}
    </Container>
  );
};

export default VisitStatusPage;
