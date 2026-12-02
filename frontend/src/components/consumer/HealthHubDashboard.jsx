import React, { useState } from 'react';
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
import aiService from '../../services/aiService';
import { getApiErrorMessage } from '../../services/api';

const JOURNEY = [
  {
    title: 'Bloodwork',
    subtitle: 'Explore your biomarkers',
    path: '/services/diagnostics',
    action: 'View results →',
  },
  {
    title: 'Body scans',
    subtitle: 'Advanced medical imaging',
    path: '/services/imaging',
    action: 'Explore scans →',
  },
  {
    title: 'Weight management',
    subtitle: 'Personalized clinical care',
    path: '/services/men',
    action: 'Start program →',
  },
  {
    title: 'Treatments',
    subtitle: 'Manage your medications',
    path: '/medical-records',
    action: 'Open records →',
  },
];

const OVERVIEW = [
  { label: 'LDL cholesterol', value: '98', unit: 'mg/dL', note: 'In range' },
  { label: 'HbA1c', value: '5.3', unit: '%', note: 'In range' },
  { label: 'Vitamin D', value: '28', unit: 'ng/mL', note: 'Monitor' },
  { label: 'Resting HR', value: '62', unit: 'bpm', note: 'From wearable' },
];

const HealthHubDashboard = () => {
  const navigate = useNavigate();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);

  const askAssistant = async () => {
    if (!question.trim()) return;
    setLoading(true);
    setAnswer('');
    try {
      const analysis = await aiService.comprehensiveDiagnosis({
        symptoms: question.trim(),
        freeText: question.trim(),
      });
      setAnswer(
        [
          analysis.summary,
          '',
          ...(analysis.recommendations || []).map((r) => `• ${r}`),
          '',
          'This is not medical advice. Use it to prepare questions for your clinician.',
        ].join('\n')
      );
    } catch (e) {
      setAnswer(getApiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ bgcolor: 'background.default', minHeight: '100%' }}>
      <Container maxWidth="lg" sx={{ py: { xs: 3, md: 5 } }}>
        <Typography
          sx={{
            fontSize: 12,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'secondary.main',
            mb: 1,
          }}
        >
          Your personal health platform
        </Typography>
        <Typography
          component={motion.h1}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          variant="h2"
          sx={{ fontSize: { xs: '2.4rem', md: '3.2rem' }, mb: 1 }}
        >
          Your health overview
        </Typography>
        <Typography sx={{ color: 'text.secondary', mb: 5, maxWidth: 520 }}>
          Take control of your health. Results, treatments, and wellness data in one place.
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' },
            gap: 2,
            mb: 6,
          }}
        >
          {OVERVIEW.map((item, i) => (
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
                <Typography component="span" sx={{ fontSize: '0.95rem', ml: 0.5, color: 'text.secondary' }}>
                  {item.unit}
                </Typography>
              </Typography>
              <Typography sx={{ mt: 1, fontSize: 13, color: 'secondary.main' }}>{item.note}</Typography>
            </Box>
          ))}
        </Box>

        <Typography variant="h4" sx={{ mb: 1, fontSize: { xs: '1.75rem', md: '2rem' } }}>
          Your health journey
        </Typography>
        <Typography sx={{ color: 'text.secondary', mb: 3 }}>
          Bloodwork, imaging, treatments, and longevity — connected.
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
            MedAI Health Assistant
          </Typography>
          <Typography sx={{ opacity: 0.75, mb: 3, maxWidth: 520 }}>
            Understand your results and prepare questions for your doctor.
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5 }}>
            <TextField
              fullWidth
              placeholder="Ask about your health results..."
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
              {loading ? 'Thinking…' : 'Ask'}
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
            Book consultation
          </Button>
          <Button variant="outlined" onClick={() => navigate('/video-calls')}>
            Video visit
          </Button>
          <Button variant="outlined" onClick={() => navigate('/memberships')}>
            Upgrade membership
          </Button>
          <Button variant="outlined" onClick={() => navigate('/chat')}>
            Message care team
          </Button>
        </Box>

        <Alert severity="info">
          Illustrative biomarkers for product demo. Real lab and imaging results require partner integrations
          and clinician review. AI output is not a diagnosis.
        </Alert>
      </Container>
    </Box>
  );
};

export default HealthHubDashboard;
