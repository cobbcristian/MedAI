import React, { useState, useEffect } from 'react';
import {
  Container,
  Typography,
  Box,
  Button,
  Paper,
  Alert,
  CircularProgress
} from '@mui/material';
import {
  CardGiftcard,
  ArrowForward
} from '@mui/icons-material';
import { useParams, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import api from '../../services/api';

const ReferralPage = () => {
  const { referralCode } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [valid, setValid] = useState(false);
  const [referrerName, setReferrerName] = useState('');

  useEffect(() => {
    validateReferralCode();
  }, [referralCode]);

  const validateReferralCode = async () => {
    try {
      const response = await api.get(`/api/referrals/validate/${referralCode}`);
      setValid(response.data.valid);
      setReferrerName(response.data.referrerName || 'A friend');
    } catch (err) {
      // Network error or endpoint unavailable - mark as invalid, don't assume valid
      setValid(false);
      setReferrerName('');
    } finally {
      setLoading(false);
    }
  };

  const handleStartVisit = () => {
    localStorage.setItem('medai_referral_code', referralCode);
    navigate('/intake');
  };

  if (loading) {
    return (
      <Container maxWidth="sm" sx={{ py: 8, textAlign: 'center' }}>
        <CircularProgress />
        <Typography sx={{ mt: 2 }}>Validating your referral code...</Typography>
      </Container>
    );
  }

  return (
    <>
      <Helmet>
        <title>You've Been Referred! $15 Off | MedAI Florida</title>
        <meta name="description" content="A friend referred you to MedAI! Get $15 off your first async Rx visit. $49 flat-fee visits, no membership required." />
        <meta name="robots" content="noindex" />
      </Helmet>

      <Box 
        sx={{ 
          minHeight: '100vh', 
          bgcolor: 'primary.main', 
          display: 'flex', 
          alignItems: 'center',
          py: 4
        }}
      >
        <Container maxWidth="sm">
          <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 3 }}>
            <Box 
              sx={{ 
                width: 80, 
                height: 80, 
                borderRadius: '50%', 
                bgcolor: 'secondary.light',
                color: 'secondary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                mx: 'auto',
                mb: 3
              }}
            >
              <CardGiftcard sx={{ fontSize: 40 }} />
            </Box>

            <Typography variant="h4" sx={{ fontWeight: 'bold', mb: 1 }}>
              You've Been Referred!
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
              {referrerName} wants you to save on prescriptions with MedAI
            </Typography>

            {valid ? (
              <>
                <Alert severity="success" sx={{ mb: 3, textAlign: 'left' }}>
                  <strong>$15 OFF your first visit!</strong> Your referral code <strong>{referralCode}</strong> has been applied.
                </Alert>

                <Box sx={{ bgcolor: 'grey.50', p: 3, borderRadius: 2, mb: 3 }}>
                  <Typography variant="h3" sx={{ fontWeight: 'bold', color: 'primary.main' }}>
                    $34
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    <s>$49</s> first visit with referral discount
                  </Typography>
                </Box>

                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                  Flat-fee async Rx visits with no membership required. 
                  Your prescription is routed to ultra-low-cost cash pharmacies like 
                  Cost Plus Drugs and Amazon Pharmacy.
                </Typography>

                <Button
                  variant="contained"
                  color="primary"
                  size="large"
                  fullWidth
                  onClick={handleStartVisit}
                  endIcon={<ArrowForward />}
                  sx={{ fontWeight: 'bold', py: 1.5 }}
                >
                  Start Your $34 Visit
                </Button>

                <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
                  After your visit, share your own code and earn $15 credit when friends sign up!
                </Typography>
              </>
            ) : (
              <>
                <Alert severity="warning" sx={{ mb: 3, textAlign: 'left' }}>
                  This referral code is no longer valid or has already been used.
                </Alert>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                  You can still start a visit at our standard $49 flat rate - 
                  no membership required!
                </Typography>
                <Button
                  variant="contained"
                  color="primary"
                  size="large"
                  fullWidth
                  onClick={() => navigate('/intake')}
                  endIcon={<ArrowForward />}
                >
                  Start Your $49 Visit
                </Button>
              </>
            )}
          </Paper>
        </Container>
      </Box>
    </>
  );
};

export default ReferralPage;
