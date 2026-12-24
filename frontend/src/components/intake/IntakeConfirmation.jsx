import React, { useState, useEffect } from 'react';
import {
  Container,
  Paper,
  Typography,
  Box,
  Button,
  Grid,
  Card,
  CardContent,
  Chip,
  Alert,
  TextField,
  Snackbar,
  Divider,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  CircularProgress
} from '@mui/material';
import {
  CheckCircle,
  Schedule,
  LocalPharmacy,
  Share,
  ContentCopy,
  Email,
  Sms,
  CardGiftcard,
  ArrowForward
} from '@mui/icons-material';
import { useParams, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import api from '../../services/api';

const IntakeConfirmation = () => {
  const { intakeId } = useParams();
  const navigate = useNavigate();
  const [intakeDetails, setIntakeDetails] = useState(null);
  const [referralCode, setReferralCode] = useState('');
  const [referralLink, setReferralLink] = useState('');
  const [loading, setLoading] = useState(true);
  const [copySuccess, setCopySuccess] = useState(false);
  const [shareMethod, setShareMethod] = useState(null);

  useEffect(() => {
    loadIntakeDetails();
  }, [intakeId]);

  const loadIntakeDetails = async () => {
    try {
      const response = await api.get(`/api/intake/${intakeId}`);
      setIntakeDetails(response.data);
      setReferralCode(response.data.referralCode);
      setReferralLink(`https://medai.health/r/${response.data.referralCode}`);
    } catch (err) {
      // Show error state - don't fabricate a successful confirmation
      setIntakeDetails({
        status: 'error',
        error: true,
        message: 'Unable to load intake details. Please check your confirmation email or contact support.'
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(referralLink);
    setCopySuccess(true);
  };

  const handleShare = (method) => {
    const shareText = `I just saved money on my prescription with MedAI - $49 flat-fee async Rx visits, no membership required! Use my code ${referralCode} for $15 off your first visit: ${referralLink}`;
    
    switch (method) {
      case 'email':
        window.location.href = `mailto:?subject=Save on prescriptions with MedAI&body=${encodeURIComponent(shareText)}`;
        break;
      case 'sms':
        window.location.href = `sms:?body=${encodeURIComponent(shareText)}`;
        break;
      case 'twitter':
        window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`, '_blank');
        break;
      case 'facebook':
        window.open(`https://www.facebook.com/sharer/sharer.php?quote=${encodeURIComponent(shareText)}`, '_blank');
        break;
      default:
        handleCopyLink();
    }
  };

  if (loading) {
    return (
      <Container maxWidth="md" sx={{ py: 8, textAlign: 'center' }}>
        <CircularProgress />
        <Typography sx={{ mt: 2 }}>Loading your confirmation...</Typography>
      </Container>
    );
  }

  if (intakeDetails?.error) {
    return (
      <Container maxWidth="md" sx={{ py: 8 }}>
        <Paper sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="h5" color="error" sx={{ mb: 2 }}>
            Unable to Load Confirmation
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            {intakeDetails.message}
          </Typography>
          <Button variant="contained" onClick={() => navigate('/home')}>
            Return to Home
          </Button>
        </Paper>
      </Container>
    );
  }

  return (
    <>
      <Helmet>
        <title>Visit Submitted | MedAI Florida</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      <Container maxWidth="md" sx={{ py: 4 }}>
        {/* Success Header */}
        <Paper sx={{ p: 4, mb: 4, textAlign: 'center', bgcolor: 'success.light' }}>
          <CheckCircle sx={{ fontSize: 60, color: 'success.main', mb: 2 }} />
          <Typography variant="h4" sx={{ fontWeight: 'bold', mb: 1 }}>
            Your Visit Has Been Submitted!
          </Typography>
          <Typography variant="body1" color="text.secondary">
            A licensed Florida clinician will review your request within 24 hours.
          </Typography>
          <Chip 
            label={`Confirmation #${intakeId || 'PENDING'}`} 
            sx={{ mt: 2 }}
          />
        </Paper>

        <Grid container spacing={4}>
          {/* What Happens Next */}
          <Grid item xs={12} md={6}>
            <Card>
              <CardContent>
                <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 2 }}>
                  What Happens Next
                </Typography>
                <List>
                  <ListItem>
                    <ListItemIcon>
                      <Schedule color="primary" />
                    </ListItemIcon>
                    <ListItemText 
                      primary="Clinician Review"
                      secondary="Your intake will be reviewed within 24 hours by a licensed FL provider."
                    />
                  </ListItem>
                  <ListItem>
                    <ListItemIcon>
                      <Email color="primary" />
                    </ListItemIcon>
                    <ListItemText 
                      primary="Email Notification"
                      secondary="You'll receive an email when your prescription is ready or if the clinician needs more information."
                    />
                  </ListItem>
                  <ListItem>
                    <ListItemIcon>
                      <LocalPharmacy color="primary" />
                    </ListItemIcon>
                    <ListItemText 
                      primary="Pharmacy Routing"
                      secondary="Once approved, your Rx will be sent directly to your chosen cash pharmacy."
                    />
                  </ListItem>
                </List>
                <Alert severity="info" sx={{ mt: 2 }}>
                  <strong>Check your email:</strong> We'll send updates to the email address you provided.
                </Alert>
              </CardContent>
            </Card>
          </Grid>

          {/* Referral Program */}
          <Grid item xs={12} md={6}>
            <Card sx={{ bgcolor: 'primary.main', color: 'white' }}>
              <CardContent>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                  <CardGiftcard sx={{ mr: 1 }} />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    Give $15, Get $15
                  </Typography>
                </Box>
                <Typography variant="body2" sx={{ mb: 3, opacity: 0.9 }}>
                  Share MedAI with friends and family. They get $15 off their first visit, 
                  and you get $15 credit when they complete theirs!
                </Typography>

                <Paper sx={{ p: 2, bgcolor: 'rgba(255,255,255,0.1)', mb: 2 }}>
                  <Typography variant="caption" sx={{ display: 'block', mb: 1 }}>
                    Your Referral Code
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 'bold', letterSpacing: 2 }}>
                    {referralCode}
                  </Typography>
                </Paper>

                <TextField
                  fullWidth
                  value={referralLink}
                  InputProps={{
                    readOnly: true,
                    endAdornment: (
                      <Button 
                        onClick={handleCopyLink}
                        sx={{ color: 'white', minWidth: 'auto' }}
                      >
                        <ContentCopy />
                      </Button>
                    ),
                    sx: { 
                      bgcolor: 'rgba(255,255,255,0.1)',
                      '& input': { color: 'white' }
                    }
                  }}
                  size="small"
                  sx={{ mb: 2 }}
                />

                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                  <Button
                    variant="contained"
                    color="secondary"
                    startIcon={<Email />}
                    onClick={() => handleShare('email')}
                    size="small"
                  >
                    Email
                  </Button>
                  <Button
                    variant="contained"
                    color="secondary"
                    startIcon={<Sms />}
                    onClick={() => handleShare('sms')}
                    size="small"
                  >
                    Text
                  </Button>
                  <Button
                    variant="outlined"
                    sx={{ color: 'white', borderColor: 'white' }}
                    startIcon={<ContentCopy />}
                    onClick={handleCopyLink}
                    size="small"
                  >
                    Copy Link
                  </Button>
                </Box>
              </CardContent>
            </Card>
          </Grid>

          {/* Optional: MedAI Pass Upsell */}
          <Grid item xs={12}>
            <Card variant="outlined">
              <CardContent>
                <Grid container spacing={3} alignItems="center">
                  <Grid item xs={12} md={8}>
                    <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>
                      Enhance Your Care with MedAI Pass
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      Get AI-powered lab interpretation, refill reminders, Apple Health sync, 
                      and caregiver sharing for just $9/month. Cancel anytime with 1-click.
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                      <Chip label="AI Lab Insights" size="small" />
                      <Chip label="Refill Reminders" size="small" />
                      <Chip label="Wearable Sync" size="small" />
                      <Chip label="Caregiver Sharing" size="small" />
                    </Box>
                  </Grid>
                  <Grid item xs={12} md={4} sx={{ textAlign: { md: 'right' } }}>
                    <Button
                      variant="outlined"
                      endIcon={<ArrowForward />}
                      onClick={() => navigate('/medai-pass')}
                    >
                      Learn More - $9/mo
                    </Button>
                  </Grid>
                </Grid>
              </CardContent>
            </Card>
          </Grid>

          {/* Return Home */}
          <Grid item xs={12} sx={{ textAlign: 'center' }}>
            <Button
              variant="text"
              onClick={() => navigate('/home')}
            >
              Return to Home
            </Button>
          </Grid>
        </Grid>

        <Snackbar
          open={copySuccess}
          autoHideDuration={3000}
          onClose={() => setCopySuccess(false)}
          message="Referral link copied to clipboard!"
        />
      </Container>
    </>
  );
};

export default IntakeConfirmation;
