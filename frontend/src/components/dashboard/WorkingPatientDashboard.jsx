import React, { useState } from 'react';
import {
  Container,
  Typography,
  Box,
  Grid,
  Card,
  CardContent,
  Button,
  Avatar,
  Chip,
  Tab,
  Tabs,
  TextField,
  Alert,
  Paper,
  List,
  ListItem,
  ListItemText
} from '@mui/material';
import {
  HealthAndSafety,
  CalendarToday,
  VideoCall,
  Chat,
  LocalHospital,
  Description,
  Science,
  Analytics,
  Security,
  Image,
  Send,
  TrendingUp
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import aiService from '../../services/aiService';
import { getApiErrorMessage } from '../../services/api';

function TabPanel({ children, value, index, ...other }) {
  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      {...other}
    >
      {value === index && (
        <Box sx={{ p: 3 }}>
          {children}
        </Box>
      )}
    </div>
  );
}

const WorkingPatientDashboard = () => {
  const navigate = useNavigate();
  const [tabValue, setTabValue] = useState(0);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiResponse, setAiResponse] = useState('');
  const [loading, setLoading] = useState(false);

  const handleTabChange = (event, newValue) => {
    setTabValue(newValue);
  };

  const handleAiSubmit = async () => {
    if (!aiQuestion.trim()) return;

    setLoading(true);
    setAiResponse('');
    try {
      const analysis = await aiService.comprehensiveDiagnosis({
        symptoms: aiQuestion.trim(),
        freeText: aiQuestion.trim(),
      });
      const lines = [
        `Summary: ${analysis.summary}`,
        '',
        `Note: ${analysis.diagnosis}`,
        '',
        'Recommendations:',
        ...analysis.recommendations.map((r) => `• ${r}`),
        '',
        'Next steps:',
        ...analysis.suggestedActions.map((s) => `• ${s}`),
        '',
        'This is not medical advice. See a licensed clinician for diagnosis and treatment.',
      ];
      setAiResponse(lines.join('\n'));
    } catch (e) {
      setAiResponse(getApiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const quickActions = [
    {
      title: 'Book Appointment',
      description: 'Schedule with a healthcare provider',
      icon: <CalendarToday />,
      path: '/appointments',
      color: 'primary'
    },
    {
      title: 'Video Consultation',
      description: 'Start virtual consultation',
      icon: <VideoCall />,
      path: '/video-calls',
      color: 'secondary'
    },
    {
      title: 'AI Symptom Checker',
      description: 'AI-powered health analysis',
      icon: <LocalHospital />,
      path: '/symptom-checker',
      color: 'success'
    },
    {
      title: 'Medical Records',
      description: 'View your health records',
      icon: <Description />,
      path: '/medical-records',
      color: 'info'
    },
    {
      title: 'Scan Analysis',
      description: 'Upload medical scans for AI analysis',
      icon: <Image />,
      path: '/scan-analysis',
      color: 'warning'
    },
    {
      title: 'Chat Support',
      description: 'Get instant help',
      icon: <Chat />,
      path: '/chat',
      color: 'error'
    }
  ];

  return (
    <Container maxWidth="lg" sx={{ mt: 2, mb: 4 }}>
      {/* Header */}
      <Box mb={4}>
        <Typography variant="h3" component="h1" gutterBottom sx={{ fontWeight: 'bold' }}>
          Patient Dashboard
        </Typography>
        <Typography variant="h6" color="text.secondary" gutterBottom>
          Welcome back! Manage your health with AI-powered tools.
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
          <Chip label="AI-Powered" color="primary" icon={<Science />} />
          <Chip label="HIPAA Compliant" color="success" icon={<Security />} />
          <Chip label="Real-time" color="info" icon={<TrendingUp />} />
        </Box>
      </Box>

      {/* Tabs */}
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={tabValue} onChange={handleTabChange}>
          <Tab label="Overview" />
          <Tab label="Ask AI" />
          <Tab label="Quick Actions" />
        </Tabs>
      </Box>

      {/* Overview Tab */}
      <TabPanel value={tabValue} index={0}>
        <Grid container spacing={3} sx={{ mb: 4 }}>
          {quickActions.map((action, index) => (
            <Grid item xs={12} sm={6} md={4} key={index}>
              <Card 
                sx={{ 
                  height: '100%', 
                  cursor: 'pointer',
                  transition: 'transform 0.2s',
                  '&:hover': {
                    transform: 'translateY(-4px)'
                  }
                }}
                onClick={() => navigate(action.path)}
              >
                <CardContent>
                  <Box display="flex" alignItems="center" mb={2}>
                    <Avatar sx={{ bgcolor: `${action.color}.main`, mr: 2 }}>
                      {action.icon}
                    </Avatar>
                    <Typography variant="h6">{action.title}</Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary">
                    {action.description}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </TabPanel>

      {/* Ask AI Tab */}
      <TabPanel value={tabValue} index={1}>
        <Grid container spacing={3}>
          {/* AI Chat Section */}
          <Grid item xs={12} md={8}>
            <Card sx={{ height: '600px', display: 'flex', flexDirection: 'column' }}>
              <CardContent sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
                <Typography variant="h5" gutterBottom>Ask Medira AI</Typography>
                <Typography variant="body2" color="text.secondary" paragraph>
                  Get instant health insights powered by advanced AI. Ask about symptoms, medications, or general health questions.
                </Typography>
                
                {/* Chat Messages Area */}
                <Box 
                  sx={{ 
                    flexGrow: 1, 
                    border: 1, 
                    borderColor: 'divider', 
                    borderRadius: 1, 
                    p: 2, 
                    mb: 2,
                    maxHeight: '350px',
                    overflowY: 'auto',
                    backgroundColor: 'grey.50'
                  }}
                >
                  {aiResponse ? (
                    <Box>
                      <Box sx={{ mb: 2, textAlign: 'right' }}>
                        <Paper sx={{ p: 2, backgroundColor: 'primary.main', color: 'white', display: 'inline-block', maxWidth: '80%' }}>
                          <Typography variant="body2">{aiQuestion}</Typography>
                        </Paper>
                      </Box>
                      <Box sx={{ mb: 2 }}>
                        <Paper sx={{ p: 2, backgroundColor: 'white', display: 'inline-block', maxWidth: '80%' }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                            <Avatar sx={{ width: 24, height: 24, mr: 1, bgcolor: 'secondary.main' }}>
                              <HealthAndSafety sx={{ fontSize: 14 }} />
                            </Avatar>
                            <Typography variant="caption" color="text.secondary">Medira AI</Typography>
                          </Box>
                          <Typography variant="body2" style={{ whiteSpace: 'pre-line' }}>
                            {aiResponse}
                          </Typography>
                        </Paper>
                      </Box>
                    </Box>
                  ) : (
                    <Box sx={{ textAlign: 'center', color: 'text.secondary', mt: 4 }}>
                      <HealthAndSafety sx={{ fontSize: 48, mb: 2 }} />
                      <Typography variant="body2">
                        Start a conversation with Medira AI
                      </Typography>
                    </Box>
                  )}
                </Box>

                {/* Chat Input */}
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <TextField
                    fullWidth
                    placeholder="Type your health question here..."
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && !e.shiftKey && handleAiSubmit()}
                    variant="outlined"
                    size="small"
                  />
                  <Button
                    variant="contained"
                    onClick={handleAiSubmit}
                    disabled={loading || !aiQuestion.trim()}
                    sx={{ minWidth: 'auto', px: 2 }}
                  >
                    {loading ? <Analytics /> : <Send />}
                  </Button>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          {/* Quick Health Tips */}
          <Grid item xs={12} md={4}>
            <Card>
              <CardContent>
                <Typography variant="h6" gutterBottom>Quick Health Tips</Typography>
                <List dense>
                  <ListItem>
                    <ListItemText 
                      primary="Symptom Tracking" 
                      secondary="Keep a daily log of symptoms"
                    />
                  </ListItem>
                  <ListItem>
                    <ListItemText 
                      primary="Medication Reminders" 
                      secondary="Set alerts for medication times"
                    />
                  </ListItem>
                  <ListItem>
                    <ListItemText 
                      primary="Emergency Contacts" 
                      secondary="Keep important numbers handy"
                    />
                  </ListItem>
                </List>
              </CardContent>
            </Card>

            <Card sx={{ mt: 2 }}>
              <CardContent>
                <Typography variant="h6" gutterBottom>AI Capabilities</Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                  <Chip label="Symptom Analysis" size="small" color="primary" />
                  <Chip label="Drug Interactions" size="small" color="secondary" />
                  <Chip label="Health Tips" size="small" color="success" />
                  <Chip label="Appointment Prep" size="small" color="info" />
                </Box>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </TabPanel>

      {/* Quick Actions Tab */}
      <TabPanel value={tabValue} index={2}>
        <Typography variant="h6" gutterBottom>Available Features</Typography>
        <Grid container spacing={2}>
          {[
            { title: 'Advanced AI Features', path: '/advanced-ai', icon: <Science /> },
            { title: 'Analytics Dashboard', path: '/analytics', icon: <Analytics /> },
            { title: 'Security & Privacy', path: '/security-privacy', icon: <Security /> }
          ].map((feature, index) => (
            <Grid item xs={12} sm={6} md={4} key={index}>
              <Card 
                sx={{ cursor: 'pointer' }}
                onClick={() => navigate(feature.path)}
              >
                <CardContent>
                  <Box display="flex" alignItems="center">
                    <Avatar sx={{ mr: 2, bgcolor: 'primary.main' }}>
                      {feature.icon}
                    </Avatar>
                    <Typography variant="body1">{feature.title}</Typography>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </TabPanel>
    </Container>
  );
};

export default WorkingPatientDashboard;