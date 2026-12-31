import React from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import { AuthProvider } from './context/AuthContext';
import CssBaseline from '@mui/material/CssBaseline';
import {
  Box,
  Typography,
  Container,
  Grid,
  Card,
  CardContent,
  Button,
  Chip,
  Avatar,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  AppBar,
  Toolbar,
  Drawer,
  IconButton,
  Menu,
  MenuItem,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Dashboard as DashboardIcon,
  Description,
  LocalHospital,
  VideoCall,
  Chat,
  People,
  Security,
  Science,
  Assignment,
  TrendingUp,
  HealthAndSafety,
  Image,
  Timeline,
  Notifications,
  CheckCircle,
  Info,
  Menu as MenuIcon,
  Analytics,
  Assessment,
  AccountCircle,
  Build,
  Payment,
  Campaign,
  LocalPharmacy,
  Storefront,
  Biotech,
  Favorite,
  Spa,
  MonitorHeart,
  CardMembership,
} from '@mui/icons-material';

import medaiTheme from './theme/medaiTheme';
import SymptomCheckerPage from './components/symptom-checker/SymptomCheckerPage';
import MedicalRecordsPage from './components/medical-records/MedicalRecordsPage';
import AppointmentsPage from './components/appointments/AppointmentsPage';
import VideoCallsPage from './components/video-calls/VideoCallsPage';
import ChatPage from './components/chat/ChatPage';
import SafePatientView from './components/dashboard/SafePatientView';
import PatientManagementPage from './components/patient-management/PatientManagementPage';
import SecurityPrivacyPage from './components/security/SecurityPrivacyPage';
import AdvancedAIFeaturesPage from './components/advanced-ai/AdvancedAIFeaturesPage';
import AnalyticsDashboardPage from './components/analytics/AnalyticsDashboardPage';
import CrisisDashboardPage from './components/crisis/CrisisDashboardPage';
import PatientPortal from './components/patient-portal/PatientPortal';
import SurgicalGuide from './components/surgical-guide/SurgicalGuide';
import AdminBilling from './components/admin-billing/AdminBilling';
import LoginPage from './components/auth/LoginPage';
import ProtectedRoute from './components/auth/ProtectedRoute';
import ProviderDashboard from './components/dashboard/ProviderDashboard';
import ScanAnalysis from './components/advanced-ai/ScanAnalysis';
import PatientReporting from './components/patient-reporting/PatientReporting';
import EnhancedDashboard from './components/EnhancedDashboard';
import AdvancedAIFeaturesV2 from './components/AdvancedAIFeaturesV2';
import DoctorCopilotPage from './components/provider/DoctorCopilotPage';
import PilotMetricsPage from './components/sales/PilotMetricsPage';
import GrowthHubPage from './components/sales/GrowthHubPage';
import PharmacyTelehealthProgramsPage from './components/solutions/PharmacyTelehealthProgramsPage';
import ConsumerBrandScalePage from './components/solutions/ConsumerBrandScalePage';
import AdvancedScreeningPlaybookPage from './components/solutions/AdvancedScreeningPlaybookPage';

import ConsumerLayout from './components/consumer/ConsumerLayout';
import LandingPage from './components/consumer/LandingPage';
import MembershipPage from './components/consumer/MembershipPage';
import HealthHubDashboard from './components/consumer/HealthHubDashboard';
import DiagnosticsPage from './components/consumer/services/DiagnosticsPage';
import ImagingPage from './components/consumer/services/ImagingPage';
import MenHealthPage from './components/consumer/services/MenHealthPage';
import WomenHealthPage from './components/consumer/services/WomenHealthPage';
import LongevityPage from './components/consumer/services/LongevityPage';
import { PrivacyNoticePage, TermsPage } from './components/consumer/PrivacyTermsPage';
import CaregiverCoordinationPage from './components/caregiver/CaregiverCoordinationPage';
import FamilyUpdatePublicPage from './components/caregiver/FamilyUpdatePublicPage';
import IntakePage from './components/intake/IntakePage';
import PaymentResultPage from './components/intake/PaymentResultPage';
import VisitStatusPage from './components/intake/VisitStatusPage';
import ReferralLandingPage from './components/intake/ReferralLandingPage';
import MedsCheckerPage from './components/meds/MedsCheckerPage';
import MedicationJournalPage from './components/journal/MedicationJournalPage';
import LabsPage from './components/labs/LabsPage';
import ComparePage from './components/compare/ComparePage';
import { isNativeEmbed } from './utils/nativeEmbed';
import { useAuth } from './context/AuthContext';
import RouteSeo from './seo/RouteSeo';

