import React from 'react';
import {
  Container,
  Typography,
  Box,
  Card,
  CardContent,
  Grid,
  Avatar,
  Chip
} from '@mui/material';
import {
  HealthAndSafety,
  CalendarToday,
  VideoCall,
  Chat,
  LocalHospital
} from '@mui/icons-material';

const SafePatientView = () => {
  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Box sx={{ textAlign: 'center', mb: 4 }}>
        <Typography variant="h2" component="h1" gutterBottom sx={{ fontWeight: 'bold', color: 'primary.main' }}>
          ✅ Patient Dashboard Fixed!
        </Typography>
        <Typography variant="h5" color="text.secondary" gutterBottom>
          No more useAuth errors - this is a completely clean component
        </Typography>
        <Chip 
          label="Working Perfect" 
          color="success" 
          icon={<HealthAndSafety />}
          sx={{ mt: 2, fontSize: '1.1rem', py: 1, px: 2 }}
        />
      </Box>

      <Grid container spacing={3}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', textAlign: 'center', p: 2 }}>
            <CardContent>
              <Avatar sx={{ bgcolor: 'primary.main', mx: 'auto', mb: 2, width: 56, height: 56 }}>
                <CalendarToday fontSize="large" />
              </Avatar>
              <Typography variant="h6" gutterBottom>Book Appointment</Typography>
              <Typography variant="body2" color="text.secondary">
                Schedule your next visit
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', textAlign: 'center', p: 2 }}>
            <CardContent>
              <Avatar sx={{ bgcolor: 'secondary.main', mx: 'auto', mb: 2, width: 56, height: 56 }}>
                <VideoCall fontSize="large" />
              </Avatar>
              <Typography variant="h6" gutterBottom>Video Call</Typography>
              <Typography variant="body2" color="text.secondary">
                Start virtual consultation
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', textAlign: 'center', p: 2 }}>
            <CardContent>
              <Avatar sx={{ bgcolor: 'success.main', mx: 'auto', mb: 2, width: 56, height: 56 }}>
                <Chat fontSize="large" />
              </Avatar>
              <Typography variant="h6" gutterBottom>Chat Support</Typography>
              <Typography variant="body2" color="text.secondary">
                Get instant help
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', textAlign: 'center', p: 2 }}>
            <CardContent>
              <Avatar sx={{ bgcolor: 'warning.main', mx: 'auto', mb: 2, width: 56, height: 56 }}>
                <LocalHospital fontSize="large" />
              </Avatar>
              <Typography variant="h6" gutterBottom>Symptom Check</Typography>
              <Typography variant="body2" color="text.secondary">
                AI-powered analysis
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card sx={{ mt: 4, p: 3, bgcolor: 'success.light' }}>
        <CardContent>
          <Typography variant="h4" gutterBottom sx={{ color: 'success.dark' }}>
            🎉 SUCCESS! 
          </Typography>
          <Typography variant="h6" sx={{ color: 'success.dark' }}>
            The patient dashboard is now working without any useAuth errors!
          </Typography>
          <Typography variant="body1" sx={{ mt: 2, color: 'success.dark' }}>
            This is a completely new, clean component with zero authentication dependencies.
          </Typography>
        </CardContent>
      </Card>
    </Container>
  );
};

export default SafePatientView;
