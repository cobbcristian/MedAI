import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  Paper,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import {
  Email,
  HealthAndSafety,
  Lock,
  Person,
  Science,
  Security,
  TrendingUp,
  Visibility,
  VisibilityOff,
} from '@mui/icons-material';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { caregiver } from '../../services/caregiverApi';
import { getApiErrorMessage } from '../../services/api';

const LoginPage = () => {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [formData, setFormData] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeSeverity, setNoticeSeverity] = useState('success');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { login, register, verifyEmail, user, isAuthenticated, loading: authLoading } = useAuth();
  const verifyAttempt = useRef(null);

  const completeEmailVerification = (token) => {
    if (!verifyAttempt.current || verifyAttempt.current.token !== token) {
      const attempt = verifyEmail(token).then((result) => {
        if ((!result.success || result.stale) && verifyAttempt.current?.promise === attempt) {
          verifyAttempt.current = null;
        }
        return result;
      });
      verifyAttempt.current = { token, promise: attempt };
    }
    return verifyAttempt.current.promise;
  };

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('verify');
    if (!token || authLoading) return;
    if (!isAuthenticated) {
      setNoticeSeverity('info');
      setNotice('Sign in with this account’s password, then open the verification link again.');
      return;
    }
    completeEmailVerification(token).then((result) => {
      if (result.success && !result.stale) {
        setNoticeSeverity('success');
        setNotice('Email verified. You can accept a family caregiver invite after signing in.');
      } else if (!result.success) {
        setError(result.error || 'Verification link is invalid or expired.');
      }
    });
  }, [authLoading, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const openedFromApp =
      Boolean(window.__MEDAI_NATIVE__) ||
      new URLSearchParams(window.location.search).get('native') === '1' ||
      Boolean(localStorage.getItem('medaiNativeUser'));
    if (openedFromApp) {
      navigate('/patient-dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (!formData.email.trim() || !formData.password) {
      setError('Please enter your email address and password.');
      setLoading(false);
      return;
    }

    if (mode === 'register' && formData.name.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      setLoading(false);
      return;
    }

    if (mode === 'register' && formData.password.length < 6) {
      setError('Password must be at least 6 characters.');
      setLoading(false);
      return;
    }

    try {
      const result =
        mode === 'register'
          ? await register({
              name: formData.name.trim(),
              email: formData.email.trim(),
              password: formData.password,
            })
          : await login({
              email: formData.email.trim(),
              password: formData.password,
            });

      if (result.success) {
        const verifyToken = new URLSearchParams(window.location.search).get('verify');
        if (verifyToken) {
          const verified = await completeEmailVerification(verifyToken);
          if (!verified.success || verified.stale) {
            setNoticeSeverity('warning');
            setNotice('Signed in. This verification link is invalid, expired, or belongs to a different account.');
            setLoading(false);
            return;
          }
        }
        const role = (result.user && result.user.role) || 'patient';
        if (role === 'doctor') {
          navigate('/provider-dashboard');
        } else if (role === 'admin') {
          navigate('/dashboard');
        } else {
          navigate('/patient-dashboard');
        }
      } else {
        setError(result.error || 'Authentication failed. Please try again.');
      }
    } catch (err) {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const highlights = [
    {
      icon: <Science color="primary" />,
      title: 'Preventive bloodwork',
      description: 'Follow biomarker summaries and educational reference ranges over time.',
    },
    {
      icon: <TrendingUp color="secondary" />,
      title: 'Wearable trends',
      description: 'Connect Apple Health steps, heart rate, and sleep into one clear overview.',
    },
    {
      icon: <HealthAndSafety color="success" />,
      title: 'Florida launch',
      description: 'Starting in Florida with licensed clinician review via independent care partners.',
    },
    {
      icon: <Security color="info" />,
      title: 'Privacy & control',
      description: 'Encrypted sessions and full in-app account deletion whenever you choose.',
    },
  ];

  return (
    <Box
      sx={{
        minHeight: '100vh',
        background: 'linear-gradient(160deg, #0F1C1A 0%, #0F3D38 55%, #1A5C54 100%)',
        display: 'flex',
        alignItems: 'center',
        py: 4,
      }}
    >
      <Container maxWidth="lg">
        <Grid container spacing={4} alignItems="center">
          <Grid item xs={12} md={6}>
            <Box sx={{ color: 'white', mb: 4 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <HealthAndSafety sx={{ fontSize: 44, mr: 1.5 }} />
                <Typography
                  variant="h3"
                  component="h1"
                  sx={{ fontFamily: '"Instrument Serif", Georgia, serif', fontWeight: 400 }}
                >
                  MedAI
                </Typography>
              </Box>
              <Typography variant="h5" sx={{ mb: 1.5, opacity: 0.95 }}>
                Know more. Live better. Stay ahead.
              </Typography>
              <Typography variant="body1" sx={{ opacity: 0.82, mb: 3 }}>
                A preventive-health membership platform launching first in Florida. Track labs,
                connect Apple Health metrics, and prepare informed questions for your clinician.
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
                <Chip label="Florida First" color="primary" variant="filled" />
                <Chip label="Educational Tracking" color="secondary" variant="filled" />
                <Chip label="Clinician-Reviewed Labs" color="success" variant="filled" />
              </Box>
            </Box>

            <Grid container spacing={2}>
              {highlights.map((item) => (
                <Grid item xs={12} sm={6} key={item.title}>
                  <Card
                    sx={{
                      bgcolor: 'rgba(255, 255, 255, 0.1)',
                      backdropFilter: 'blur(10px)',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      color: 'white',
                      height: '100%',
                    }}
                  >
                    <CardContent>
                      <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                        {item.icon}
                        <Typography variant="subtitle1" sx={{ ml: 1, fontWeight: 600 }}>
                          {item.title}
                        </Typography>
                      </Box>
                      <Typography variant="body2" sx={{ opacity: 0.88 }}>
                        {item.description}
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          </Grid>

          <Grid item xs={12} md={6}>
            <Paper
              elevation={24}
              sx={{
                p: 4,
                borderRadius: 3,
                background: 'rgba(255, 255, 255, 0.97)',
              }}
            >
              <Box sx={{ textAlign: 'center', mb: 3 }}>
                <Avatar
                  sx={{
                    width: 64,
                    height: 64,
                    mx: 'auto',
                    mb: 1.5,
                    bgcolor: 'primary.main',
                  }}
                >
                  <Person />
                </Avatar>
                <Typography variant="h4" component="h2" sx={{ fontFamily: '"Instrument Serif", Georgia, serif' }}>
                  {mode === 'login' ? 'Member Sign In' : 'Create MedAI Account'}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Access your Health Hub, lab alerts, and wellness overview
                </Typography>
              </Box>

              {notice && <Alert severity={noticeSeverity} sx={{ mb: 2 }}>{notice}</Alert>}
              {isAuthenticated && noticeSeverity === 'warning' && (
                <Button
                  fullWidth
                  variant="outlined"
                  sx={{ mb: 2 }}
                  onClick={() => {
                    const role = (user && user.role) || 'patient';
                    if (role === 'doctor') {
                      navigate('/provider-dashboard');
                    } else if (role === 'admin') {
                      navigate('/dashboard');
                    } else {
                      navigate('/patient-dashboard');
                    }
                  }}
                >
                  Continue to dashboard
                </Button>
              )}

              <Tabs
                value={mode}
                onChange={(_, v) => {
                  setMode(v);
                  setError('');
                }}
                variant="fullWidth"
                sx={{ mb: 2.5 }}
              >
                <Tab value="login" label="Sign In" />
                <Tab value="register" label="Create Account" />
              </Tabs>

              {error && (
                <Alert severity="error" sx={{ mb: 2.5 }}>
                  {error}
                </Alert>
              )}

              <Box component="form" onSubmit={handleSubmit}>
                {mode === 'register' && (
                  <TextField
                    fullWidth
                    label="Full Name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    margin="normal"
                    required
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <Person color="action" />
                        </InputAdornment>
                      ),
                    }}
                  />
                )}

                <TextField
                  fullWidth
                  label="Email Address"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
                  margin="normal"
                  required
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Email color="action" />
                      </InputAdornment>
                    ),
                  }}
                />

                <TextField
                  fullWidth
                  label="Password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={formData.password}
                  onChange={handleChange}
                  margin="normal"
                  required
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <Lock color="action" />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton onClick={() => setShowPassword(!showPassword)} edge="end">
                          {showPassword ? <VisibilityOff /> : <Visibility />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                  sx={{ mb: 3 }}
                />

                <Button
                  type="submit"
                  fullWidth
                  variant="contained"
                  size="large"
                  disabled={loading}
                  sx={{ py: 1.4, fontWeight: 600, borderRadius: 2 }}
                >
                  {loading
                    ? 'Please wait…'
                    : mode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
                </Button>

                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2, textAlign: 'center' }}>
                  MedAI is a technology platform for wellness tracking and educational preparation. It does not provide medical diagnosis or emergency care (call 911 in an emergency). See our{' '}
                  <RouterLink to="/privacy">Privacy Notice</RouterLink> and{' '}
                  <RouterLink to="/terms">Terms</RouterLink>.
                </Typography>

                {process.env.NODE_ENV !== 'production' && (
                  <>
                    <Divider sx={{ my: 2.5 }}>
                      <Typography variant="caption" color="text.secondary">
                        Dev Credentials (non-production only)
                      </Typography>
                    </Divider>
                    <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Chip
                        label="patient@medai.com"
                        onClick={() => {
                          setMode('login');
                          setFormData({ name: '', email: 'patient@medai.com', password: 'demo123' });
                        }}
                        clickable
                        variant="outlined"
                      />
                      <Chip
                        label="doctor@medai.com"
                        onClick={() => {
                          setMode('login');
                          setFormData({ name: '', email: 'doctor@medai.com', password: 'demo123' });
                        }}
                        clickable
                        variant="outlined"
                      />
                    </Box>
                  </>
                )}
              </Box>
            </Paper>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
};

export default LoginPage;
