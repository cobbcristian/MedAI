import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  Typography,
} from '@mui/material';
import { Check, LocalPharmacy } from '@mui/icons-material';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  ASYNC_RX_PRICING,
  CASH_PHARMACIES,
  MEDAI_PASS,
} from '../../data/memberships';
import { isNativeEmbed } from '../../utils/nativeEmbed';
import SavingsCalculator from './SavingsCalculator';

const MembershipPage = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  const isNativeApp = isNativeEmbed();

  const handlePassJoin = () => {
    setStatus({
      type: 'info',
      message:
        'MedAI Pass is coming soon! Join the waitlist and we\'ll notify you when it launches. ' +
        'In the meantime, start any $49 async Rx visit — no membership required.',
    });
  };

  return (
    <Box sx={{ pb: 10 }}>
      <Container maxWidth="lg" sx={{ pt: { xs: isNativeApp ? 3 : 6, md: 10 }, pb: 4 }}>
        <Typography
          sx={{
            fontSize: 12,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'secondary.main',
            mb: 2,
          }}
        >
          Zero-Membership Async Rx Router
        </Typography>
        <Typography
          variant="h2"
          sx={{
            fontSize: { xs: '2.5rem', md: '3.5rem' },
            lineHeight: 1.25,
            mb: 2,
            maxWidth: 700,
          }}
        >
          $0/month membership. Pay only when you need care.
        </Typography>
        <Typography sx={{ color: 'text.secondary', maxWidth: 600, mb: 5, fontSize: '1.1rem' }}>
          No subscription. No hidden fees. Florida-licensed clinicians review your async request.
          Prescriptions routed to ultra-low-cost cash pharmacies.
        </Typography>

        {/* Async Rx Pricing Cards */}
        <Typography variant="h4" sx={{ mb: 3 }}>
          Async Rx Visit Pricing
        </Typography>
        <Grid container spacing={3} sx={{ mb: 6 }}>
          {Object.values(ASYNC_RX_PRICING).map((item, i) => (
            <Grid item xs={12} sm={6} md={4} key={item.id}>
              <Card
                component={motion.div}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.08, duration: 0.5 }}
                sx={{
                  height: '100%',
                  cursor: 'pointer',
                  transition: 'transform 0.2s',
                  '&:hover': { transform: 'translateY(-4px)', boxShadow: 6 },
                  border: item.id === 'glp1' ? '2px solid' : '1px solid',
                  borderColor: item.id === 'glp1' ? 'primary.main' : 'divider',
                }}
                onClick={() => navigate(`/intake/${item.id === 'hair_loss' ? 'hair' : item.id}`)}
              >
                <CardContent>
                  <Typography variant="overline" color="secondary.main">
                    {item.id === 'refill' ? 'Maintenance' : item.id === 'multi_med' ? 'Bundle' : 'Async Visit'}
                  </Typography>
                  <Typography variant="h5" sx={{ mb: 1 }}>
                    {item.name}
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mb: 2 }}>
                    <Typography
                      sx={{
                        fontFamily: '"Instrument Serif", Georgia, serif',
                        fontSize: '2.5rem',
                        lineHeight: 1,
                        color: 'primary.main',
                      }}
                    >
                      ${item.price}
                    </Typography>
                    <Typography sx={{ opacity: 0.7 }}>/ visit</Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    {item.description}
                  </Typography>
                  <Button variant="outlined" fullWidth>
                    Start Visit →
                  </Button>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>

        {/* Cash Pharmacies */}
        <Typography variant="h4" sx={{ mb: 3 }}>
          <LocalPharmacy sx={{ mr: 1, verticalAlign: 'middle' }} />
          Cash Pharmacy Partners
        </Typography>
        <Grid container spacing={2} sx={{ mb: 6 }}>
          {CASH_PHARMACIES.map((pharmacy) => (
            <Grid item xs={6} sm={4} md={2} key={pharmacy.id}>
              <Card sx={{ height: '100%', textAlign: 'center', p: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 0.5 }}>
                  {pharmacy.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {pharmacy.description}
                </Typography>
              </Card>
            </Grid>
          ))}
        </Grid>

        {/* MedAI Pass Optional Add-On */}
        <Card sx={{ p: 4, bgcolor: 'primary.main', color: 'primary.contrastText', mb: 4 }}>
          <Grid container spacing={3} alignItems="center">
            <Grid item xs={12} md={8}>
              <Typography variant="overline">Optional Add-On</Typography>
              <Typography variant="h3" sx={{ mb: 1 }}>
                MedAI Pass — ${MEDAI_PASS.price}/month
              </Typography>
              <Typography sx={{ opacity: 0.9, mb: 2 }}>
                {MEDAI_PASS.cancelPolicy}. {MEDAI_PASS.description}
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                {MEDAI_PASS.features.map((f) => (
                  <Box key={f} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Check sx={{ fontSize: 18 }} />
                    <Typography variant="body2">{f}</Typography>
                  </Box>
                ))}
              </Box>
            </Grid>
            <Grid item xs={12} md={4} sx={{ textAlign: { xs: 'left', md: 'right' } }}>
              <Button
                variant="contained"
                size="large"
                onClick={handlePassJoin}
                sx={{ bgcolor: '#F4F7F6', color: '#0F1C1A', '&:hover': { bgcolor: '#FFFFFF' } }}
              >
                Join Launch Waitlist
              </Button>
              <Typography variant="caption" sx={{ display: 'block', mt: 1, opacity: 0.7 }}>
                Not required for async Rx visits
              </Typography>
            </Grid>
          </Grid>
        </Card>

        {/* Preventive Labs */}
        <Card sx={{ p: 3, border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="h5" sx={{ mb: 1 }}>
            Preventive Labs — Pick Your Own
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Unbundled preventive labs as a clean acquisition wedge. No membership required.
            Order just the labs you need at transparent prices.
          </Typography>
          <Button variant="outlined" onClick={() => navigate('/services/diagnostics')}>
            View Available Labs →
          </Button>
        </Card>

        <Alert severity="info" sx={{ mt: 4 }}>
          <Typography variant="body2">
            <strong>Florida only.</strong> MedAI Async Rx is currently available to Florida residents.
            Prescriptions are reviewed by Florida-licensed clinicians and routed to your chosen cash pharmacy.
          </Typography>
        </Alert>
      </Container>

      {/* Savings Calculator */}
      <SavingsCalculator sx={{ mt: 6 }} />

      <Dialog open={Boolean(status)} onClose={() => setStatus(null)} maxWidth="sm" fullWidth>
        <DialogTitle>MedAI Pass</DialogTitle>
        <DialogContent>
          {status && <Alert severity={status.type}>{status.message}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStatus(null)}>Close</Button>
          <Button
            variant="contained"
            onClick={() => {
              setStatus(null);
              navigate('/intake/glp1');
            }}
          >
            Start $49 GLP-1 Visit
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default MembershipPage;
