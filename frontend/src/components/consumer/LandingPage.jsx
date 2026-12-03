import React from 'react';
import { Box, Button, Container, Typography } from '@mui/material';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { BRAND, SERVICES } from '../../data/memberships';

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=2400&q=80';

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
      {/* Full-bleed hero — brand first */}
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
              fontSize: { xs: '3.4rem', sm: '5rem', md: '6.5rem' },
              lineHeight: 0.92,
              mb: 2,
              maxWidth: 720,
            }}
          >
            {BRAND.name}
          </Typography>

          <Typography
            component={motion.p}
            variants={fadeUp}
            initial="hidden"
            animate="show"
            custom={2}
            sx={{
              fontFamily: '"Instrument Serif", Georgia, serif',
              fontSize: { xs: '1.35rem', md: '1.75rem' },
              mb: 1.5,
              maxWidth: 520,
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
            sx={{ mb: 4, maxWidth: 480, opacity: 0.8, fontSize: { xs: '1rem', md: '1.1rem' } }}
          >
            Take control of your health.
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
              onClick={() => navigate('/memberships')}
              sx={{
                bgcolor: '#F4F7F6',
                color: '#0F1C1A',
                px: 3.5,
                '&:hover': { bgcolor: '#FFFFFF' },
              }}
            >
              View memberships
            </Button>
            <Button
              size="large"
              variant="outlined"
              onClick={() => navigate('/services/diagnostics')}
              sx={{
                borderColor: 'rgba(244,247,246,0.55)',
                color: '#F4F7F6',
                '&:hover': { borderColor: '#F4F7F6', bgcolor: 'rgba(244,247,246,0.08)' },
              }}
            >
              Explore diagnostics
            </Button>
          </Box>
        </Container>
      </Box>

      {/* One job: health journey overview */}
      <Box sx={{ py: { xs: 8, md: 12 }, bgcolor: 'background.default' }}>
        <Container maxWidth="lg">
          <Typography
            component={motion.h2}
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.6 }}
            variant="h2"
            sx={{ fontSize: { xs: '2.4rem', md: '3.4rem' }, mb: 1.5, maxWidth: 640 }}
          >
            Your health journey
          </Typography>
          <Typography
            sx={{ color: 'text.secondary', mb: 6, maxWidth: 520, fontSize: '1.1rem' }}
          >
            Your results, treatments and wellness data in one place.
          </Typography>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
              gap: { xs: 4, md: 6 },
            }}
          >
            {SERVICES.map((service, i) => (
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
                <Typography variant="h4" sx={{ mb: 1.5, fontSize: { xs: '1.75rem', md: '2rem' } }}>
                  {service.title.replace('MedAI ', '')}
                </Typography>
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

      {/* Positioning strip */}
      <Box
        sx={{
          py: { xs: 8, md: 12 },
          bgcolor: '#0F1C1A',
          color: '#F4F7F6',
        }}
      >
        <Container maxWidth="md" sx={{ textAlign: 'center' }}>
          <Typography
            component={motion.h2}
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            variant="h2"
            sx={{ fontSize: { xs: '2.2rem', md: '3rem' }, mb: 2 }}
          >
            {BRAND.heroLine}
          </Typography>
          <Typography sx={{ opacity: 0.75, mb: 4, fontSize: '1.1rem' }}>
            {BRAND.subtitle}
          </Typography>
          <Button
            size="large"
            variant="contained"
            onClick={() => navigate('/memberships')}
            sx={{ bgcolor: '#F4F7F6', color: '#0F1C1A', '&:hover': { bgcolor: '#FFFFFF' } }}
          >
            See membership pricing
          </Button>
        </Container>
      </Box>
    </Box>
  );
};

export default LandingPage;
