import React, { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Grid,
  Chip,
  Alert,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import {
  Payment,
  CreditCard,
  CheckCircle,
  Error,
  Schedule,
} from '@mui/icons-material';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import api from '../services/api';

const stripePromise = loadStripe(process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY || 'pk_test_placeholder');

const DemoPaymentForm = ({ selectedPlan, onSuccess, onCancel }) => (
  <Box>
    <Alert severity="info" sx={{ mb: 2 }}>
      Demo mode – no real charges. Click Pay to simulate success.
    </Alert>
    <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
      <Button onClick={onCancel}>Cancel</Button>
      <Button variant="contained" onClick={() => onSuccess({ plan: selectedPlan })}>
        Complete Demo Payment
      </Button>
    </Box>
  </Box>
);

const StripePaymentForm = ({ clientSecret, selectedPlan, onSuccess, onError, onCancel }) => {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!stripe || !elements) return;
    setLoading(true);
    setError(null);
    try {
      const { error: err } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: window.location.origin + '/payment-success',
          receipt_email: undefined,
        },
      });
      if (err) {
        setError(err.message || 'Payment failed');
        setLoading(false);
        return;
      }
      onSuccess({ plan: selectedPlan });
    } catch (err) {
      setError(err.message || 'Payment failed');
      onError && onError(err);
    }
    setLoading(false);
  };

  return (
    <form onSubmit={handleSubmit}>
      <PaymentElement />
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      <Box sx={{ display: 'flex', gap: 1, mt: 2, justifyContent: 'flex-end' }}>
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={!stripe || loading}>
          {loading ? 'Processing...' : 'Pay Now'}
        </Button>
      </Box>
    </form>
  );
};

const PaymentComponent = ({ onPaymentSuccess, onPaymentError }) => {
  const [pricing, setPricing] = useState([]);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [loading, setLoading] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState(null);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [clientSecret, setClientSecret] = useState(null);
  const [paymentIntentId, setPaymentIntentId] = useState(null);

  useEffect(() => {
    loadPricing();
  }, []);

  const loadPricing = async () => {
    try {
      const { data } = await api.get('/payments/pricing');
      setPricing(data.pricing || []);
    } catch (e) {
      setPricing([]);
    }
  };

  const handlePlanSelect = async (plan) => {
    setSelectedPlan(plan);
    setShowPaymentDialog(true);
    setClientSecret(null);
    setPaymentIntentId(null);
    setLoading(true);
    try {
      const { data } = await api.post('/payments/create-payment-intent', {
        amount: plan.price,
        currency: 'usd',
      });
      if (data.success && data.client_secret) {
        setClientSecret(data.client_secret);
        setPaymentIntentId(data.payment_intent_id);
      }
    } catch (e) {
      console.warn('Payment intent failed:', e);
    }
    setLoading(false);
  };

  const handlePaymentSuccess = (result) => {
    setPaymentStatus('success');
    setShowPaymentDialog(false);
    setClientSecret(null);
    if (onPaymentSuccess) {
      onPaymentSuccess({ ...result, payment_intent_id: paymentIntentId });
    }
  };

  const handlePaymentError = (err) => {
    setPaymentStatus('error');
    if (onPaymentError) onPaymentError(err);
  };

  const options = clientSecret ? { clientSecret, appearance: { theme: 'stripe' } } : {};

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" component="h1" sx={{ mb: 3, fontWeight: 'bold' }}>
        Consultation Payment
      </Typography>

      {paymentStatus && (
        <Alert
          severity={paymentStatus === 'success' ? 'success' : 'error'}
          icon={paymentStatus === 'success' ? <CheckCircle /> : <Error />}
          sx={{ mb: 3 }}
        >
          {paymentStatus === 'success'
            ? 'Payment successful! Your consultation is scheduled.'
            : 'Payment failed. Please try again.'}
        </Alert>
      )}

      <Grid container spacing={3}>
        {pricing.map((plan) => (
          <Grid item xs={12} md={4} key={plan.id}>
            <Card
              sx={{
                height: '100%',
                cursor: 'pointer',
                transition: 'transform 0.2s',
                '&:hover': { transform: 'translateY(-4px)', boxShadow: 4 },
              }}
              onClick={() => handlePlanSelect(plan)}
            >
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                  <Typography variant="h6">{plan.name}</Typography>
                  <Chip label={`$${(plan.price / 100).toFixed(2)}`} color="primary" variant="filled" />
                </Box>
                <Typography color="textSecondary" sx={{ mb: 2 }}>
                  <Schedule sx={{ fontSize: 16, mr: 1, verticalAlign: 'middle' }} />
                  {plan.duration}
                </Typography>
                <Box sx={{ mb: 2 }}>
                  {(plan.features || []).map((f, i) => (
                    <Typography key={i} variant="body2" sx={{ mb: 0.5 }}>• {f}</Typography>
                  ))}
                </Box>
                <Button variant="contained" fullWidth startIcon={<Payment />} disabled={loading}>
                  Select Plan
                </Button>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Dialog open={showPaymentDialog} onClose={() => setShowPaymentDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <CreditCard sx={{ mr: 1 }} />
            Payment for {selectedPlan?.name}
          </Box>
        </DialogTitle>
        <DialogContent>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Total: ${selectedPlan ? (selectedPlan.price / 100).toFixed(2) : '0.00'}
          </Typography>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress />
            </Box>
          ) : clientSecret ? (
            <Elements stripe={stripePromise} options={options}>
              <StripePaymentForm
                clientSecret={clientSecret}
                selectedPlan={selectedPlan}
                onSuccess={handlePaymentSuccess}
                onError={handlePaymentError}
                onCancel={() => setShowPaymentDialog(false)}
              />
            </Elements>
          ) : (
            <DemoPaymentForm
              selectedPlan={selectedPlan}
              onSuccess={handlePaymentSuccess}
              onCancel={() => setShowPaymentDialog(false)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
};

export default PaymentComponent;
