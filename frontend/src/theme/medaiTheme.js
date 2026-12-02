import { createTheme } from '@mui/material/styles';

/** Consumer preventive-health brand theme — clinical longevity, not enterprise SaaS */
const medaiTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#0F3D38',
      light: '#1A5C54',
      dark: '#0A2A26',
      contrastText: '#F4F7F6',
    },
    secondary: {
      main: '#2F6F68',
      light: '#4A9A90',
      dark: '#1E4A45',
      contrastText: '#FFFFFF',
    },
    background: {
      default: '#F4F7F6',
      paper: '#FFFFFF',
    },
    text: {
      primary: '#0F1C1A',
      secondary: '#4A5C58',
    },
    success: { main: '#2E7D5B' },
    warning: { main: '#B8860B' },
    error: { main: '#A33B3B' },
    divider: 'rgba(15, 61, 56, 0.12)',
  },
  typography: {
    fontFamily: '"Figtree", "Helvetica Neue", sans-serif',
    h1: {
      fontFamily: '"Instrument Serif", Georgia, serif',
      fontWeight: 400,
      letterSpacing: '-0.02em',
    },
    h2: {
      fontFamily: '"Instrument Serif", Georgia, serif',
      fontWeight: 400,
      letterSpacing: '-0.02em',
    },
    h3: {
      fontFamily: '"Instrument Serif", Georgia, serif',
      fontWeight: 400,
    },
    h4: {
      fontFamily: '"Instrument Serif", Georgia, serif',
      fontWeight: 400,
    },
    h5: {
      fontFamily: '"Figtree", sans-serif',
      fontWeight: 600,
    },
    h6: {
      fontFamily: '"Figtree", sans-serif',
      fontWeight: 600,
    },
    button: {
      fontFamily: '"Figtree", sans-serif',
      fontWeight: 600,
      textTransform: 'none',
      letterSpacing: '0.01em',
    },
  },
  shape: {
    borderRadius: 10,
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 999,
          paddingInline: 22,
          paddingBlock: 10,
        },
        containedPrimary: {
          boxShadow: 'none',
          '&:hover': { boxShadow: 'none' },
        },
      },
    },
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: '#F4F7F6',
        },
      },
    },
  },
});

export default medaiTheme;
