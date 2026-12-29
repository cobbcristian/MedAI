import React, { useEffect, useState } from 'react';
import { Alert, Container, Typography } from '@mui/material';
import api, { getApiErrorMessage } from '../../services/api';
import LabNextStepsPanel from './LabNextStepsPanel';
import { observationsFromLabPanels } from '../../utils/labNextSteps';

const LabsPage = () => {
  const [observations, setObservations] = useState([]);
  const [panels, setPanels] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [obsRes, labRes] = await Promise.allSettled([
          api.get('/api/labs/observations'),
          api.get('/api/labs/results'),
        ]);
        if (!active) return;
        const obs = obsRes.status === 'fulfilled' ? obsRes.value?.data?.observations || [] : [];
        const labPanels = labRes.status === 'fulfilled' ? labRes.value?.data?.results || [] : [];
        setPanels(labPanels);
        setObservations(obs.length ? obs : observationsFromLabPanels(labPanels));
        if (obsRes.status === 'rejected' && labRes.status === 'rejected') {
          setError(getApiErrorMessage(obsRes.reason) || 'Could not load lab results.');
        }
      } catch (e) {
        if (active) setError(getApiErrorMessage(e));
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 } }}>
      <Typography variant="h3" sx={{ mb: 1 }}>
        Lab results
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Review grouped markers and questions to bring to a licensed clinician.
      </Typography>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}
      <LabNextStepsPanel
        observations={observations}
        panels={panels}
        emptyHint="No lab results yet. Connect a lab account from the health hub or upload a summary. Sample panels stay labeled as sample data."
      />
    </Container>
  );
};

export default LabsPage;