const NotFoundPage = () => {
  const navigate = useNavigate();
  return (
    <Container maxWidth="md" sx={{ py: 8, textAlign: 'center' }}>
      <Typography variant="h1" sx={{ fontSize: '5rem', mb: 1 }}>
        404
      </Typography>
      <Typography variant="h4" gutterBottom>
        Page not found
      </Typography>
      <Box sx={{ display: 'flex', justifyContent: 'center', gap: 2, mt: 3, flexWrap: 'wrap' }}>
        <Button variant="contained" onClick={() => navigate('/')}>
          Home
        </Button>
        <Button variant="outlined" onClick={() => navigate('/patient-dashboard')}>
          Health hub
        </Button>
      </Box>
    </Container>
  );
};

const drawerWidth = 280;

const consumerMenuItems = [
  { text: 'Health hub', icon: <Favorite />, path: '/patient-dashboard' },
  { text: 'Medication prices', icon: <LocalPharmacy />, path: '/meds' },
  { text: 'My medications', icon: <LocalPharmacy />, path: '/journal' },
  { text: 'Lab results', icon: <Science />, path: '/labs' },
  { text: 'Memberships', icon: <CardMembership />, path: '/memberships' },
  { text: 'Diagnostics', icon: <Biotech />, path: '/services/diagnostics' },
  { text: 'Imaging', icon: <Image />, path: '/services/imaging' },
  { text: 'Men’s health', icon: <MonitorHeart />, path: '/services/men' },
  { text: 'Women’s health', icon: <Spa />, path: '/services/women' },
  { text: 'Longevity', icon: <TrendingUp />, path: '/services/longevity' },
  { text: 'Appointments', icon: <Timeline />, path: '/appointments' },
  { text: 'Caregiver', icon: <People />, path: '/caregiver' },
  { text: 'Chat', icon: <Chat />, path: '/chat' },
  { text: 'Medical Records', icon: <Description />, path: '/medical-records' },
  { text: 'Account & Privacy', icon: <Security />, path: '/security-privacy' },
];

const staffMenuItems = [
  { text: 'Operations Dashboard', icon: <DashboardIcon />, path: '/dashboard' },
  { text: 'Provider Dashboard', icon: <LocalHospital />, path: '/provider-dashboard' },
  { text: 'Doctor Copilot', icon: <Assignment />, path: '/doctor-copilot' },
  { text: 'Pilot metrics', icon: <Assessment />, path: '/pilot-metrics' },
  { text: 'Growth hub', icon: <Campaign />, path: '/growth' },
  { text: 'Rx telehealth playbook', icon: <LocalPharmacy />, path: '/solutions/pharmacy-telehealth' },
  { text: 'Consumer brand ops', icon: <Storefront />, path: '/solutions/consumer-brand' },
  { text: 'Screening playbook', icon: <Science />, path: '/solutions/advanced-screening' },
  { text: 'Patient Management', icon: <People />, path: '/patient-management' },
  { text: 'Surgical Guide', icon: <Build />, path: '/surgical-guide' },
  { text: 'Scan Analysis', icon: <Image />, path: '/scan-analysis' },
  { text: 'Admin Billing', icon: <Payment />, path: '/admin-billing' },
  { text: 'Analytics', icon: <Analytics />, path: '/analytics' },
];

