import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Grid,
  Typography,
} from '@mui/material';
import { CardGiftcard } from '@mui/icons-material';
import { useNavigate, useParams } from 'react-router-dom';
import { ASYNC_RX_PRICING } from '../../data/memberships';
import api from '../../services/api';

const REFERRAL_STORAGE_KEY = 'medai_referral_code';

const ReferralLandingPage = () => {
  const { referralCode } = useParams();
  const navigate = useNavigate();
  const [validation, setValidation] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const validateCode = async () => {
      if (!referralCode) {
        sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
        setValidation({ valid: false, reason: 'no_code' });
        setLoading(false);
        return;
      }

      try {
        const { data } = await api.get(`/api/referrals/validate/${referralCode}`);
        setValidation(data);
        if (data.valid) {
          sessionStorage.setItem(REFERRAL_STORAGE_KEY, referralCode.toUpperCase());
        } else {
          sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
        }
      } catch (e) {
        sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
        setValidation({ valid: false, reason: 'error' });
      } finally {
        setLoading(false);
      }
    };

    validateCode();
  }, [referralCode]);

  if (loading) {
    return (
      <Container maxWidth="md" sx={{ py: 8, textAlign: 'center' }}>
        <Typography>Validating referral code...</Typography>
      </Container>
    );
  }

  return (
    <Container maxWidth="md" sx={{ py: { xs: 4, md: 8 } }}>
      <Box sx={{ textAlign: 'center', mb: 6 }}>
        <CardGiftcard sx={{ fontSize: 64, color: 'primary.main', mb: 2 }} />
        <Typography variant="h3" sx={{ mb: 2 }}>
          {validation?.valid ? "You've Been Referred!" : 'Welcome to MedAI'}
        </Typography>

        {validation?.valid ? (
          <>
            <Alert severity="success" sx={{ mb: 3, maxWidth: 500, mx: 'auto' }}>
              <Typography variant="body1">
                <strong>{validation.discount_display}</strong> will be applied to your first async Rx visit!
              </Typography>
            </Alert>
            <Typography color="text.secondary" sx={{ mb: 4, maxWidth: 500, mx: 'auto' }}>
              Your friend shared their MedAI referral code with you. Start any async Rx visit below
              and the discount will be automatically applied.
            </Typography>
          </>
        ) : (
          <>
            <Alert severity="warning" sx={{ mb: 3, maxWidth: 500, mx: 'auto' }}>
              {validation?.reason === 'not_found'
                ? 'This referral code is not valid. You can still start a visit at regular pricing.'
                : 'Could not validate referral code. You can still start a visit at regular pricing.'}
            </Alert>
          </>
        )}
      </Box>

      <Typography variant="h4" sx={{ mb: 3, textAlign: 'center' }}>
        Start an Async Rx Visit
      </Typography>

      <Grid container spacing={3}>
        {Object.values(ASYNC_RX_PRICING).map((item) => {
          const discountedPrice = validation?.valid
            ? Math.max(0, item.priceCents - (validation.discount_cents || 1500))
            : item.priceCents;

          return (
            <Grid item xs={12} sm={6} md={4} key={item.id}>
              <Card
                sx={{
                  height: '100%',
                  cursor: 'pointer',
                  transition: 'transform 0.2s',
                  '&:hover': { transform: 'translateY(-4px)', boxShadow: 6 },
                  border: item.id === 'glp1' ? '2px solid' : '1px solid',
                  borderColor: item.id === 'glp1' ? 'primary.main' : 'divider',
                }}
                onClick={() => navigate(`/intake/${item.id === 'hair_loss' ? 'hair' : item.id}`)}
              >
                <CardContent>
                  <Typography variant="overline" color="secondary.main">
                    {item.id === 'refill' ? 'Maintenance' : 'Async Visit'}
                  </Typography>
                  <Typography variant="h6" sx={{ mb: 1 }}>
                    {item.name}
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, mb: 2 }}>
                    {validation?.valid && (
                      <Typography
                        sx={{
                          textDecoration: 'line-through',
                          opacity: 0.5,
                          fontSize: '1.2rem',
                        }}
                      >
                        ${item.price}
                      </Typography>
                    )}
                    <Typography
                      sx={{
                        fontFamily: '"Instrument Serif", Georgia, serif',
                        fontSize: '2rem',
                        lineHeight: 1,
                        color: 'primary.main',
                      }}
                    >
                      ${(discountedPrice / 100).toFixed(0)}
                    </Typography>
                  </Box>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    {item.description}
                  </Typography>
                  <Button variant="outlined" fullWidth>
                    Start Visit →
                  </Button>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <Box sx={{ mt: 6, textAlign: 'center' }}>
        <Button variant="text" onClick={() => navigate('/')}>
          Return to Home
        </Button>
      </Box>
    </Container>
  );
};

export default ReferralLandingPage;
