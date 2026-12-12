import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Slider,
  Typography,
} from '@mui/material';
import { Check } from '@mui/icons-material';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { MEMBERSHIP_TIERS } from '../../data/memberships';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const MembershipPage = () => {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const [subscribing, setSubscribing] = useState(false);
  const [status, setStatus] = useState(null);
  const isNativeApp =
    typeof window !== 'undefined' &&
    (Boolean(window.__MEDAI_NATIVE__) ||
      new URLSearchParams(window.location.search).get('native') === '1' ||
      Boolean(window.localStorage.getItem('medaiNativeUser')) ||
      window.localStorage.getItem('medaiMembershipTier') === 'premier');
  // iOS Portal demos are always Premier. Website logins only show Premier when the account has that tier.
  const onPremier =
    isNativeApp ||
    (isAuthenticated && String(user?.membershipTier || '').toLowerCase() === 'premier') ||
    (typeof window !== 'undefined' && window.localStorage.getItem('medaiMembershipTier') === 'premier');

  const [payingMembers, setPayingMembers] = useState(1000);
  const [basicPct, setBasicPct] = useState(40);
  const [premierPct, setPremierPct] = useState(10);

  const revenue = useMemo(() => {
    const basicShare = basicPct / 100;
    const premierShare = premierPct / 100;
    const remaining = Math.max(0, 1 - basicShare - premierShare);
    const plusShare = remaining * 0.65;
    const completeShare = remaining * 0.35;

    const annual =
      payingMembers *
      (basicShare * 19 * 12 +
        plusShare * 399 +
        completeShare * 799 +
        premierShare * 1999);

    return {
      annual: Math.round(annual),
      monthly: Math.round(annual / 12),
      perMember: payingMembers ? Math.round(annual / payingMembers) : 0,
      plusPct: Math.round(plusShare * 100),
      completePct: Math.round(completeShare * 100),
    };
  }, [payingMembers, basicPct, premierPct]);

  const handleSubscribe = async (tier) => {
    setStatus(null);
    if (isNativeApp) {
      setStatus({
        type: 'info',
        message: `${tier.name} is part of our upcoming Florida launch. Manage or enroll in clinical memberships on the MedAI web portal after partner clinic activation.`,
      });
      return;
    }
    setSubscribing(true);
    try {
      const { data } = await api.post('/payments/create-subscription', {
        plan_id: tier.id,
        amount: tier.priceCents,
        interval: tier.interval,
      });
      if (data?.checkout_url) {
        window.location.href = data.checkout_url;
        return;
      }
      setStatus({
        type: 'success',
        message: data?.message || `${tier.name} preview selected. Sign in to open your health hub.`,
      });
    } catch (e) {
      setStatus({
        type: 'info',
        message: `${tier.name} preview selected for Florida launch planning. Clinical partner activation is required before live billing.`,
      });
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <Box sx={{ pb: 10 }}>
      <Container maxWidth="lg" sx={{ pt: { xs: 6, md: 10 }, pb: 4 }}>
        <Typography
          sx={{
            fontSize: 12,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'secondary.main',
            mb: 2,
          }}
        >
          Proposed membership pricing
        </Typography>
        <Typography variant="h2" sx={{ fontSize: { xs: '2.5rem', md: '3.5rem' }, mb: 2, maxWidth: 640 }}>
          Choose how deep you want to go
        </Typography>
        <Typography sx={{ color: 'text.secondary', maxWidth: 560, mb: 6, fontSize: '1.1rem' }}>
          {onPremier
            ? `${user?.name ? `${user.name.split(' ')[0]}, you are` : 'You are'} signed in on MedAI Premier, the top membership. This page stays on that plan.`
            : 'Monthly memberships, annual diagnostic packages, and separately billed medical services — connected in one MedAI experience.'}
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' },
            gap: 2.5,
          }}
        >
          {MEMBERSHIP_TIERS.map((tier, i) => (
            <Box
              key={tier.id}
              component={motion.div}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.08, duration: 0.5 }}
              sx={{
                p: 3,
                bgcolor: tier.highlighted ? 'primary.main' : 'background.paper',
                color: tier.highlighted ? 'primary.contrastText' : 'text.primary',
                border: '1px solid',
                borderColor: tier.highlighted ? 'primary.main' : 'divider',
                minHeight: 420,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <Typography sx={{ fontWeight: 700, mb: 1 }}>{tier.name}</Typography>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mb: 1 }}>
                <Typography
                  sx={{
                    fontFamily: '"Instrument Serif", Georgia, serif',
                    fontSize: '2.6rem',
                    lineHeight: 1,
                  }}
                >
                  {tier.priceLabel}
                </Typography>
                <Typography sx={{ opacity: 0.7 }}>{tier.periodLabel}</Typography>
              </Box>
              <Typography sx={{ mb: 3, opacity: 0.85, fontSize: '0.95rem' }}>
                {tier.description}
              </Typography>
              <Box sx={{ flexGrow: 1 }}>
                {tier.features.map((f) => (
                  <Box key={f} sx={{ display: 'flex', gap: 1, mb: 1.2, alignItems: 'flex-start' }}>
                    <Check sx={{ fontSize: 18, mt: 0.2, opacity: 0.85 }} />
                    <Typography variant="body2">{f}</Typography>
                  </Box>
                ))}
              </Box>
              <Button
                fullWidth
                variant={tier.highlighted ? 'contained' : 'outlined'}
                disabled={subscribing || (onPremier && tier.id === 'premier')}
                onClick={() => handleSubscribe(tier)}
                sx={{
                  mt: 2,
                  bgcolor: tier.highlighted ? '#F4F7F6' : undefined,
                  color: tier.highlighted ? '#0F1C1A' : undefined,
                  borderColor: tier.highlighted ? 'transparent' : 'primary.main',
                  '&:hover': tier.highlighted
                    ? { bgcolor: '#FFFFFF' }
                    : { borderColor: 'primary.dark', bgcolor: 'rgba(15,61,56,0.04)' },
                }}
              >
                {onPremier
                  ? tier.id === 'premier'
                    ? 'Your plan'
                    : 'Included with Premier'
                  : tier.cta}
              </Button>
            </Box>
          ))}
        </Box>

        <Alert severity="info" sx={{ mt: 4 }}>
          Proposed retail prices. Laboratory, physician, and imaging contracts determine real margins.
          Additional telemedicine visits, weight programs, and prescriptions are billed separately.
        </Alert>
      </Container>

      {/* Revenue calculator (hidden inside iOS mobile WebView for consumer clarity) */}
      {!isNativeApp && (
      <Box sx={{ bgcolor: '#0F1C1A', color: '#F4F7F6', py: { xs: 8, md: 10 }, mt: 6 }}>
        <Container maxWidth="md">
          <Typography variant="h3" sx={{ mb: 1, fontSize: { xs: '2rem', md: '2.5rem' } }}>
            MedAI revenue calculator
          </Typography>
          <Typography sx={{ opacity: 0.7, mb: 5 }}>
            Illustrative membership revenue, excluding additional services and medical costs.
          </Typography>

          <Typography gutterBottom>Paying members: {payingMembers.toLocaleString()}</Typography>
          <Slider
            value={payingMembers}
            min={100}
            max={20000}
            step={100}
            onChange={(_, v) => setPayingMembers(v)}
            sx={{ color: '#7EC8A3', mb: 3 }}
          />

          <Typography gutterBottom>Basic members %: {basicPct}%</Typography>
          <Slider
            value={basicPct}
            min={0}
            max={100 - premierPct}
            step={5}
            onChange={(_, v) => setBasicPct(v)}
            sx={{ color: '#7EC8A3', mb: 3 }}
          />

          <Typography gutterBottom>Premier members %: {premierPct}%</Typography>
          <Slider
            value={premierPct}
            min={0}
            max={100 - basicPct}
            step={5}
            onChange={(_, v) => setPremierPct(v)}
            sx={{ color: '#7EC8A3', mb: 3 }}
          />

          <Typography sx={{ opacity: 0.65, mb: 3 }}>
            Mix ≈ Basic {basicPct}% · Plus {revenue.plusPct}% · Complete {revenue.completePct}% · Premier{' '}
            {premierPct}%
          </Typography>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
              gap: 3,
              borderTop: '1px solid rgba(244,247,246,0.15)',
              pt: 4,
            }}
          >
            <Box>
              <Typography sx={{ opacity: 0.6, fontSize: 13, mb: 0.5 }}>Annual gross revenue</Typography>
              <Typography sx={{ fontFamily: '"Instrument Serif", Georgia, serif', fontSize: '2rem' }}>
                ${revenue.annual.toLocaleString()}
              </Typography>
            </Box>
            <Box>
              <Typography sx={{ opacity: 0.6, fontSize: 13, mb: 0.5 }}>Monthly equivalent</Typography>
              <Typography sx={{ fontFamily: '"Instrument Serif", Georgia, serif', fontSize: '2rem' }}>
                ${revenue.monthly.toLocaleString()}
              </Typography>
            </Box>
            <Box>
              <Typography sx={{ opacity: 0.6, fontSize: 13, mb: 0.5 }}>Revenue per member</Typography>
              <Typography sx={{ fontFamily: '"Instrument Serif", Georgia, serif', fontSize: '2rem' }}>
                ${revenue.perMember.toLocaleString()}
              </Typography>
            </Box>
          </Box>
        </Container>
      </Box>
      )}

      <Dialog open={Boolean(status)} onClose={() => setStatus(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Membership</DialogTitle>
        <DialogContent>
          {status && <Alert severity={status.type}>{status.message}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStatus(null)}>Close</Button>
          <Button
            variant="contained"
            onClick={() => {
              setStatus(null);
              navigate('/login');
            }}
          >
            Continue to sign in
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default MembershipPage;
