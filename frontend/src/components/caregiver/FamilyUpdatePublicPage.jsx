import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, Container, Paper, Typography } from '@mui/material';
import { useParams } from 'react-router-dom';
import { caregiver } from '../../services/caregiverApi';

function displayBody(update) {
  const body = String(update.body || '');
  const title = String(update.title || '');
  if (title && body.startsWith(title)) {
    return body.slice(title.length).replace(/^\n+/, '');
  }
  return body;
}

const FamilyUpdatePublicPage = () => {
  const { token } = useParams();
  const [update, setUpdate] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    caregiver.publicUpdate(token)
      .then(setUpdate)
      .catch(() => setError('This family update link is not available.'));
  }, [token]);

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#f7f7f7', py: { xs: 3, md: 6 }, px: { xs: 1, md: 0 } }}>
      <Container maxWidth="md">
        <Paper sx={{ p: { xs: 2.5, md: 4 } }}>
          <Typography variant="overline">Private family update</Typography>
          {error && <Alert severity="warning">{error}</Alert>}
          {update && (
            <>
              <Typography variant="h4" gutterBottom sx={{ fontSize: { xs: '1.6rem', md: '2.125rem' } }}>
                {update.title}
              </Typography>
              <Typography component="pre" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>
                {displayBody(update)}
              </Typography>
              {update.disclaimer && !String(update.body || '').includes(update.disclaimer) && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
                  {update.disclaimer}
                </Typography>
              )}
              <Box sx={{ mt: 3, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                <Button variant="contained" onClick={() => window.print()}>Print</Button>
                <Button variant="outlined" href={caregiver.publicPdfUrl(token)} target="_blank" rel="noreferrer">
                  Download PDF
                </Button>
              </Box>
            </>
          )}
        </Paper>
      </Container>
    </Box>
  );
};

export default FamilyUpdatePublicPage;
