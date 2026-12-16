import React from 'react';
import { Box, Button, Container, Typography } from '@mui/material';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { isNativeEmbed } from '../../utils/nativeEmbed';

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
}) => {
  const navigate = useNavigate();
  const nativeEmbed = isNativeEmbed();

  return (
    <Box sx={{ pb: 10 }}>
      <Box
        sx={{
          position: 'relative',
          minHeight: { xs: 420, md: 520 },
          display: 'flex',
          alignItems: 'flex-end',
          color: '#F4F7F6',
          overflow: nativeEmbed ? 'visible' : 'hidden',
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

        {demo?.rows?.length ? (
          <Box sx={{ mt: 6, p: 3, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider' }}>
            <Typography variant="h4" sx={{ mb: 1, fontSize: '1.6rem' }}>
              {demo.title}
            </Typography>
            <Typography sx={{ color: 'text.secondary', mb: 2 }}>{demo.intro}</Typography>
            {demo.rows.map((row) => (
              <Box
                key={row.label}
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 2,
                  py: 1.2,
                  borderTop: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Box>
                  <Typography sx={{ fontWeight: 700 }}>{row.label}</Typography>
                  {row.detail ? (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {row.detail}
                    </Typography>
                  ) : null}
                </Box>
                <Typography sx={{ fontWeight: 700, color: 'primary.main' }}>{row.value}</Typography>
              </Box>
            ))}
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
