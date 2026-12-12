import React, { useEffect, useState } from 'react';
import {
  AppBar,
  Box,
  Button,
  Container,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { Menu as MenuIcon, Close } from '@mui/icons-material';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { BRAND, SERVICES } from '../../data/memberships';
import { useAuth } from '../../context/AuthContext';

const NAV = [
  { label: 'Diagnostics', path: '/services/diagnostics' },
  { label: 'Imaging', path: '/services/imaging' },
  { label: 'Men', path: '/services/men' },
  { label: 'Women', path: '/services/women' },
  { label: 'Longevity', path: '/services/longevity' },
  { label: 'Memberships', path: '/memberships' },
];

const ConsumerLayout = ({ children }) => {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user, loading } = useAuth();
  const isHome = location.pathname === '/';

  useEffect(() => {
    window.scrollTo(0, 0);
    try {
      if (window.ReactNativeWebView?.postMessage) {
        window.ReactNativeWebView.postMessage(
          JSON.stringify({ type: 'NAVIGATE', path: location.pathname || '/' }),
        );
      }
    } catch (e) {
      // ignore outside native WebView
    }
  }, [location.pathname]);

  const nativePremier =
    typeof window !== 'undefined' &&
    (Boolean(window.__MEDAI_NATIVE__) ||
      new URLSearchParams(window.location.search).get('native') === '1' ||
      Boolean(window.localStorage.getItem('medaiNativeUser')) ||
      window.localStorage.getItem('medaiMembershipTier') === 'premier');
  const signedIn = isAuthenticated || nativePremier;
  const onPremier =
    nativePremier || String(user?.membershipTier || '').toLowerCase() === 'premier';
  const memberLabel = signedIn
    ? `${user?.name ? user.name.split(' ')[0] : 'Member'}${onPremier ? ' · Premier' : ''}`
    : '';

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: isHome ? 'transparent' : 'rgba(244, 247, 246, 0.92)',
          color: isHome ? '#F4F7F6' : 'text.primary',
          backdropFilter: isHome ? 'none' : 'blur(12px)',
          borderBottom: isHome ? 'none' : '1px solid',
          borderColor: 'divider',
          backgroundImage: isHome
            ? 'linear-gradient(180deg, rgba(15,28,26,0.55) 0%, rgba(15,28,26,0) 100%)'
            : 'none',
        }}
      >
        <Toolbar sx={{ gap: 1, py: 1 }}>
          <Typography
            component={RouterLink}
            to="/"
            variant="h5"
            sx={{
              fontFamily: '"Instrument Serif", Georgia, serif',
              color: 'inherit',
              textDecoration: 'none',
              flexGrow: isMobile ? 1 : 0,
              mr: 3,
              letterSpacing: '-0.02em',
            }}
          >
            {BRAND.name}
          </Typography>

          {!isMobile && (
            <Box sx={{ display: 'flex', gap: 0.5, flexGrow: 1 }}>
              {NAV.map((item) => (
                <Button
                  key={item.path}
                  component={RouterLink}
                  to={item.path}
                  color="inherit"
                  sx={{
                    opacity: location.pathname === item.path ? 1 : 0.82,
                    fontWeight: location.pathname === item.path ? 700 : 500,
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </Box>
          )}

          {!isMobile && (
            <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              {signedIn ? (
                <Button color="inherit" onClick={() => navigate('/memberships')}>
                  {loading && !memberLabel ? 'Member' : memberLabel}
                </Button>
              ) : (
                <Button color="inherit" onClick={() => navigate('/login')}>
                  Sign in
                </Button>
              )}
              {!signedIn && (
              <Button
                variant="contained"
                onClick={() => navigate('/memberships')}
                sx={{
                  bgcolor: isHome ? '#F4F7F6' : 'primary.main',
                  color: isHome ? '#0F1C1A' : 'primary.contrastText',
                  '&:hover': {
                    bgcolor: isHome ? '#FFFFFF' : 'primary.dark',
                  },
                }}
              >
                Get started
              </Button>
              )}
            </Box>
          )}

          {isMobile && (
            <IconButton color="inherit" onClick={() => setOpen(true)} aria-label="Open menu">
              <MenuIcon />
            </IconButton>
          )}
        </Toolbar>
      </AppBar>

      <Drawer anchor="right" open={open} onClose={() => setOpen(false)}>
        <Box sx={{ width: 280, p: 2 }} role="presentation">
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
            <Typography variant="h6" sx={{ fontFamily: '"Instrument Serif", Georgia, serif' }}>
              {BRAND.name}
            </Typography>
            <IconButton onClick={() => setOpen(false)}>
              <Close />
            </IconButton>
          </Box>
          <List>
            {NAV.map((item) => (
              <ListItemButton
                key={item.path}
                selected={location.pathname === item.path}
                onClick={() => {
                  setOpen(false);
                  navigate(item.path);
                }}
              >
                <ListItemText primary={item.label} />
              </ListItemButton>
            ))}
            {signedIn ? (
              <ListItemButton
                onClick={() => {
                  setOpen(false);
                  navigate('/memberships');
                }}
              >
                <ListItemText primary={memberLabel || 'MedAI Premier'} secondary="Your plan" />
              </ListItemButton>
            ) : (
              <ListItemButton
                onClick={() => {
                  setOpen(false);
                  navigate('/login');
                }}
              >
                <ListItemText primary="Sign in" />
              </ListItemButton>
            )}
          </List>
          {!signedIn && (
          <Button fullWidth variant="contained" sx={{ mt: 2 }} onClick={() => { setOpen(false); navigate('/memberships'); }}>
            Get started
          </Button>
          )}
        </Box>
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1 }}>
        {children}
      </Box>

      <Box
        component="footer"
        sx={{
          borderTop: '1px solid',
          borderColor: 'divider',
          py: 6,
          bgcolor: '#0F1C1A',
          color: '#F4F7F6',
        }}
      >
        <Container maxWidth="lg">
          <Typography variant="h4" sx={{ mb: 1, color: 'inherit' }}>
            {BRAND.name}
          </Typography>
          <Typography sx={{ opacity: 0.75, mb: 3, maxWidth: 480 }}>
            {BRAND.tagline} {BRAND.subtitle}
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mb: 3 }}>
            {SERVICES.map((s) => (
              <Button
                key={s.id}
                onClick={() => {
                  navigate(s.path);
                  window.scrollTo(0, 0);
                }}
                sx={{ color: '#A8C5BF' }}
              >
                {s.title.replace('MedAI ', '')}
              </Button>
            ))}
            <Button
              onClick={() => {
                navigate('/memberships');
                window.scrollTo(0, 0);
              }}
              sx={{ color: '#A8C5BF' }}
            >
              Memberships
            </Button>
            <Button
              onClick={() => {
                navigate('/privacy');
                window.scrollTo(0, 0);
              }}
              sx={{ color: '#A8C5BF' }}
            >
              Privacy notice
            </Button>
            <Button
              onClick={() => {
                navigate('/terms');
                window.scrollTo(0, 0);
              }}
              sx={{ color: '#A8C5BF' }}
            >
              Terms
            </Button>
            {!signedIn && (
              <Button
                onClick={() => {
                  navigate('/login');
                  window.scrollTo(0, 0);
                }}
                sx={{ color: '#A8C5BF' }}
              >
                Member sign in
              </Button>
            )}
          </Box>
          <Typography variant="caption" sx={{ opacity: 0.65, display: 'block', maxWidth: 680 }}>
            MedAI is a preventive-health technology platform launching first in Florida. Clinical services are provided by independent licensed healthcare professionals.
            Information in MedAI is educational and is not medical advice, diagnosis, or treatment. For medical emergencies, call 911.
          </Typography>
        </Container>
      </Box>
    </Box>
  );
};

export default ConsumerLayout;
