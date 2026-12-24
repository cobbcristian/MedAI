import React, { useState } from 'react';
import {
  Container,
  Typography,
  Box,
  Button,
  Grid,
  Card,
  CardContent,
  Chip,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Paper,
  Divider,
  Link,
  useTheme,
  useMediaQuery
} from '@mui/material';
import {
  CheckCircle,
  LocalPharmacy,
  AttachMoney,
  Security,
  Speed,
  VerifiedUser,
  Medication,
  HealthAndSafety,
  Star,
  ArrowForward
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import SavingsCalculator from './SavingsCalculator';

const FLAT_FEE_PRICING = {
  simpleRefill: { price: 39, label: 'Simple Refill', description: 'Medication refills with existing diagnosis' },
  standardVisit: { price: 49, label: 'Standard Async Rx Visit', description: 'New prescriptions or first-time visits' },
  multiMedBundle: { price: 69, label: 'Multi-Medication Bundle', description: 'Multiple medications in one visit' }
};

const CASH_PHARMACIES = [
  { name: 'Cost Plus Drugs', logo: '💊', tagline: 'Transparent pricing, no middlemen', url: 'https://costplusdrugs.com' },
  { name: 'Amazon Pharmacy / RxPass', logo: '📦', tagline: '$5/mo for 80+ generics', url: 'https://pharmacy.amazon.com' },
  { name: 'HealthWarehouse', logo: '🏥', tagline: 'Licensed US pharmacy', url: 'https://healthwarehouse.com' },
  { name: 'LillyDirect (Zepbound)', logo: '💉', tagline: 'GLP-1 vials direct from Lilly', url: 'https://lillydirect.com' },
  { name: 'NovoCare (Wegovy)', logo: '💉', tagline: 'Novo Nordisk savings program', url: 'https://www.novocare.com' },
  { name: 'Your Local FL Pharmacy', logo: '🏪', tagline: 'Cash-pay pricing available', url: null }
];

const MEDAI_PASS_FEATURES = [
  'AI-powered lab result interpretation',
  'Apple Health & Hume wearable sync',
  'Smart refill reminders',
  'Caregiver sharing & coordination',
  'Priority support'
];

const LandingPage = () => {
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [showCalculator, setShowCalculator] = useState(false);

  const jsonLdData = {
    "@context": "https://schema.org",
    "@type": "MedicalBusiness",
    "name": "MedAI",
    "description": "Florida's zero-membership flat-fee async telehealth platform. $49 visits, routed to ultra-low-cost cash pharmacies.",
    "url": "https://medai.health",
    "areaServed": {
      "@type": "State",
      "name": "Florida"
    },
    "priceRange": "$39-$69",
    "makesOffer": [
      {
        "@type": "Offer",
        "name": "Simple Refill Visit",
        "price": "39",
        "priceCurrency": "USD"
      },
      {
        "@type": "Offer",
        "name": "Standard Async Rx Visit",
        "price": "49",
        "priceCurrency": "USD"
      },
      {
        "@type": "Offer",
        "name": "Multi-Medication Bundle",
        "price": "69",
        "priceCurrency": "USD"
      },
      {
        "@type": "Offer",
        "name": "MedAI Pass (Optional)",
        "price": "9",
        "priceCurrency": "USD",
        "billingIncrement": "P1M"
      }
    ]
  };

  return (
    <>
      <Helmet>
        <title>MedAI - Florida Async Rx | $49 Flat-Fee Visits | No Membership Required</title>
        <meta name="description" content="Get prescriptions online in Florida for a flat $49 fee. No monthly membership. Routed to Cost Plus Drugs, Amazon Pharmacy, and other ultra-low-cost cash pharmacies. GLP-1, hair loss, ED, skincare prescriptions." />
        <meta name="keywords" content="Florida telehealth, async prescription, cash pay pharmacy, Cost Plus Drugs, Amazon Pharmacy, GLP-1 Zepbound, Wegovy, finasteride, tadalafil, tretinoin, no membership telehealth" />
        <link rel="canonical" href="https://medai.health" />
        <script type="application/ld+json">
          {JSON.stringify(jsonLdData)}
        </script>
      </Helmet>

      <Box sx={{ bgcolor: 'background.default', minHeight: '100vh' }}>
        {/* Hero Section */}
        <Box 
          sx={{ 
            bgcolor: 'primary.main', 
            color: 'white', 
            py: { xs: 6, md: 10 },
            px: 2
          }}
        >
          <Container maxWidth="lg">
            <Grid container spacing={4} alignItems="center">
              <Grid item xs={12} md={7}>
                <Chip 
                  label="Now serving Florida" 
                  color="secondary" 
                  sx={{ mb: 2, fontWeight: 'bold' }}
                />
                <Typography 
                  variant={isMobile ? 'h4' : 'h2'} 
                  component="h1" 
                  sx={{ fontWeight: 'bold', mb: 2 }}
                >
                  $49 Flat-Fee Async Rx Visits
                </Typography>
                <Typography 
                  variant="h5" 
                  sx={{ mb: 3, opacity: 0.9, fontWeight: 300 }}
                >
                  Zero membership. Zero hidden fees. Direct routing to ultra-low-cost cash pharmacies.
                </Typography>
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 4 }}>
                  <Button 
                    variant="contained" 
                    color="secondary" 
                    size="large"
                    onClick={() => navigate('/intake')}
                    endIcon={<ArrowForward />}
                    sx={{ fontWeight: 'bold' }}
                  >
                    Start Your Visit
                  </Button>
                  <Button 
                    variant="outlined" 
                    color="inherit" 
                    size="large"
                    onClick={() => setShowCalculator(true)}
                  >
                    Calculate Your Savings
                  </Button>
                </Box>
                <Box sx={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                  {[
                    { icon: <AttachMoney />, text: 'No membership required' },
                    { icon: <Security />, text: 'HIPAA compliant' },
                    { icon: <Speed />, text: 'Response in 24hrs' }
                  ].map((item, i) => (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      {item.icon}
                      <Typography variant="body2">{item.text}</Typography>
                    </Box>
                  ))}
                </Box>
              </Grid>
              <Grid item xs={12} md={5}>
                <Paper 
                  elevation={8} 
                  sx={{ 
                    p: 3, 
                    borderRadius: 3,
                    bgcolor: 'white',
                    color: 'text.primary'
                  }}
                >
                  <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 2 }}>
                    Transparent Pricing
                  </Typography>
                  {Object.values(FLAT_FEE_PRICING).map((tier, i) => (
                    <Box 
                      key={i}
                      sx={{ 
                        display: 'flex', 
                        justifyContent: 'space-between', 
                        alignItems: 'center',
                        py: 1.5,
                        borderBottom: i < 2 ? '1px solid' : 'none',
                        borderColor: 'divider'
                      }}
                    >
                      <Box>
                        <Typography variant="subtitle1" sx={{ fontWeight: 'medium' }}>
                          {tier.label}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {tier.description}
                        </Typography>
                      </Box>
                      <Chip 
                        label={`$${tier.price}`} 
                        color={i === 1 ? 'primary' : 'default'}
                        sx={{ fontWeight: 'bold', fontSize: '1rem' }}
                      />
                    </Box>
                  ))}
                </Paper>
              </Grid>
            </Grid>
          </Container>
        </Box>

        {/* How It Works */}
        <Container maxWidth="lg" sx={{ py: 8 }}>
          <Typography variant="h4" component="h2" align="center" sx={{ fontWeight: 'bold', mb: 1 }}>
            How It Works
          </Typography>
          <Typography variant="body1" align="center" color="text.secondary" sx={{ mb: 6 }}>
            Simple, fast, and transparent — no subscriptions or hidden fees
          </Typography>
          <Grid container spacing={4}>
            {[
              { 
                step: 1, 
                title: 'Complete Intake', 
                description: 'Answer medical questions online at your pace. Takes 5-10 minutes.',
                icon: <HealthAndSafety sx={{ fontSize: 40 }} />
              },
              { 
                step: 2, 
                title: 'Provider Review', 
                description: 'A licensed Florida clinician reviews your request within 24 hours.',
                icon: <VerifiedUser sx={{ fontSize: 40 }} />
              },
              { 
                step: 3, 
                title: 'Get Your Rx', 
                description: 'Prescription sent to your chosen cash-pay pharmacy at the lowest price.',
                icon: <LocalPharmacy sx={{ fontSize: 40 }} />
              }
            ].map((item) => (
              <Grid item xs={12} md={4} key={item.step}>
                <Card sx={{ height: '100%', textAlign: 'center', p: 2 }}>
                  <CardContent>
                    <Box 
                      sx={{ 
                        width: 80, 
                        height: 80, 
                        borderRadius: '50%', 
                        bgcolor: 'primary.light',
                        color: 'primary.main',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        mx: 'auto',
                        mb: 2
                      }}
                    >
                      {item.icon}
                    </Box>
                    <Chip label={`Step ${item.step}`} size="small" sx={{ mb: 1 }} />
                    <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>
                      {item.title}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {item.description}
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Container>

        {/* Cash Pharmacy Partners */}
        <Box sx={{ bgcolor: 'grey.50', py: 8 }}>
          <Container maxWidth="lg">
            <Typography variant="h4" component="h2" align="center" sx={{ fontWeight: 'bold', mb: 1 }}>
              Your Prescription, Your Choice of Pharmacy
            </Typography>
            <Typography variant="body1" align="center" color="text.secondary" sx={{ mb: 6 }}>
              We route your Rx to ultra-low-cost cash pharmacies — you pick which one
            </Typography>
            <Grid container spacing={3}>
              {CASH_PHARMACIES.map((pharmacy, i) => (
                <Grid item xs={12} sm={6} md={4} key={i}>
                  <Card 
                    sx={{ 
                      height: '100%',
                      transition: 'transform 0.2s',
                      '&:hover': { transform: 'translateY(-4px)' }
                    }}
                  >
                    <CardContent sx={{ textAlign: 'center' }}>
                      <Typography variant="h3" sx={{ mb: 1 }}>{pharmacy.logo}</Typography>
                      <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                        {pharmacy.name}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        {pharmacy.tagline}
                      </Typography>
                      {pharmacy.url && (
                        <Link 
                          href={pharmacy.url} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          sx={{ fontSize: '0.875rem' }}
                        >
                          Learn more →
                        </Link>
                      )}
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          </Container>
        </Box>

        {/* Treatment Categories */}
        <Container maxWidth="lg" sx={{ py: 8 }}>
          <Typography variant="h4" component="h2" align="center" sx={{ fontWeight: 'bold', mb: 1 }}>
            What We Treat
          </Typography>
          <Typography variant="body1" align="center" color="text.secondary" sx={{ mb: 6 }}>
            Async prescriptions for common conditions — all at a flat $49 fee
          </Typography>
          <Grid container spacing={3}>
            {[
              { 
                category: 'GLP-1 Weight Loss', 
                meds: ['Zepbound (LillyDirect)', 'Wegovy (NovoCare)'],
                icon: '💉',
                path: '/intake/glp1'
              },
              { 
                category: 'Hair Loss', 
                meds: ['Finasteride', 'Oral Minoxidil'],
                icon: '💇',
                path: '/intake/hair-loss'
              },
              { 
                category: 'ED Treatment', 
                meds: ['Tadalafil (Cialis generic)', 'Sildenafil (Viagra generic)'],
                icon: '💊',
                path: '/intake/ed'
              },
              { 
                category: 'Acne & Skincare', 
                meds: ['Tretinoin', 'Prescription Acne Treatments'],
                icon: '✨',
                path: '/intake/skincare'
              },
              { 
                category: '90-Day Refills', 
                meds: ['Maintenance medications', 'Chronic condition refills'],
                icon: '🔄',
                path: '/intake/refill',
                price: 39
              }
            ].map((item, i) => (
              <Grid item xs={12} sm={6} md={4} key={i}>
                <Card 
                  sx={{ 
                    height: '100%', 
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    '&:hover': { 
                      transform: 'translateY(-4px)',
                      boxShadow: 6
                    }
                  }}
                  onClick={() => navigate(item.path)}
                >
                  <CardContent>
                    <Typography variant="h3" sx={{ mb: 1 }}>{item.icon}</Typography>
                    <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>
                      {item.category}
                    </Typography>
                    <List dense>
                      {item.meds.map((med, j) => (
                        <ListItem key={j} sx={{ py: 0, px: 0 }}>
                          <ListItemIcon sx={{ minWidth: 28 }}>
                            <Medication fontSize="small" color="primary" />
                          </ListItemIcon>
                          <ListItemText 
                            primary={med} 
                            primaryTypographyProps={{ variant: 'body2' }}
                          />
                        </ListItem>
                      ))}
                    </List>
                    <Button 
                      fullWidth 
                      variant="outlined" 
                      sx={{ mt: 2 }}
                      endIcon={<ArrowForward />}
                    >
                      Start ${item.price || 49} Visit
                    </Button>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Container>

        {/* MedAI Pass Optional Subscription */}
        <Box sx={{ bgcolor: 'primary.dark', color: 'white', py: 8 }}>
          <Container maxWidth="md">
            <Grid container spacing={4} alignItems="center">
              <Grid item xs={12} md={7}>
                <Chip 
                  label="Optional Add-On" 
                  sx={{ bgcolor: 'secondary.main', color: 'white', mb: 2 }}
                />
                <Typography variant="h4" sx={{ fontWeight: 'bold', mb: 2 }}>
                  MedAI Pass — $9/month
                </Typography>
                <Typography variant="body1" sx={{ mb: 3, opacity: 0.9 }}>
                  Supercharge your healthcare with AI-powered insights. Cancel anytime with 1-click.
                </Typography>
                <List>
                  {MEDAI_PASS_FEATURES.map((feature, i) => (
                    <ListItem key={i} sx={{ py: 0.5, px: 0 }}>
                      <ListItemIcon>
                        <CheckCircle sx={{ color: 'secondary.main' }} />
                      </ListItemIcon>
                      <ListItemText primary={feature} />
                    </ListItem>
                  ))}
                </List>
                <Button 
                  variant="contained" 
                  color="secondary" 
                  size="large"
                  sx={{ mt: 2 }}
                  onClick={() => navigate('/medai-pass')}
                >
                  Learn More About MedAI Pass
                </Button>
              </Grid>
              <Grid item xs={12} md={5}>
                <Paper 
                  sx={{ 
                    p: 4, 
                    textAlign: 'center',
                    borderRadius: 3,
                    bgcolor: 'rgba(255,255,255,0.1)',
                    backdropFilter: 'blur(10px)'
                  }}
                >
                  <Typography variant="h2" sx={{ fontWeight: 'bold', color: 'secondary.main' }}>
                    $9
                  </Typography>
                  <Typography variant="h6" sx={{ opacity: 0.9 }}>
                    per month
                  </Typography>
                  <Divider sx={{ my: 2, bgcolor: 'rgba(255,255,255,0.2)' }} />
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1 }}>
                    <Star sx={{ color: 'secondary.main' }} />
                    <Typography variant="body2">
                      1-click cancel anytime
                    </Typography>
                  </Box>
                </Paper>
              </Grid>
            </Grid>
          </Container>
        </Box>

        {/* Preventive Labs Add-On */}
        <Container maxWidth="lg" sx={{ py: 8 }}>
          <Grid container spacing={4} alignItems="center">
            <Grid item xs={12} md={6}>
              <Typography variant="h4" sx={{ fontWeight: 'bold', mb: 2 }}>
                Pick-Your-Own Preventive Labs
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
                Unbundled lab tests at transparent cash prices. No Rx claims, no upsells — 
                just the tests you need at prices you can see upfront.
              </Typography>
              <List>
                {[
                  'Comprehensive Metabolic Panel — $29',
                  'Lipid Panel — $25',
                  'Hemoglobin A1C — $20',
                  'Thyroid Panel — $45',
                  'Vitamin D — $35'
                ].map((lab, i) => (
                  <ListItem key={i} sx={{ py: 0.5, px: 0 }}>
                    <ListItemIcon>
                      <CheckCircle color="primary" />
                    </ListItemIcon>
                    <ListItemText primary={lab} />
                  </ListItem>
                ))}
              </List>
              <Button 
                variant="outlined" 
                size="large"
                sx={{ mt: 2 }}
                onClick={() => navigate('/labs')}
              >
                Browse All Labs
              </Button>
            </Grid>
            <Grid item xs={12} md={6}>
              <Box 
                sx={{ 
                  bgcolor: 'grey.100', 
                  borderRadius: 3, 
                  p: 4,
                  textAlign: 'center'
                }}
              >
                <Typography variant="h6" color="text.secondary" sx={{ mb: 2 }}>
                  Lab results come with
                </Typography>
                <Typography variant="h4" sx={{ fontWeight: 'bold', color: 'primary.main' }}>
                  AI Interpretation
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Free for MedAI Pass members
                </Typography>
              </Box>
            </Grid>
          </Grid>
        </Container>

        {/* Savings Calculator Modal */}
        {showCalculator && (
          <SavingsCalculator 
            open={showCalculator} 
            onClose={() => setShowCalculator(false)} 
          />
        )}

        {/* CTA Section */}
        <Box sx={{ bgcolor: 'grey.900', color: 'white', py: 8 }}>
          <Container maxWidth="md" sx={{ textAlign: 'center' }}>
            <Typography variant="h4" sx={{ fontWeight: 'bold', mb: 2 }}>
              Ready to save on your prescriptions?
            </Typography>
            <Typography variant="body1" sx={{ mb: 4, opacity: 0.8 }}>
              Start your $49 async visit today. No membership required.
            </Typography>
            <Button 
              variant="contained" 
              color="secondary" 
              size="large"
              onClick={() => navigate('/intake')}
              endIcon={<ArrowForward />}
              sx={{ fontWeight: 'bold', px: 4, py: 1.5 }}
            >
              Get Started Now
            </Button>
          </Container>
        </Box>
      </Box>
    </>
  );
};

export default LandingPage;
