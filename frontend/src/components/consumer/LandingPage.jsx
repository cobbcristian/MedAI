import React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Grid,
  Typography,
} from '@mui/material';
import { Check, LocalPharmacy } from '@mui/icons-material';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  BRAND,
  SERVICES,
  ASYNC_RX_PRICING,
  CASH_PHARMACIES,
  MEDAI_PASS,
} from '../../data/memberships';
import SavingsCalculator from './SavingsCalculator';

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1576091160550-2173dba999ef?auto=format&fit=crop&w=2400&q=80';

const fadeUp = {
  hidden: { opacity: 0, y: 28 },
  show: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { delay: 0.12 + i * 0.1, duration: 0.7, ease: [0.22, 1, 0.36, 1] },
  }),
};

const LandingPage = () => {
  const navigate = useNavigate();

  return (
    <Box>
      {/* Hero */}
      <Box
        sx={{
          position: 'relative',
          minHeight: { xs: '92vh', md: '100vh' },
          display: 'flex',
          alignItems: 'flex-end',
          color: '#F4F7F6',
          overflow: 'hidden',
          mt: { xs: -8, md: -9 },
          pt: { xs: 8, md: 9 },
        }}
      >
        <Box
          component={motion.div}
          initial={{ scale: 1.08 }}
          animate={{ scale: 1 }}
          transition={{ duration: 8, ease: 'easeOut' }}
          sx={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url(${HERO_IMAGE})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center 30%',
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(15,28,26,0.35) 0%, rgba(15,28,26,0.55) 45%, rgba(15,28,26,0.92) 100%)',
          }}
        />

        <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1, pb: { xs: 8, md: 12 } }}>
          <Typography
            component={motion.p}
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={0}
            sx={{
              fontSize: 13,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              mb: 2,
              opacity: 0.85,
              fontFamily: '"Figtree", sans-serif',
            }}
          >
            {BRAND.position}
          </Typography>

          <Typography
            component={motion.h1}
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={1}
            variant="h1"
            sx={{
              fontSize: { xs: '2.8rem', sm: '4rem', md: '5.5rem' },
              lineHeight: 0.95,
              mb: 2,
              maxWidth: 800,
            }}
          >
            {BRAND.heroLine}
          </Typography>

          <Typography
            component={motion.p}
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={2}
            sx={{
              fontFamily: '"Instrument Serif", Georgia, serif',
              fontSize: { xs: '1.25rem', md: '1.5rem' },
              mb: 1.5,
              maxWidth: 600,
              opacity: 0.95,
            }}
          >
            {BRAND.tagline}
          </Typography>

          <Typography
            component={motion.p}
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={3}
            sx={{ mb: 4, maxWidth: 520, opacity: 0.8, fontSize: { xs: '1rem', md: '1.1rem' } }}
          >
            {BRAND.subtitle}
          </Typography>

          <Box
            component={motion.div}
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={4}
            sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}
          >
            <Button
              size="large"
              variant="contained"
              onClick={() => navigate('/intake/glp1')}
              sx={{
                bgcolor: '#7EC8A3',
                color: '#0F1C1A',
                px: 3.5,
                '&:hover': { bgcolor: '#9DD9B9' },
              }}
            >
              Start $49 GLP-1 Visit
            </Button>
            <Button
              size="large"
              variant="outlined"
              onClick={() => navigate('/memberships')}
              sx={{
                borderColor: 'rgba(244,247,246,0.55)',
                color: '#F4F7F6',
                '&:hover': { borderColor: '#F4F7F6', bgcolor: 'rgba(244,247,246,0.08)' },
              }}
            >
              View All Pricing
            </Button>
          </Box>
        </Container>
      </Box>

      {/* Pricing cards */}
      <Box sx={{ py: { xs: 8, md: 12 }, bgcolor: 'background.default' }}>
        <Container maxWidth="lg">
          <Typography
            component={motion.h2}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.6 }}
            variant="h2"
            sx={{ fontSize: { xs: '2.2rem', md: '3rem' }, mb: 1.5 }}
          >
            Transparent Async Rx Pricing
          </Typography>
          <Typography sx={{ color: 'text.secondary', mb: 5, maxWidth: 560 }}>
            $0 monthly membership. Pay only for visits. Routed to ultra-low-cost cash pharmacies.
          </Typography>

          <Grid container spacing={3} sx={{ mb: 6 }}>
            {Object.values(ASYNC_RX_PRICING).map((item, i) => (
              <Grid item xs={12} sm={6} md={4} key={item.id}>
                <Card
                  component={motion.div}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ delay: i * 0.06, duration: 0.55 }}
                  sx={{
                    height: '100%',
                    cursor: 'pointer',
                    transition: 'transform 0.2s, box-shadow 0.2s',
                    '&:hover': { transform: 'translateY(-4px)', boxShadow: 6 },
                    border: item.id === 'glp1' ? '2px solid' : '1px solid',
                    borderColor: item.id === 'glp1' ? 'primary.main' : 'divider',
                  }}
                  onClick={() => navigate(`/intake/${item.id === 'hair_loss' ? 'hair' : item.id}`)}
                >
                  <CardContent>
                    <Typography variant="overline" color="secondary.main">
                      {item.id === 'refill' ? 'Maintenance' : 'Async Visit'}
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

          {/* Cash pharmacies */}
          <Typography variant="h4" sx={{ mb: 3 }}>
            <LocalPharmacy sx={{ mr: 1, verticalAlign: 'middle' }} />
            Routed to Cash Pharmacies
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

          {/* Optional MedAI Pass */}
          <Card sx={{ p: 3, bgcolor: 'primary.main', color: 'primary.contrastText' }}>
            <Grid container spacing={3} alignItems="center">
              <Grid item xs={12} md={8}>
                <Typography variant="overline">Optional Add-On</Typography>
                <Typography variant="h4" sx={{ mb: 1 }}>
                  MedAI Pass — ${MEDAI_PASS.price}/month
                </Typography>
                <Typography sx={{ opacity: 0.9, mb: 2 }}>
                  {MEDAI_PASS.cancelPolicy}. AI lab interpretation, Apple Health/Hume sync, refill reminders, and caregiver sharing.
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
                  onClick={() => navigate('/memberships')}
                  sx={{ bgcolor: '#F4F7F6', color: '#0F1C1A', '&:hover': { bgcolor: '#FFFFFF' } }}
                >
                  Join Launch Waitlist
                </Button>
              </Grid>
            </Grid>
          </Card>
        </Container>
      </Box>

      {/* Savings Calculator */}
      <SavingsCalculator />

      {/* Services grid */}
      <Box sx={{ py: { xs: 8, md: 12 }, bgcolor: 'background.default' }}>
        <Container maxWidth="lg">
          <Typography variant="h3" sx={{ mb: 1 }}>
            Start an Async Rx Visit
          </Typography>
          <Typography sx={{ color: 'text.secondary', mb: 5, maxWidth: 520 }}>
            Florida-licensed clinicians review your request asynchronously. If appropriate, your prescription is routed to your chosen cash pharmacy.
          </Typography>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
              gap: { xs: 4, md: 5 },
            }}
          >
            {SERVICES.filter((s) => s.price !== null).map((service, i) => (
              <Box
                key={service.id}
                component={motion.div}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.3 }}
                transition={{ delay: i * 0.06, duration: 0.55 }}
                sx={{
                  borderTop: '1px solid',
                  borderColor: 'divider',
                  pt: 3,
                  cursor: 'pointer',
                  transition: 'opacity 0.25s',
                  '&:hover': { opacity: 0.85 },
                }}
                onClick={() => navigate(service.path)}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Box>
                    <Typography
                      sx={{
                        fontSize: 12,
                        letterSpacing: '0.16em',
                        textTransform: 'uppercase',
                        color: 'secondary.main',
                        mb: 1,
                      }}
                    >
                      {service.tagline}
                    </Typography>
                    <Typography variant="h4" sx={{ mb: 1.5, fontSize: { xs: '1.5rem', md: '1.75rem' } }}>
                      {service.title}
                    </Typography>
                  </Box>
                  <Typography
                    sx={{
                      fontFamily: '"Instrument Serif", Georgia, serif',
                      fontSize: '1.5rem',
                      color: 'primary.main',
                    }}
                  >
                    ${service.price}
                  </Typography>
                </Box>
                <Typography sx={{ color: 'text.secondary', mb: 2, maxWidth: 420 }}>
                  {service.summary}
                </Typography>
                <Typography sx={{ fontWeight: 600, color: 'primary.main' }}>
                  {service.cta} →
                </Typography>
              </Box>
            ))}
          </Box>
        </Container>
      </Box>

      {/* CTA strip */}
      <Box sx={{ py: { xs: 8, md: 12 }, bgcolor: '#0F1C1A', color: '#F4F7F6' }}>
        <Container maxWidth="md" sx={{ textAlign: 'center' }}>
          <Typography variant="h2" sx={{ fontSize: { xs: '2rem', md: '2.8rem' }, mb: 2 }}>
            Ready to skip the subscription?
          </Typography>
          <Typography sx={{ opacity: 0.75, mb: 4, fontSize: '1.1rem' }}>
            $49 async visits. $0 monthly membership. Cash pharmacy routing.
          </Typography>
          <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, flexWrap: 'wrap' }}>
            <Button
              size="large"
              variant="contained"
              onClick={() => navigate('/intake/glp1')}
              sx={{ bgcolor: '#7EC8A3', color: '#0F1C1A', '&:hover': { bgcolor: '#9DD9B9' } }}
            >
              Start GLP-1 Visit — $49
            </Button>
            <Button
              size="large"
              variant="outlined"
              onClick={() => navigate('/intake/refill')}
              sx={{
                borderColor: 'rgba(244,247,246,0.55)',
                color: '#F4F7F6',
                '&:hover': { borderColor: '#F4F7F6' },
              }}
            >
              90-Day Refill — $39
            </Button>
          </Box>
        </Container>
      </Box>
    </Box>
  );
};

export default LandingPage;
