import React, { useState } from 'react';
import {
  Box,
  Container,
  Paper,
  TextField,
  Button,
  Typography,
  Avatar,
  Grid,
  Card,
  CardContent,
  Alert,
  InputAdornment,
  IconButton,
  Divider,
  Chip,
  CardActionArea
} from '@mui/material';
import {
  Visibility,
  VisibilityOff,
  Email,
  Lock,
  HealthAndSafety,
  LocalHospital,
  Science,
  Security,
  TrendingUp,
  People,
  Person,
  AdminPanelSettings
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const LoginPage = () => {
  const [selectedRole, setSelectedRole] = useState('');
  const [showRoleSelection, setShowRoleSelection] = useState(true);
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleRoleSelect = (role) => {
    setSelectedRole(role);
    setShowRoleSelection(false);
    
    // Prefill demo credentials in development builds only
    if (process.env.NODE_ENV === 'production') return;
    switch (role) {
      case 'patient':
        setFormData({ email: 'patient@medai.com', password: 'demo123' });
        break;
      case 'doctor':
        setFormData({ email: 'doctor@medai.com', password: 'demo123' });
        break;
      case 'admin':
        setFormData({ email: 'admin@medai.com', password: 'demo123' });
        break;
      default:
        break;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (!formData.email || !formData.password) {
      setError('Please enter email and password');
      setLoading(false);
      return;
    }

    try {
      const result = await login({ email: formData.email, password: formData.password });
      if (result.success) {
        const role = (result.user && result.user.role) || selectedRole;
        switch (role) {
          case 'patient':
            navigate('/patient-dashboard');
            break;
          case 'doctor':
            navigate('/provider-dashboard');
            break;
          case 'admin':
            navigate('/dashboard');
            break;
          default:
            navigate('/dashboard');
        }
      } else {
        setError(result.error || 'Login failed. Please try again.');
      }
    } catch (err) {
      setError('Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleBackToRoles = () => {
    setShowRoleSelection(true);
    setSelectedRole('');
    setFormData({ email: '', password: '' });
    setError('');
  };

  const features = [
    {
      icon: <HealthAndSafety color="primary" />,
      title: 'Diagnostics & bloodwork',
      description: 'Longitudinal biomarkers with clinician-reviewed results'
    },
    {
      icon: <LocalHospital color="secondary" />,
      title: 'Personalized treatments',
      description: 'Men’s & women’s care, weight programs, and telemedicine'
    },
    {
      icon: <Science color="success" />,
      title: 'Imaging & longevity',
      description: 'Scan coordination and wearable-informed health trends'
    },
    {
      icon: <Security color="info" />,
      title: 'Privacy-minded',
      description: 'HIPAA-aware architecture for your health data'
    }
  ];

  const roleOptions = [
    {
      role: 'patient',
      title: 'Member login',
      description: 'Health hub, bloodwork, treatments, and AI insights',
      icon: <Person sx={{ fontSize: 48 }} />,
      color: 'primary'
    },
    {
      role: 'doctor',
      title: 'Clinician login',
      description: 'Review results, consult members, and manage care',
      icon: <LocalHospital sx={{ fontSize: 48 }} />,
      color: 'secondary'
    },
    {
      role: 'admin',
      title: 'Admin login',
      description: 'Memberships, operations, and platform analytics',
      icon: <AdminPanelSettings sx={{ fontSize: 48 }} />,
      color: 'success'
    }
  ];

  return (
    <Box
      sx={{
        minHeight: '100vh',
        background: 'linear-gradient(160deg, #0F1C1A 0%, #0F3D38 55%, #1A5C54 100%)',
        display: 'flex',
        alignItems: 'center',
        py: 4
      }}
    >
      <Container maxWidth="lg">
        {showRoleSelection ? (
          // Role Selection Screen
          <Box sx={{ textAlign: 'center' }}>
            <Box sx={{ color: 'white', mb: 6 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', mb: 3 }}>
                <HealthAndSafety sx={{ fontSize: 64, mr: 2 }} />
                <Typography variant="h2" component="h1" sx={{ fontFamily: '"Instrument Serif", Georgia, serif', fontWeight: 400 }}>
                  MedAI
                </Typography>
              </Box>
              <Typography variant="h4" sx={{ mb: 2, opacity: 0.9, fontFamily: '"Instrument Serif", Georgia, serif' }}>
                Know more. Live better. Stay ahead.
              </Typography>
              <Typography variant="h6" sx={{ opacity: 0.8, mb: 4 }}>
                Sign in to your personal health platform
              </Typography>
            </Box>

            <Grid container spacing={4} justifyContent="center">
              {roleOptions.map((option) => (
                <Grid item xs={12} sm={6} md={4} key={option.role}>
                  <Card 
                    sx={{ 
                      height: '100%',
                      background: 'rgba(255, 255, 255, 0.95)',
                      backdropFilter: 'blur(20px)',
                      border: '1px solid rgba(255, 255, 255, 0.3)',
                      borderRadius: 3,
                      transition: 'all 0.3s ease',
                      '&:hover': {
                        transform: 'translateY(-8px)',
                        boxShadow: '0 20px 40px rgba(0,0,0,0.2)'
                      }
                    }}
                  >
                    <CardActionArea onClick={() => handleRoleSelect(option.role)} sx={{ p: 4, height: '100%' }}>
                      <CardContent sx={{ textAlign: 'center', p: 0 }}>
                        <Avatar
                          sx={{
                            width: 80,
                            height: 80,
                            mx: 'auto',
                            mb: 3,
                            bgcolor: `${option.color}.main`,
                          }}
                        >
                          {option.icon}
                        </Avatar>
                        <Typography variant="h5" component="h3" gutterBottom sx={{ fontWeight: 'bold' }}>
                          {option.title}
                        </Typography>
                        <Typography variant="body1" color="text.secondary" sx={{ lineHeight: 1.6 }}>
                          {option.description}
                        </Typography>
                      </CardContent>
                    </CardActionArea>
                  </Card>
                </Grid>
              ))}
            </Grid>
          </Box>
        ) : (
          // Login Form Screen
          <Grid container spacing={4} alignItems="center">
            {/* Left Side - Features */}
            <Grid item xs={12} md={6}>
            <Box sx={{ color: 'white', mb: 4 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
                <HealthAndSafety sx={{ fontSize: 48, mr: 2 }} />
                <Typography variant="h3" component="h1" sx={{ fontWeight: 'bold' }}>
                  MedAI
                </Typography>
              </Box>
              <Typography variant="h5" sx={{ mb: 2, opacity: 0.9 }}>
                AI-Powered Healthcare Platform
              </Typography>
              <Typography variant="body1" sx={{ opacity: 0.8, mb: 4 }}>
                Experience the future of healthcare with our advanced AI-driven telemedicine platform. 
                Get instant symptom analysis, virtual consultations, and comprehensive medical care.
              </Typography>
              
              <Box sx={{ display: 'flex', gap: 1, mb: 3 }}>
                <Chip label="AI-Powered" color="primary" variant="filled" />
                <Chip label="HIPAA Compliant" color="secondary" variant="filled" />
                <Chip label="24/7 Available" color="success" variant="filled" />
              </Box>
            </Box>

            <Grid container spacing={2}>
              {features.map((feature, index) => (
                <Grid item xs={12} sm={6} key={index}>
                  <Card sx={{ 
                    bgcolor: 'rgba(255, 255, 255, 0.1)', 
                    backdropFilter: 'blur(10px)',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    color: 'white'
                  }}>
                    <CardContent>
                      <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                        {feature.icon}
                        <Typography variant="h6" sx={{ ml: 1, fontWeight: 'bold' }}>
                          {feature.title}
                        </Typography>
                      </Box>
                      <Typography variant="body2" sx={{ opacity: 0.9 }}>
                        {feature.description}
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          </Grid>

          {/* Right Side - Login Form */}
          <Grid item xs={12} md={6}>
            <Paper
              elevation={24}
              sx={{
                p: 4,
                borderRadius: 3,
                background: 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(20px)',
                border: '1px solid rgba(255, 255, 255, 0.3)'
              }}
            >
              <Box sx={{ textAlign: 'center', mb: 4 }}>
                <Avatar
                  sx={{
                    width: 80,
                    height: 80,
                    mx: 'auto',
                    mb: 2,
                    bgcolor: selectedRole === 'patient' ? 'primary.main' : 
                             selectedRole === 'doctor' ? 'secondary.main' : 'success.main',
                    fontSize: 32
                  }}
                >
                  {selectedRole === 'patient' ? <Person /> : 
                   selectedRole === 'doctor' ? <LocalHospital /> : <AdminPanelSettings />}
                </Avatar>
                <Typography variant="h4" component="h2" gutterBottom sx={{ fontWeight: 'bold' }}>
                  {selectedRole === 'patient' ? 'Patient Login' : 
                   selectedRole === 'doctor' ? 'Doctor Login' : 'Admin Login'}
                </Typography>
                <Typography variant="body1" color="text.secondary">
                  Sign in to access your {selectedRole} dashboard
                </Typography>
                <Button 
                  onClick={handleBackToRoles} 
                  sx={{ mt: 2 }} 
                  variant="text" 
                  size="small"
                >
                  ← Back to role selection
                </Button>
              </Box>

              {error && (
                <Alert severity="error" sx={{ mb: 3 }}>
                  {error}
                </Alert>
              )}

              <Box component="form" onSubmit={handleSubmit}>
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
                  sx={{ mb: 2 }}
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
                        <IconButton
                          onClick={() => setShowPassword(!showPassword)}
                          edge="end"
                        >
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
                  sx={{
                    py: 1.5,
                    fontSize: '1.1rem',
                    fontWeight: 'bold',
                    borderRadius: 2,
                    background: 'linear-gradient(45deg, #667eea 30%, #764ba2 90%)',
                    '&:hover': {
                      background: 'linear-gradient(45deg, #5a6fd8 30%, #6a4190 90%)',
                    }
                  }}
                >
                  {loading ? 'Signing In...' : 'Sign In'}
                </Button>

                {/* Demo credentials are shown in development builds only */}
                {process.env.NODE_ENV !== 'production' && (
                <>
                <Divider sx={{ my: 3 }}>
                  <Typography variant="body2" color="text.secondary">
                    Demo Credentials
                  </Typography>
                </Divider>

                <Box sx={{ textAlign: 'center' }}>
                  <Typography variant="body2" color="text.secondary" gutterBottom>
                    Try these demo credentials:
                  </Typography>
                  <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, flexWrap: 'wrap' }}>
                    <Chip 
                      label="doctor@medai.com" 
                      onClick={() => setFormData({ email: 'doctor@medai.com', password: 'password' })}
                      clickable
                      color="primary"
                      variant="outlined"
                    />
                    <Chip 
                      label="patient@medai.com" 
                      onClick={() => setFormData({ email: 'patient@medai.com', password: 'password' })}
                      clickable
                      color="secondary"
                      variant="outlined"
                    />
                  </Box>
                </Box>
                </>
                )}
              </Box>
            </Paper>
          </Grid>
        </Grid>
        )}
      </Container>
    </Box>
  );
};

export default LoginPage;
