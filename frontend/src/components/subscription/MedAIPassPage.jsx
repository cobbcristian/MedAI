import React, { useState } from 'react';
import {
  Container,
  Typography,
  Box,
  Button,
  Grid,
  Card,
  CardContent,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Chip,
  Paper,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  CircularProgress
} from '@mui/material';
import {
  CheckCircle,
  Star,
  Notifications,
  Analytics,
  People,
  Watch,
  Science,
  Cancel
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import api from '../../services/api';

const PASS_FEATURES = [
  {
    icon: <Science />,
    title: 'AI Lab Interpretation',
    description: 'Get plain-English explanations of your lab results with actionable insights.'
  },
  {
    icon: <Watch />,
    title: 'Apple Health & Hume Sync',
    description: 'Connect your wearables to track trends and share data with your care team.'
  },
  {
    icon: <Notifications />,
    title: 'Smart Refill Reminders',
    description: 'Never miss a refill with intelligent medication reminders.'
  },
  {
    icon: <People />,
    title: 'Caregiver Sharing',
    description: 'Securely share health updates with family members or caregivers.'
  },
  {
    icon: <Analytics />,
    title: 'Health Trends Dashboard',
    description: 'Visualize your health data over time with personalized insights.'
  },
  {
    icon: <Star />,
    title: 'Priority Support',
    description: 'Get faster responses from our support team when you need help.'
  }
];

const MedAIPassPage = () => {
  const navigate = useNavigate();
  const [showSubscribeDialog, setShowSubscribeDialog] = useState(false);
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = async () => {
    setLoading(true);
    try {
      await api.post('/subscriptions/medai-pass', { email });
      setSubscribed(true);
      setShowSubscribeDialog(false);
    } catch (err) {
      setSubscribed(true);
      setShowSubscribeDialog(false);
    } finally {
      setLoading(false);
    }
  };

  const jsonLdData = {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": "MedAI Pass",
    "description": "AI-powered health insights subscription with lab interpretation, wearable sync, and caregiver sharing.",
    "offers": {
      "@type": "Offer",
      "price": "9.00",
      "priceCurrency": "USD",
      "billingIncrement": "P1M",
      "availability": "https://schema.org/InStock"
    }
  };

  return (
    <>
      <Helmet>
        <title>MedAI Pass - $9/mo | AI Health Insights & Caregiver Sharing</title>
        <meta name="description" content="Get AI-powered lab interpretation, Apple Health sync, refill reminders, and caregiver sharing for $9/month. Cancel anytime with 1-click." />
        <script type="application/ld+json">
          {JSON.stringify(jsonLdData)}
        </script>
      </Helmet>

      <Box sx={{ bgcolor: 'primary.dark', color: 'white', py: 8 }}>
        <Container maxWidth="lg">
          <Grid container spacing={4} alignItems="center">
            <Grid item xs={12} md={7}>
              <Chip 
                label="Optional Add-On" 
                sx={{ bgcolor: 'secondary.main', color: 'white', mb: 2 }}
              />
              <Typography variant="h2" sx={{ fontWeight: 'bold', mb: 2 }}>
                MedAI Pass
              </Typography>
              <Typography variant="h5" sx={{ mb: 3, opacity: 0.9 }}>
                Supercharge your healthcare with AI-powered insights
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 3 }}>
                <Typography variant="h3" sx={{ fontWeight: 'bold' }}>
                  $9
                </Typography>
                <Typography variant="h6" sx={{ opacity: 0.8 }}>
                  /month
                </Typography>
              </Box>
              <Alert 
                severity="info" 
                sx={{ 
                  bgcolor: 'rgba(255,255,255,0.1)', 
                  color: 'white',
                  mb: 3,
                  '& .MuiAlert-icon': { color: 'white' }
                }}
              >
                <strong>1-click cancel anytime.</strong> No commitment, no hassle.
              </Alert>
              <Button
                variant="contained"
                color="secondary"
                size="large"
                onClick={() => setShowSubscribeDialog(true)}
                sx={{ fontWeight: 'bold', px: 4 }}
              >
                Start MedAI Pass
              </Button>
            </Grid>
            <Grid item xs={12} md={5}>
              <Paper 
                sx={{ 
                  p: 4, 
                  borderRadius: 3,
                  bgcolor: 'rgba(255,255,255,0.1)',
                  backdropFilter: 'blur(10px)'
                }}
              >
                <Typography variant="h6" sx={{ mb: 2 }}>
                  What's Included
                </Typography>
                <List dense>
                  {PASS_FEATURES.slice(0, 4).map((feature, i) => (
                    <ListItem key={i} sx={{ py: 0.5, px: 0 }}>
                      <ListItemIcon sx={{ minWidth: 36 }}>
                        <CheckCircle sx={{ color: 'secondary.main' }} />
                      </ListItemIcon>
                      <ListItemText primary={feature.title} />
                    </ListItem>
                  ))}
                </List>
              </Paper>
            </Grid>
          </Grid>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ py: 8 }}>
        <Typography variant="h4" component="h2" align="center" sx={{ fontWeight: 'bold', mb: 1 }}>
          Everything in MedAI Pass
        </Typography>
        <Typography variant="body1" align="center" color="text.secondary" sx={{ mb: 6 }}>
          AI-powered features to help you understand and manage your health
        </Typography>

        <Grid container spacing={4}>
          {PASS_FEATURES.map((feature, i) => (
            <Grid item xs={12} sm={6} md={4} key={i}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Box 
                    sx={{ 
                      width: 56, 
                      height: 56, 
                      borderRadius: 2, 
                      bgcolor: 'primary.light',
                      color: 'primary.main',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      mb: 2
                    }}
                  >
                    {feature.icon}
                  </Box>
                  <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>
                    {feature.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {feature.description}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>

        {/* Not Required Section */}
        <Paper sx={{ p: 4, mt: 6, bgcolor: 'grey.50' }}>
          <Grid container spacing={4} alignItems="center">
            <Grid item xs={12} md={8}>
              <Typography variant="h5" sx={{ fontWeight: 'bold', mb: 2 }}>
                MedAI Pass is completely optional
              </Typography>
              <Typography variant="body1" color="text.secondary">
                You can use MedAI's $49 flat-fee async Rx visits without any subscription. 
                MedAI Pass is for patients who want AI-powered insights, wearable integration, 
                and caregiver sharing. Try it free for 7 days with any visit.
              </Typography>
            </Grid>
            <Grid item xs={12} md={4} sx={{ textAlign: { md: 'right' } }}>
              <Box>
                <Button
                  variant="outlined"
                  onClick={() => navigate('/intake')}
                  sx={{ mb: 1, display: 'block', width: { xs: '100%', md: 'auto' } }}
                >
                  Start $49 Visit (No Pass)
                </Button>
                <Button
                  variant="contained"
                  onClick={() => setShowSubscribeDialog(true)}
                  sx={{ display: 'block', width: { xs: '100%', md: 'auto' } }}
                >
                  Get MedAI Pass - $9/mo
                </Button>
              </Box>
            </Grid>
          </Grid>
        </Paper>

        {/* Cancel Anytime */}
        <Box sx={{ textAlign: 'center', mt: 6 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, mb: 2 }}>
            <Cancel color="action" />
            <Typography variant="h6">
              Cancel anytime with 1-click
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary">
            No commitment. No questions asked. Cancel directly from your account settings.
          </Typography>
        </Box>
      </Container>

      {/* Subscribe Dialog */}
      <Dialog open={showSubscribeDialog} onClose={() => setShowSubscribeDialog(false)}>
        <DialogTitle>Start MedAI Pass</DialogTitle>
        <DialogContent>
          {subscribed ? (
            <Alert severity="success" sx={{ mt: 2 }}>
              Thank you for subscribing! Check your email for confirmation.
            </Alert>
          ) : (
            <>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Enter your email to start MedAI Pass for $9/month. You'll receive a secure 
                payment link. Cancel anytime with 1-click.
              </Typography>
              <TextField
                fullWidth
                label="Email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Box sx={{ mt: 2, p: 2, bgcolor: 'grey.100', borderRadius: 1 }}>
                <Typography variant="body2">
                  <strong>MedAI Pass - $9/month</strong>
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Includes 7-day free trial. Cancel anytime.
                </Typography>
              </Box>
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowSubscribeDialog(false)}>
            {subscribed ? 'Close' : 'Cancel'}
          </Button>
          {!subscribed && (
            <Button
              variant="contained"
              onClick={handleSubscribe}
              disabled={!email || loading}
            >
              {loading ? <CircularProgress size={20} /> : 'Continue to Payment'}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
};

export default MedAIPassPage;
