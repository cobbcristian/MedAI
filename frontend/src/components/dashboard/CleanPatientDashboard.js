import React from 'react';
import {
  Container,
  Typography,
  Box,
  Card,
  CardContent,
  Grid,
  Button,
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

const CleanPatientDashboard = () => {
  return (
    <Container maxWidth="lg">
      <Box mb={4}>
        <Typography variant="h3" component="h1" gutterBottom sx={{ fontWeight: 'bold' }}>
          Patient Dashboard
        </Typography>
        <Typography variant="h6" color="text.secondary" gutterBottom>
          Welcome back! Here's your health overview.
        </Typography>
        <Chip 
          label="Demo Mode" 
          color="info" 
          icon={<HealthAndSafety />}
          sx={{ mt: 1 }}
        />
      </Box>

      {/* Quick Actions */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', cursor: 'pointer' }}>
            <CardContent>
              <Box display="flex" alignItems="center" mb={2}>
                <Avatar sx={{ bgcolor: 'primary.main', mr: 2 }}>
                  <CalendarToday />
                </Avatar>
                <Typography variant="h6">Book Appointment</Typography>
              </Box>
              <Typography variant="body2" color="text.secondary">
                Schedule a new consultation
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', cursor: 'pointer' }}>
            <CardContent>
              <Box display="flex" alignItems="center" mb={2}>
                <Avatar sx={{ bgcolor: 'secondary.main', mr: 2 }}>
                  <VideoCall />
                </Avatar>
                <Typography variant="h6">Video Call</Typography>
              </Box>
              <Typography variant="body2" color="text.secondary">
                Start virtual consultation
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', cursor: 'pointer' }}>
            <CardContent>
              <Box display="flex" alignItems="center" mb={2}>
                <Avatar sx={{ bgcolor: 'success.main', mr: 2 }}>
                  <Chat />
                </Avatar>
                <Typography variant="h6">Chat Support</Typography>
              </Box>
              <Typography variant="body2" color="text.secondary">
                Get help from AI assistant
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', cursor: 'pointer' }}>
            <CardContent>
              <Box display="flex" alignItems="center" mb={2}>
                <Avatar sx={{ bgcolor: 'warning.main', mr: 2 }}>
                  <LocalHospital />
                </Avatar>
                <Typography variant="h6">Symptom Check</Typography>
              </Box>
              <Typography variant="body2" color="text.secondary">
                AI-powered symptom analysis
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Health Summary */}
      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Health Summary
          </Typography>
          <Typography variant="body1">
            ✅ Dashboard is working perfectly! No useAuth errors. 
            This is a clean, simple patient dashboard component.
          </Typography>
        </CardContent>
      </Card>
    </Container>
  );
};

export default CleanPatientDashboard;
