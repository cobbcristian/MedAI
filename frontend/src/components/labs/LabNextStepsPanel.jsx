import React, { useMemo, useState } from 'react';
import { Alert, Box, Button, Card, Chip, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { buildLabNextSteps, copyQuestionsText } from '../../utils/labNextSteps';

const BUCKETS = [
  { id: 'out_of_range', title: 'Outside reference range' },
  { id: 'borderline', title: 'Borderline / near limit' },
  { id: 'in_range', title: 'In range' },
  { id: 'no_range', title: 'No reference range' },
];

const trendLabel = (trend) => {
  if (trend === 'up') return 'Up vs previous';
  if (trend === 'down') return 'Down vs previous';
  if (trend === 'flat') return 'Flat vs previous';
  return null;
};

const LabNextStepsPanel = ({ observations = [], panels = [], emptyHint }) => {
  const plan = useMemo(() => buildLabNextSteps(observations, panels), [observations, panels]);
  const [copied, setCopied] = useState(false);
  const hasRows = (observations || []).length > 0;

  const copyQuestions = async () => {
    const text = copyQuestionsText(plan.questions);
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
    } catch (e) {
      setCopied(false);
    }
  };

  if (!hasRows) {
    return (
      <Card sx={{ p: 3, mb: 3 }}>
        <Typography variant="h5" sx={{ mb: 1 }}>
          Your next steps
        </Typography>
        <Typography color="text.secondary">
          {emptyHint || 'No lab results yet. Connect a lab account or upload a summary to see grouped markers here.'}
        </Typography>
      </Card>
    );
  }

  return (
    <Card sx={{ p: 3, mb: 3 }}>
      <Typography variant="h5" sx={{ mb: 1 }}>
        Your next steps
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Markers are grouped from the laboratory reference range. This is educational, not a diagnosis.
      </Typography>
      {plan.grouped.out_of_range.some((item) => item.critical) && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Contact a clinician promptly; for emergencies call 911.
        </Alert>
      )}
      {BUCKETS.map((bucket) => (
        <Box key={bucket.id} sx={{ mb: 2 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>
            {bucket.title}
          </Typography>
          {plan.grouped[bucket.id].length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              None in this group.
            </Typography>
          ) : (
            plan.grouped[bucket.id].map((item) => (
              <Box key={item.id || `${item.name}-${item.observed_at}`} sx={{ mb: 1.5, pb: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Typography fontWeight={700}>{item.name}</Typography>
                  {item.sample && <Chip size="small" label="Sample data" />}
                  {item.critical && <Chip size="small" color="error" label="Critical flag from source" />}
                  {trendLabel(item.trend) && <Chip size="small" variant="outlined" label={trendLabel(item.trend)} />}
                </Box>
                <Typography variant="body2">
                  {item.value || '—'} {item.unit || ''} · Range: {item.reference_range || 'not provided'} · {item.observed_at || 'date not provided'}
                </Typography>
                {(bucket.id === 'out_of_range' || bucket.id === 'borderline') && (
                  <>
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      {item.glossary.measures} ({item.glossary.source})
                    </Typography>
                    <Box component="ul" sx={{ mt: 1, mb: 0, pl: 2 }}>
                      {item.questions.map((question) => (
                        <li key={question}>
                          <Typography variant="body2">{question}</Typography>
                        </li>
                      ))}
                    </Box>
                  </>
                )}
              </Box>
            ))
          )}
        </Box>
      ))}
      {plan.questions.length > 0 && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
          <Button variant="outlined" onClick={copyQuestions}>
            {copied ? 'Copied questions' : 'Copy questions'}
          </Button>
          <Button variant="outlined" onClick={() => window.print()}>
            Print questions
          </Button>
          <Button variant="outlined" component={RouterLink} to="/caregiver">
            Share with caregiver
          </Button>
        </Box>
      )}
      {plan.metabolicFlag && (
        <Alert severity="info" sx={{ mb: 2 }}>
          If you want to discuss weight management with a clinician, you can start a{' '}
          <RouterLink to="/intake/glp1">GLP-1 visit</RouterLink>.
        </Alert>
      )}
      <Alert severity="info">{plan.disclaimer}</Alert>
    </Card>
  );
};

export default LabNextStepsPanel;
