import React, { useEffect, useState } from 'react';
import { Box, Button, Container, Typography } from '@mui/material';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { isNativeEmbed } from '../../utils/nativeEmbed';
import SampleShowcase from './SampleShowcase';
import { chartSummary, sampleGateFor } from './sampleRecords';

/**
 * Shared consumer service page (Diagnostics, Imaging, Men, Women, Longevity).
 */
const ServicePage = ({
  eyebrow,
  title,
  lead,
  image,
  sections = [],
  primaryCta = { label: 'View memberships', path: '/memberships' },
  secondaryCta = { label: 'Open health hub', path: '/patient-dashboard' },
  disclaimer,
  demo = null,
  sampleKind = null,
}) => {
  const navigate = useNavigate();
  const nativeEmbed = isNativeEmbed();
  const hasDemo = Boolean(demo);
  const [sampleGate, setSampleGate] = useState(hasDemo ? 'checking' : 'hide');
  const [chart, setChart] = useState(null);

  useEffect(() => {
    if (!hasDemo || !sampleKind) {
      setChart(null);
      setSampleGate(hasDemo ? 'show' : 'hide');
      return undefined;
    }
    let cancelled = false;
    const token = window.localStorage.getItem('token');
    if (!token) {
      setChart(null);
      setSampleGate('show');
      return undefined;
    }
    setSampleGate('checking');
    setChart(null);
    Promise.allSettled([api.get('/api/labs/results'), api.get('/api/wearables/health-context')]).then(
      ([labsRes, contextRes]) => {
        if (cancelled) return;
        const labs = labsRes.status === 'fulfilled' ? labsRes.value?.data?.results : null;
        const context = contextRes.status === 'fulfilled' ? contextRes.value?.data?.context : null;
        const requestsFailed = labsRes.status === 'rejected' && contextRes.status === 'rejected';
        const gate = sampleGateFor(sampleKind, labs, context, requestsFailed);
        setChart(gate === 'hide' ? chartSummary(sampleKind, labs, context) : null);
        setSampleGate(gate);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [hasDemo, sampleKind]);

  return (
    <Box sx={{ pb: 10, width: '100%', maxWidth: '100%', overflowX: 'hidden' }}>
      <Box
        sx={{
          position: 'relative',
          minHeight: { xs: 420, md: 520 },
          display: 'flex',
          alignItems: 'flex-end',
          color: '#F4F7F6',
          overflow: 'hidden',
          mt: nativeEmbed ? 0 : { xs: -8, md: -9 },
          pt: { xs: 8, md: 9 },
        }}
      >
        <Box
          component={motion.div}
          initial={{ scale: 1.06 }}
          animate={{ scale: 1 }}
          transition={{ duration: 6, ease: 'easeOut' }}
          sx={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url(${image})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(15,28,26,0.4) 0%, rgba(15,28,26,0.88) 100%)',
          }}
        />
        <Container maxWidth="lg" sx={{ position: 'relative', zIndex: 1, pb: { xs: 6, md: 8 } }}>
          <Typography
            sx={{
              fontSize: 12,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              mb: 2,
              opacity: 0.85,
            }}
          >
            {eyebrow}
          </Typography>
          <Typography
            variant="h1"
            sx={{
              fontSize: { xs: '2.8rem', md: '4.5rem' },
              mb: 2,
              maxWidth: 720,
              lineHeight: nativeEmbed ? 1.2 : 1.05,
              overflow: 'visible',
              pt: 0.25,
            }}
          >
            {title}
          </Typography>
          <Typography sx={{ maxWidth: 520, opacity: 0.85, fontSize: '1.15rem', mb: 3 }}>
            {lead}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
            <Button
              size="large"
              variant="contained"
              onClick={() => navigate(primaryCta.path)}
              sx={{ bgcolor: '#F4F7F6', color: '#0F1C1A', '&:hover': { bgcolor: '#FFFFFF' } }}
            >
              {primaryCta.label}
            </Button>
            <Button
              size="large"
              variant="outlined"
              onClick={() => navigate(secondaryCta.path)}
              sx={{
                borderColor: 'rgba(244,247,246,0.5)',
                color: '#F4F7F6',
                '&:hover': { borderColor: '#F4F7F6', bgcolor: 'rgba(244,247,246,0.08)' },
              }}
            >
              {secondaryCta.label}
            </Button>
          </Box>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ pt: { xs: 6, md: 10 } }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
            gap: { xs: 4, md: 6 },
          }}
        >
          {sections.map((section, i) => (
            <Box
              key={section.title}
              component={motion.div}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05, duration: 0.5 }}
              sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 3 }}
            >
              <Typography variant="h4" sx={{ mb: 1.5, fontSize: '1.75rem' }}>
                {section.title}
              </Typography>
              <Typography sx={{ color: 'text.secondary', mb: section.items ? 2 : 0 }}>
                {section.body}
              </Typography>
              {section.items && (
                <Box component="ul" sx={{ m: 0, pl: 2.2, color: 'text.secondary' }}>
                  {section.items.map((item) => (
                    <li key={item}>
                      <Typography component="span">{item}</Typography>
                    </li>
                  ))}
                </Box>
              )}
            </Box>
          ))}
        </Box>

        {sampleGate === 'show' ? <SampleShowcase demo={demo} /> : null}
        {sampleGate === 'hide' && chart ? (
          <Box sx={{ mt: 6, p: { xs: 2, sm: 3 }, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', width: '100%', minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, mb: 0.5 }}>{chart.title}</Typography>
            <Typography sx={{ color: 'text.secondary', mb: 2 }}>{chart.body}</Typography>
            {chart.items.map((item) => (
              <Box key={`${item.label}-${item.detail}`} sx={{ py: 1.1, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography sx={{ fontWeight: 700 }}>{item.label}</Typography>
                {item.detail ? (
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {item.detail}
                  </Typography>
                ) : null}
              </Box>
            ))}
            <Button sx={{ mt: 2 }} variant="outlined" onClick={() => navigate(chart.href)}>
              {chart.linkLabel}
            </Button>
          </Box>
        ) : null}

        {disclaimer && (
          <Typography sx={{ mt: 6, color: 'text.secondary', fontSize: '0.9rem', maxWidth: 720 }}>
            {disclaimer}
          </Typography>
        )}
      </Container>
    </Box>
  );
};

export default ServicePage;