const ClinicalLayout = ({ children }) => {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [anchorEl, setAnchorEl] = React.useState(null);
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const isDesktopNav = useMediaQuery(theme.breakpoints.up('md'), { noSsr: true });
  const nativeEmbed = isNativeEmbed();
  const showPermanentNav = isDesktopNav && !nativeEmbed;
  const { user, logout, isAuthenticated } = useAuth();
  const role = (user?.role || '').toLowerCase();
  const isStaff = role === 'doctor' || role === 'admin';
  const menuItems = isStaff ? [...consumerMenuItems, ...staffMenuItems] : consumerMenuItems;

  const drawer = (
    <Box sx={{ p: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
        <HealthAndSafety sx={{ mr: 1.5, color: 'primary.main', fontSize: 28 }} />
        <Typography variant="h5" sx={{ fontFamily: '"Instrument Serif", Georgia, serif', color: 'primary.main' }}>
          MedAI
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Know more. Live better. Stay ahead.
      </Typography>
      <List>
        {menuItems.map((item) => (
          <ListItem
            button
            key={item.text}
            onClick={() => {
              setMobileOpen(false);
              navigate(item.path);
            }}
            sx={{
              mb: 0.5,
              borderRadius: 1,
              backgroundColor: location.pathname === item.path ? 'primary.main' : 'transparent',
              color: location.pathname === item.path ? 'primary.contrastText' : 'inherit',
              '&:hover': {
                backgroundColor: 'primary.light',
                color: 'primary.contrastText',
              },
            }}
          >
            <ListItemIcon sx={{ color: 'inherit', minWidth: 40 }}>{item.icon}</ListItemIcon>
            <ListItemText primary={item.text} primaryTypographyProps={{ fontSize: 14 }} />
          </ListItem>
        ))}
      </List>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', width: '100%', maxWidth: '100%', overflowX: 'hidden' }}>
      <AppBar
        position="static"
        elevation={0}
        sx={{
          width: '100%',
          flexShrink: 0,
          bgcolor: 'primary.main',
          borderBottom: '1px solid',
          borderColor: 'primary.dark',
        }}
      >
        <Toolbar>
          {!showPermanentNav && (
            <IconButton color="inherit" edge="start" onClick={() => setMobileOpen(true)} sx={{ mr: 2 }} aria-label="Open menu">
              <MenuIcon />
            </IconButton>
          )}
          <Typography variant="h6" noWrap sx={{ flexGrow: 1, fontFamily: '"Instrument Serif", Georgia, serif' }}>
            MedAI · Personal health platform
          </Typography>
          <Button color="inherit" onClick={() => navigate('/')} sx={{ mr: 1, display: { xs: 'none', md: 'inline-flex' } }}>
            Home
          </Button>
          <IconButton color="inherit" onClick={() => navigate('/security-privacy')} aria-label="Account and notifications">
            <Notifications />
          </IconButton>
          <IconButton color="inherit" onClick={(e) => setAnchorEl(e.currentTarget)} aria-label="Account menu">
            <AccountCircle />
          </IconButton>
          <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
            <MenuItem onClick={() => { setAnchorEl(null); navigate('/patient-dashboard'); }}>Health hub</MenuItem>
            <MenuItem onClick={() => { setAnchorEl(null); navigate('/caregiver'); }}>Caregiver</MenuItem>
            <MenuItem onClick={() => { setAnchorEl(null); navigate('/memberships'); }}>Membership</MenuItem>
            <MenuItem onClick={() => { setAnchorEl(null); navigate('/security-privacy'); }}>Account & Privacy</MenuItem>
            {isAuthenticated && (
              <MenuItem onClick={() => { setAnchorEl(null); logout(); }}>Sign out</MenuItem>
            )}
          </Menu>
        </Toolbar>
      </AppBar>

      <Box sx={{ display: 'flex', flex: 1, width: '100%', minWidth: 0, alignItems: 'stretch' }}>
        {showPermanentNav ? (
          <Drawer
            variant="permanent"
            open
            sx={{
              width: drawerWidth,
              flexShrink: 0,
              '& .MuiDrawer-paper': {
                width: drawerWidth,
                boxSizing: 'border-box',
                position: 'relative',
                height: '100%',
              },
            }}
          >
            {drawer}
          </Drawer>
        ) : (
          <Drawer
            variant="temporary"
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            ModalProps={{ keepMounted: true }}
            sx={{ '& .MuiDrawer-paper': { boxSizing: 'border-box', width: drawerWidth } }}
          >
            {drawer}
          </Drawer>
        )}

        <Box
          component="main"
          sx={{
            flexGrow: 1,
            minWidth: 0,
            width: '100%',
            maxWidth: '100%',
            p: { xs: 2, md: 3 },
            bgcolor: 'background.default',
            overflowX: 'hidden',
          }}
        >
          {children}
        </Box>
      </Box>
    </Box>
  );
};

const Dashboard = () => {
  const navigate = useNavigate();
  const theme = useTheme();

  const quickActions = [
    { title: 'Health hub', description: 'Consumer preventive overview', icon: <Favorite color="primary" />, path: '/patient-dashboard' },
    { title: 'Medical Records', description: 'View and manage health records', icon: <Description color="primary" />, path: '/medical-records' },
    { title: 'Appointments', description: 'Schedule consultations', icon: <Timeline color="info" />, path: '/appointments' },
    { title: 'Video Calls', description: 'Virtual consultation', icon: <VideoCall color="success" />, path: '/video-calls' },
  ];

  const healthMetrics = [
    { label: 'Blood Pressure', value: '120/80', status: 'normal', trend: 'stable' },
    { label: 'Heart Rate', value: '72 bpm', status: 'normal', trend: 'stable' },
    { label: 'Blood Sugar', value: '95 mg/dL', status: 'normal', trend: 'improving' },
    { label: 'Weight', value: '68 kg', status: 'normal', trend: 'stable' },
  ];

  const getStatusColor = (status) => {
    switch (status) {
      case 'normal':
        return 'success';
      case 'warning':
        return 'warning';
      case 'critical':
        return 'error';
      default:
        return 'default';
    }
  };

  const getTrendIcon = (trend) => {
    switch (trend) {
      case 'improving':
        return <TrendingUp color="success" />;
      case 'stable':
        return <CheckCircle color="info" />;
      default:
        return <Info color="default" />;
    }
  };

  return (
    <Container maxWidth="lg">
      <Typography variant="h4" component="h1" gutterBottom>
        Operations dashboard
      </Typography>
      <Typography variant="body1" color="text.secondary" paragraph>
        Provider and admin overview — patients use the Health hub for the consumer experience.
      </Typography>

      <Grid container spacing={3} sx={{ mb: 4 }}>
        {quickActions.map((action) => (
          <Grid item xs={12} sm={6} md={3} key={action.title}>
            <Card
              sx={{ height: '100%', cursor: 'pointer', transition: 'transform 0.2s', '&:hover': { transform: 'translateY(-4px)', boxShadow: theme.shadows[8] } }}
              onClick={() => navigate(action.path)}
            >
              <CardContent sx={{ textAlign: 'center' }}>
                <Box sx={{ mb: 2 }}>{action.icon}</Box>
                <Typography variant="h6" gutterBottom>
                  {action.title}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {action.description}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Typography variant="h5" gutterBottom sx={{ mt: 2, mb: 2 }}>
        Sample vitals
      </Typography>
      <Grid container spacing={3}>
        {healthMetrics.map((metric) => (
          <Grid item xs={12} sm={6} md={3} key={metric.label}>
            <Card>
              <CardContent>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                  <Avatar sx={{ bgcolor: `${getStatusColor(metric.status)}.main`, mr: 2 }}>{getTrendIcon(metric.trend)}</Avatar>
                  <Box>
                    <Typography variant="h6">{metric.value}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {metric.label}
                    </Typography>
                  </Box>
                </Box>
                <Chip label={metric.status} color={getStatusColor(metric.status)} size="small" />
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Container>
  );
};

const routerBasename =
  (process.env.PUBLIC_URL &&
    process.env.PUBLIC_URL.startsWith('/') &&
    process.env.PUBLIC_URL.replace(/\/$/, '')) ||
  undefined;

function App() {
  return (
    <HelmetProvider>
    <ThemeProvider theme={medaiTheme}>
      <CssBaseline />
      <Router basename={routerBasename}>
        <RouteSeo />
        <AuthProvider>
          <Routes>
            {/* Consumer marketing site */}
            <Route
              path="/"
              element={
                <ConsumerLayout>
                  <LandingPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/memberships"
              element={
                <ConsumerLayout>
                  <MembershipPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/services/diagnostics"
              element={
                <ConsumerLayout>
                  <DiagnosticsPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/services/imaging"
              element={
                <ConsumerLayout>
                  <ImagingPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/services/men"
              element={
                <ConsumerLayout>
                  <MenHealthPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/services/women"
              element={
                <ConsumerLayout>
                  <WomenHealthPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/services/longevity"
              element={
                <ConsumerLayout>
                  <LongevityPage />
                </ConsumerLayout>
              }
            />

            <Route
              path="/privacy"
              element={
                <ConsumerLayout>
                  <PrivacyNoticePage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/terms"
              element={
                <ConsumerLayout>
                  <TermsPage />
                </ConsumerLayout>
              }
            />

            <Route
              path="/login"
              element={
                <LoginPage />
              }
            />
            <Route path="/family-update/:token" element={<FamilyUpdatePublicPage />} />

            {/* Async Rx Intake Routes (public, no auth required) */}
            <Route
              path="/intake/payment/success"
              element={
                <ConsumerLayout>
                  <PaymentResultPage outcome="success" />
                </ConsumerLayout>
              }
            />
            <Route
              path="/intake/payment/cancel"
              element={
                <ConsumerLayout>
                  <PaymentResultPage outcome="cancel" />
                </ConsumerLayout>
              }
            />
            <Route
              path="/intake/:category"
              element={
                <ConsumerLayout>
                  <IntakePage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/meds"
              element={
                <ConsumerLayout>
                  <MedsCheckerPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/visit/status"
              element={
                <ConsumerLayout>
                  <VisitStatusPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/visit/status/:lookupToken"
              element={
                <ConsumerLayout>
                  <VisitStatusPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/r/:referralCode"
              element={
                <ConsumerLayout>
                  <ReferralLandingPage />
                </ConsumerLayout>
              }
            />
            <Route
              path="/compare/:slug"
              element={
                <ConsumerLayout>
                  <ComparePage />
                </ConsumerLayout>
              }
            />

            {/* Authenticated clinical + consumer hub */}
            <Route
              path="/dashboard"
              element={
                <ClinicalLayout>
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <Dashboard />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/patient-dashboard"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <HealthHubDashboard />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/journal"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <MedicationJournalPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/labs"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <LabsPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/new-patient-view"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <SafePatientView />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/provider-dashboard"
              element={
                <ClinicalLayout>
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <ProviderDashboard />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/doctor-copilot"
              element={
                <ClinicalLayout>
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <DoctorCopilotPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/pilot-metrics"
              element={
                <ClinicalLayout>
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <PilotMetricsPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/growth"
              element={
                <ClinicalLayout>
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <GrowthHubPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/solutions/pharmacy-telehealth"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <PharmacyTelehealthProgramsPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route path="/solutions/weight-programs" element={<Navigate to="/solutions/pharmacy-telehealth" replace />} />
            <Route
              path="/solutions/consumer-brand"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <ConsumerBrandScalePage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/solutions/advanced-screening"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <AdvancedScreeningPlaybookPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/medical-records"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <MedicalRecordsPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/symptom-checker"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <SymptomCheckerPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/appointments"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <AppointmentsPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/caregiver"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <CaregiverCoordinationPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/video-calls"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <VideoCallsPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/chat"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <ChatPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/patient-management"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <PatientManagementPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/patient-portal"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <PatientPortal />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/surgical-guide"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <SurgicalGuide />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/scan-analysis"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <ScanAnalysis />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/patient-reporting"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <PatientReporting />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/admin-billing"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <AdminBilling />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/security-privacy"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <SecurityPrivacyPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/advanced-ai"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <AdvancedAIFeaturesPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/analytics"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <AnalyticsDashboardPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/crisis-dashboard"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <CrisisDashboardPage />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/enhanced-dashboard"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <EnhancedDashboard />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="/ai-features-v2"
              element={
                <ClinicalLayout>
                  <ProtectedRoute>
                    <AdvancedAIFeaturesV2 />
                  </ProtectedRoute>
                </ClinicalLayout>
              }
            />
            <Route
              path="*"
              element={
                <ClinicalLayout>
                  <NotFoundPage />
                </ClinicalLayout>
              }
            />
          </Routes>
        </AuthProvider>
      </Router>
    </ThemeProvider>
    </HelmetProvider>
  );
}

export default App;
