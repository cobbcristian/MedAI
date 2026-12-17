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
import { MEMBERSHIP_TIERS, resolveActiveTier, tierDisplayName, tierRank } from '../../data/memberships';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { isNativeEmbed } from '../../utils/nativeEmbed';

const MembershipPage = () => {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const [subscribing, setSubscribing] = useState(false);
  const [status, setStatus] = useState(null);
  const isNativeApp = isNativeEmbed();
  const currentId = isAuthenticated ? resolveActiveTier(user) || 'free' : null;
  const currentTier = MEMBERSHIP_TIERS.find((tier) => tier.id === currentId) || null;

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

  const actionLabel = (tier) => {
    if (!currentId) return tier.id === 'free' ? 'Start Free' : tier.cta;
    if (tier.id === currentId) return 'Current Plan';
    if (tierRank(tier.id) > tierRank(currentId)) return 'Upgrade';
    return 'Change plan';
  };

  const handleSubscribe = async (tier) => {
    setStatus(null);
    if (currentId && tier.id === currentId) return;
    if (!isAuthenticated && tier.id === 'free') {
      navigate('/login');
      return;
    }
    if (isNativeApp) {
      setStatus({
        type: 'info',
        message:
          tier.id === 'free'
            ? 'MedAI Free is the default plan in the app. Paid upgrades stay on the MedAI website so this screen does not start checkout.'
            : `${tier.name} is a paid membership. Checkout stays on the MedAI website so the iOS app does not offer in-app purchase. Open MedAI in a browser to upgrade after partner clinic activation. Your current plan stays ${tierDisplayName(currentId || 'free')}.`,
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
      <Container maxWidth="lg" sx={{ pt: { xs: isNativeApp ? 3 : 6, md: 10 }, pb: 4, overflow: 'visible' }}>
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
        <Typography
          variant="h2"
          sx={{
            fontSize: { xs: '2.5rem', md: '3.5rem' },
            lineHeight: 1.25,
            overflow: 'visible',
            pt: 0.5,
            mb: 2,
            maxWidth: 640,
          }}
        >
          Choose how deep you want to go
        </Typography>
        <Typography sx={{ color: 'text.secondary', maxWidth: 560, mb: 4, fontSize: '1.1rem' }}>
          {currentTier
            ? 'Your plan is active. Upgrade unlocks full biomarker panels, imaging coordination, unlimited AI insights, and longevity deep-dives.'
            : 'Start on Free, then move to a paid plan for labs, imaging coordination, and a deeper longevity view. Medical services are billed separately.'}
        </Typography>

        {currentTier && (
          <Box
            id="current-plan"
            sx={{
              mb: 4,
              p: { xs: 2.5, sm: 3 },
              bgcolor: 'background.paper',
              border: '2px solid',
              borderColor: 'primary.main',
              width: '100%',
              minWidth: 0,
            }}
          >
            <Typography sx={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'secondary.main', mb: 1 }}>
              Current plan · Active
            </Typography>
            <Typography variant="h4" sx={{ fontSize: { xs: '1.8rem', md: '2.2rem' }, mb: 1 }}>
              {currentTier.name}
            </Typography>
            <Typography sx={{ color: 'text.secondary', mb: 2, maxWidth: 640 }}>
              {currentTier.priceLabel}
              {currentTier.periodLabel}. {currentTier.description}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
              <Button
                variant="outlined"
                onClick={() =>
                  setStatus({
                    type: 'info',
                    message: isNativeApp
                      ? `${currentTier.name} is active in the app. Paid changes stay on the MedAI website. This screen does not start checkout.`
                      : `${currentTier.name} is active. Plan changes open when clinical billing is turned on. You can choose an upgrade below.`,
                  })
                }
              >
                Manage
              </Button>
              {currentId !== 'premier' && (
                <Button variant="contained" onClick={() => document.getElementById('membership-plans')?.scrollIntoView({ behavior: 'smooth' })}>
                  Upgrade
                </Button>
              )}
            </Box>
          </Box>
        )}

        <Box
          id="membership-plans"
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr', md: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)' },
            gap: 2.5,
            width: '100%',
            minWidth: 0,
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
                bgcolor: tier.highlighted && tier.id !== currentId ? 'primary.main' : 'background.paper',
                color: tier.highlighted && tier.id !== currentId ? 'primary.contrastText' : 'text.primary',
                border: '2px solid',
                borderColor: tier.id === currentId ? 'primary.main' : tier.highlighted ? 'primary.main' : 'divider',
                minHeight: 420,
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {tier.id === currentId ? (
                <Typography sx={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', mb: 1 }}>
                  Current plan · Active
                </Typography>
              ) : null}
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
                variant={tier.id === currentId ? 'contained' : tier.highlighted ? 'contained' : 'outlined'}
                disabled={subscribing || tier.id === currentId}
                onClick={() => handleSubscribe(tier)}
                sx={{
                  mt: 2,
                  bgcolor: tier.id === currentId ? 'primary.main' : tier.highlighted && tier.id !== currentId ? '#F4F7F6' : undefined,
                  color: tier.id === currentId ? 'primary.contrastText' : tier.highlighted && tier.id !== currentId ? '#0F1C1A' : undefined,
                  borderColor: tier.highlighted && tier.id !== currentId ? 'transparent' : 'primary.main',
                  '&:hover': tier.highlighted && tier.id !== currentId
                    ? { bgcolor: '#FFFFFF' }
                    : { borderColor: 'primary.dark', bgcolor: 'rgba(15,61,56,0.04)' },
                }}
              >
                {actionLabel(tier)}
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
          {!isAuthenticated && (
            <Button
              variant="contained"
              onClick={() => {
                setStatus(null);
                navigate('/login');
              }}
            >
              Continue to sign in
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default MembershipPage;
