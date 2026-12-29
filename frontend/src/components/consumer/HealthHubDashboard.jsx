import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Container,
  TextField,
  Typography,
} from '@mui/material';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../services/api';
import LabNextStepsPanel from '../labs/LabNextStepsPanel';
import { observationsFromLabPanels } from '../../utils/labNextSteps';

const JOURNEY = [
  {
    title: 'Bloodwork',
    subtitle: 'Preventive biomarker tracking & lab updates',
    path: '/services/diagnostics',
    action: 'Explore bloodwork →',
  },
  {
    title: 'Body scans',
    subtitle: 'Imaging coordination with radiologist review',
    path: '/services/imaging',
    action: 'Explore scans →',
  },
  {
    title: 'Longevity & Apple Health',
    subtitle: 'Apple Health activity, vitals, sleep, workouts, and records',
    path: '/services/longevity',
    action: 'Explore longevity →',
  },
  {
    title: 'Caregiver coordination',
    subtitle: 'Family profiles, one medication list, and visit updates',
    path: '/caregiver',
    action: 'Open caregiver workspace →',
  },
  {
    title: 'Privacy & account',
    subtitle: 'Manage alerts, security, or delete account',
    path: '/security-privacy',
    action: 'Open privacy controls →',
  },
];

const HealthHubDashboard = () => {
  const navigate = useNavigate();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [healthkit, setHealthkit] = useState(null);
  const [body, setBody] = useState(null);
  const [labs, setLabs] = useState([]);
  const [observations, setObservations] = useState([]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [hkRes, labRes, contextRes, obsRes] = await Promise.allSettled([
          api.get('/api/wearables/healthkit?limit=1'),
          api.get('/api/labs/results'),
          api.get('/api/wearables/health-context'),
          api.get('/api/labs/observations'),
        ]);
        if (!active) return;
        if (hkRes.status === 'fulfilled' && hkRes.value?.data?.latest) {
          setHealthkit(hkRes.value.data.latest);
        }
        if (contextRes.status === 'fulfilled') {
          const metrics = contextRes.value?.data?.context?.metrics || [];
          const find = (id) => metrics.find((metric) => metric.id === id);
          const pick = (row) => (row ? row.latest ?? row.avg_7d ?? null : null);
          const fat = find('HKQuantityTypeIdentifierBodyFatPercentage');
          const fatRaw = pick(fat);
          const fatShown =
            typeof fatRaw === 'number' && fatRaw <= 1 ? Math.round(fatRaw * 1000) / 10 : fatRaw;
          setBody({
            weightKg: pick(find('HKQuantityTypeIdentifierBodyMass')),
            bodyFatPercent: fatShown,
            leanKg: pick(find('HKQuantityTypeIdentifierLeanBodyMass')),
          });
        }
        if (labRes.status === 'fulfilled' && Array.isArray(labRes.value?.data?.results)) {
          setLabs(labRes.value.data.results);
        }
        const obs = obsRes.status === 'fulfilled' ? obsRes.value?.data?.observations || [] : [];
        const panels = labRes.status === 'fulfilled' ? labRes.value?.data?.results || [] : [];
        setObservations(obs.length ? obs : observationsFromLabPanels(panels));
      } catch (e) {
        // graceful empty state
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const latestPanel = labs[0] || null;
  const pounds = (kg) => (typeof kg === 'number' ? (kg * 2.20462).toFixed(1) : null);
  const overviewCards = [
    {
      label: 'Weight (Hume / Apple Health)',
      value: pounds(body?.weightKg) || '—',
      unit: pounds(body?.weightKg) ? 'lb' : '',
      note: body?.weightKg != null ? 'Last synced body mass' : 'Tap Sync Hume scale in the app',
    },
    {
      label: 'Body fat',
      value: typeof body?.bodyFatPercent === 'number' ? String(body.bodyFatPercent) : '—',
      unit: typeof body?.bodyFatPercent === 'number' ? '%' : '',
      note: body?.bodyFatPercent != null ? 'From Apple Health' : 'Allow Body Fat Percentage, then sync',
    },
    {
      label: 'Lean mass',
      value: pounds(body?.leanKg) || '—',
      unit: pounds(body?.leanKg) ? 'lb' : '',
      note: body?.leanKg != null ? 'From Apple Health' : 'Allow Lean Body Mass, then sync',
    },
    {
      label: 'Daily steps (Apple Health)',
      value: healthkit?.steps != null ? Number(healthkit.steps).toLocaleString() : '—',
      unit: healthkit?.steps != null ? 'steps' : '',
      note: healthkit ? `Synced ${healthkit.recorded_date}` : 'Connect Apple Health in iOS app',
    },
    {
      label: 'Resting heart rate',
      value: healthkit?.heart_rate_resting != null ? String(Math.round(healthkit.heart_rate_resting)) : '—',
      unit: healthkit?.heart_rate_resting != null ? 'bpm' : '',
      note: healthkit ? 'Apple Health summary' : 'No reading synced yet',
    },
    {
      label: 'Sleep duration',
      value: healthkit?.sleep_hours != null ? Number(healthkit.sleep_hours).toFixed(1) : '—',
      unit: healthkit?.sleep_hours != null ? 'hrs' : '',
      note: healthkit ? 'Last synced night' : 'No sleep synced yet',
    },
    {
      label: 'Lab summaries',
      value: String(labs.length),
      unit: labs.length === 1 ? 'panel' : 'panels',
      note: latestPanel ? `${latestPanel.panel_name} (${latestPanel.status})` : 'No lab panels uploaded yet',
    },
  ];

  const askAssistant = async () => {
    if (!question.trim()) return;
    setLoading(true);
    setAnswer('');
    try {
      let healthContext;
      try {
        const stored = await api.get('/api/wearables/health-context');
        healthContext = stored.data?.context || undefined;
      } catch {
        healthContext = undefined;
      }
      const { data } = await api.post('/api/knowledge/query', {
        question: question.trim(),
        top_k: 4,
        ...(healthContext ? { health_context: healthContext } : {}),
      });
      setAnswer(
        [
          data?.answer || 'Educational information is available when you consult a licensed clinician.',
          '',
          data?.disclaimer ||
            'Educational preparation only. Not medical advice or a diagnosis. In an emergency, call 911.',
        ].join('\n')
      );
    } catch (e) {
      setAnswer(
        `${getApiErrorMessage(e)}\n\nNote: MedAI provides educational health information only and never provides medical diagnosis. Call 911 for emergencies.`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ bgcolor: 'background.default', minHeight: '100%' }}>
      <Container maxWidth="lg" sx={{ py: { xs: 3, md: 5 }, width: '100%', minWidth: 0, px: { xs: 0, sm: 2 } }}>
        <Typography
          sx={{
            fontSize: 12,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'secondary.main',
            mb: 1,
          }}
        >
          Your personal health platform · Florida
        </Typography>
        <Typography
          component={motion.h1}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          variant="h2"
          sx={{ fontSize: { xs: '2.4rem', md: '3.2rem' }, mb: 1 }}
        >
          Your wellness overview
        </Typography>
        <Typography sx={{ color: 'text.secondary', mb: 5, maxWidth: 560 }}>
          Follow your synced Apple Health metrics, preventive lab summaries, and preparation notes in one place.
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' },
            gap: 2,
            mb: 6,
            width: '100%',
            minWidth: 0,
          }}
        >
          {overviewCards.map((item, i) => (
            <Box
              key={item.label}
              component={motion.div}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 * i }}
              sx={{
                borderTop: '2px solid',
                borderColor: 'primary.main',
                pt: 2,
              }}
            >
              <Typography sx={{ color: 'text.secondary', fontSize: 13, mb: 0.5 }}>
                {item.label}
              </Typography>
              <Typography
                sx={{
                  fontFamily: '"Instrument Serif", Georgia, serif',
                  fontSize: '2rem',
                  lineHeight: 1,
                }}
              >
                {item.value}
                {item.unit && (
                  <Typography component="span" sx={{ fontSize: '0.95rem', ml: 0.5, color: 'text.secondary' }}>
                    {item.unit}
                  </Typography>
                )}
              </Typography>
              <Typography sx={{ mt: 1, fontSize: 13, color: 'secondary.main' }}>{item.note}</Typography>
            </Box>
          ))}
        </Box>

        <LabNextStepsPanel observations={observations} panels={labs} />

        <Typography variant="h4" sx={{ mb: 1, fontSize: { xs: '1.75rem', md: '2rem' } }}>
          Your preventive journey
        </Typography>
        <Typography sx={{ color: 'text.secondary', mb: 3 }}>
          Bloodwork coordination, imaging navigation, wearables, and privacy controls.
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
            gap: 2.5,
            mb: 6,
          }}
        >
          {JOURNEY.map((item) => (
            <Box
              key={item.title}
              onClick={() => navigate(item.path)}
              sx={{
                p: 3,
                bgcolor: 'background.paper',
                border: '1px solid',
                borderColor: 'divider',
                cursor: 'pointer',
                transition: 'border-color 0.2s, transform 0.2s',
                '&:hover': {
                  borderColor: 'primary.main',
                  transform: 'translateY(-2px)',
                },
              }}
            >
              <Typography variant="h5" sx={{ mb: 0.75 }}>
                {item.title}
              </Typography>
              <Typography sx={{ color: 'text.secondary', mb: 2 }}>{item.subtitle}</Typography>
              <Typography sx={{ fontWeight: 600, color: 'primary.main' }}>{item.action}</Typography>
            </Box>
          ))}
        </Box>

        <Box
          sx={{
            bgcolor: '#0F1C1A',
            color: '#F4F7F6',
            p: { xs: 3, md: 4 },
            mb: 4,
          }}
        >
          <Typography variant="h4" sx={{ mb: 1, fontSize: { xs: '1.6rem', md: '1.9rem' } }}>
            MedAI Educational Companion
          </Typography>
          <Typography sx={{ opacity: 0.75, mb: 3, maxWidth: 560 }}>
            Learn what common preventive biomarkers mean and prepare questions for your licensed clinician.
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5 }}>
            <TextField
              fullWidth
              placeholder="Ask about a wellness metric or lab term (educational only)..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && askAssistant()}
              sx={{
                bgcolor: 'rgba(244,247,246,0.08)',
                borderRadius: 2,
                '& .MuiOutlinedInput-root': {
                  color: '#F4F7F6',
                  '& fieldset': { borderColor: 'rgba(244,247,246,0.25)' },
                  '&:hover fieldset': { borderColor: 'rgba(244,247,246,0.45)' },
                },
                '& .MuiInputBase-input::placeholder': { color: 'rgba(244,247,246,0.5)', opacity: 1 },
              }}
            />
            <Button
              variant="contained"
              disabled={loading}
              onClick={askAssistant}
              sx={{ bgcolor: '#F4F7F6', color: '#0F1C1A', px: 3, '&:hover': { bgcolor: '#FFFFFF' } }}
            >
              {loading ? 'Loading…' : 'Ask'}
            </Button>
          </Box>
          {answer && (
            <Typography
              component="pre"
              sx={{
                mt: 3,
                whiteSpace: 'pre-wrap',
                fontFamily: '"Figtree", sans-serif',
                opacity: 0.9,
                fontSize: '0.95rem',
              }}
            >
              {answer}
            </Typography>
          )}
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mb: 3 }}>
          <Button variant="contained" onClick={() => navigate('/appointments')}>
            Schedule check-in
          </Button>
          <Button variant="outlined" onClick={() => navigate('/memberships')}>
            Planned memberships
          </Button>
          <Button variant="outlined" onClick={() => navigate('/security-privacy')}>
            Privacy & account deletion
          </Button>
        </Box>

        <Alert severity="info">
          MedAI provides educational wellness tracking only and does not diagnose, treat, cure, or prevent any disease.
          Always consult a licensed healthcare professional for clinical advice. For medical emergencies, call 911.
        </Alert>
      </Container>
    </Box>
  );
};

export default HealthHubDashboard;
