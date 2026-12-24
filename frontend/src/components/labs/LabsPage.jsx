import React from 'react';
import {
  Container,
  Typography,
  Box,
  Button,
  Grid,
  Card,
  CardContent,
  Chip,
  Alert,
  Paper,
  List,
  ListItem,
  ListItemIcon,
  ListItemText
} from '@mui/material';
import {
  Science,
  CheckCircle,
  ArrowForward,
  LocalHospital
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

const LAB_CATEGORIES = [
  {
    category: 'Basic Wellness',
    labs: [
      { name: 'Comprehensive Metabolic Panel (CMP)', price: 29, description: 'Kidney, liver, electrolytes, glucose' },
      { name: 'Complete Blood Count (CBC)', price: 19, description: 'Red cells, white cells, platelets' },
      { name: 'Lipid Panel', price: 25, description: 'Total cholesterol, LDL, HDL, triglycerides' },
      { name: 'Hemoglobin A1C', price: 20, description: 'Average blood sugar over 3 months' }
    ]
  },
  {
    category: 'Thyroid & Hormone',
    labs: [
      { name: 'TSH', price: 25, description: 'Basic thyroid function screen' },
      { name: 'Thyroid Panel (TSH, T3, T4)', price: 45, description: 'Complete thyroid assessment' },
      { name: 'Testosterone (Total)', price: 39, description: 'Male hormone level' },
      { name: 'Estradiol', price: 35, description: 'Female hormone level' }
    ]
  },
  {
    category: 'Vitamins & Nutrients',
    labs: [
      { name: 'Vitamin D, 25-Hydroxy', price: 35, description: 'Most common deficiency' },
      { name: 'Vitamin B12', price: 25, description: 'Energy and nerve health' },
      { name: 'Iron Panel', price: 30, description: 'Iron, TIBC, ferritin' },
      { name: 'Magnesium', price: 20, description: 'Muscle and nerve function' }
    ]
  },
  {
    category: 'Heart Health',
    labs: [
      { name: 'High-Sensitivity CRP', price: 25, description: 'Inflammation marker' },
      { name: 'Homocysteine', price: 35, description: 'Cardiovascular risk marker' },
      { name: 'Lipoprotein(a)', price: 45, description: 'Genetic heart risk factor' },
      { name: 'ApoB', price: 40, description: 'Advanced lipid particle count' }
    ]
  }
];

const LabsPage = () => {
  const navigate = useNavigate();

  const jsonLdData = {
    "@context": "https://schema.org",
    "@type": "MedicalBusiness",
    "name": "MedAI Preventive Labs",
    "description": "Unbundled preventive lab tests at transparent cash prices in Florida.",
    "makesOffer": LAB_CATEGORIES.flatMap(cat => 
      cat.labs.map(lab => ({
        "@type": "Offer",
        "name": lab.name,
        "price": lab.price.toString(),
        "priceCurrency": "USD"
      }))
    )
  };

  return (
    <>
      <Helmet>
        <title>Preventive Labs | Transparent Cash Pricing | MedAI Florida</title>
        <meta name="description" content="Order preventive lab tests at transparent cash prices. CMP $29, Lipid Panel $25, Vitamin D $35. No markup, no upsells. Florida residents." />
        <script type="application/ld+json">
          {JSON.stringify(jsonLdData)}
        </script>
      </Helmet>

      <Box sx={{ bgcolor: 'primary.main', color: 'white', py: 6 }}>
        <Container maxWidth="lg">
          <Typography variant="h3" component="h1" sx={{ fontWeight: 'bold', mb: 2 }}>
            Pick-Your-Own Preventive Labs
          </Typography>
          <Typography variant="h6" sx={{ opacity: 0.9, mb: 3 }}>
            Transparent cash pricing. No bundles. No upsells. Order just what you need.
          </Typography>
          <Alert 
            severity="info" 
            sx={{ 
              bgcolor: 'rgba(255,255,255,0.1)', 
              color: 'white',
              '& .MuiAlert-icon': { color: 'white' }
            }}
          >
            Labs are ordered independently from Rx visits. No prescription claims on lab pages.
          </Alert>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ py: 6 }}>
        <Grid container spacing={4}>
          {LAB_CATEGORIES.map((category, catIndex) => (
            <Grid item xs={12} key={catIndex}>
              <Typography variant="h5" sx={{ fontWeight: 'bold', mb: 3 }}>
                {category.category}
              </Typography>
              <Grid container spacing={2}>
                {category.labs.map((lab, labIndex) => (
                  <Grid item xs={12} sm={6} md={3} key={labIndex}>
                    <Card 
                      sx={{ 
                        height: '100%',
                        transition: 'transform 0.2s',
                        '&:hover': { transform: 'translateY(-4px)', boxShadow: 4 }
                      }}
                    >
                      <CardContent>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                          <Science color="primary" />
                          <Chip 
                            label={`$${lab.price}`} 
                            color="primary" 
                            size="small"
                            sx={{ fontWeight: 'bold' }}
                          />
                        </Box>
                        <Typography variant="subtitle1" sx={{ fontWeight: 'bold', mb: 0.5 }}>
                          {lab.name}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {lab.description}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                ))}
              </Grid>
            </Grid>
          ))}
        </Grid>

        {/* How It Works */}
        <Paper sx={{ p: 4, mt: 6, bgcolor: 'grey.50' }}>
          <Typography variant="h5" sx={{ fontWeight: 'bold', mb: 3 }}>
            How Lab Ordering Works
          </Typography>
          <Grid container spacing={4}>
            <Grid item xs={12} md={4}>
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
                <Chip label="1" color="primary" />
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    Select Your Labs
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Choose individual tests or build your own panel. No required bundles.
                  </Typography>
                </Box>
              </Box>
            </Grid>
            <Grid item xs={12} md={4}>
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
                <Chip label="2" color="primary" />
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    Visit Any Quest/Labcorp
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Get your requisition and visit a convenient draw location near you.
                  </Typography>
                </Box>
              </Box>
            </Grid>
            <Grid item xs={12} md={4}>
              <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
                <Chip label="3" color="primary" />
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    Get Results + AI Insights
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Results in 1-3 days. MedAI Pass members get AI interpretation included.
                  </Typography>
                </Box>
              </Box>
            </Grid>
          </Grid>
        </Paper>

        {/* AI Interpretation Upsell */}
        <Card sx={{ mt: 4, bgcolor: 'primary.light' }}>
          <CardContent>
            <Grid container spacing={3} alignItems="center">
              <Grid item xs={12} md={8}>
                <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>
                  Understand Your Results with AI
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  MedAI Pass members ($9/mo) get AI-powered interpretation of all lab results. 
                  Plain-English explanations, trend tracking, and actionable insights.
                </Typography>
                <List dense>
                  <ListItem sx={{ py: 0 }}>
                    <ListItemIcon sx={{ minWidth: 32 }}>
                      <CheckCircle color="primary" fontSize="small" />
                    </ListItemIcon>
                    <ListItemText primary="Plain-English explanations" />
                  </ListItem>
                  <ListItem sx={{ py: 0 }}>
                    <ListItemIcon sx={{ minWidth: 32 }}>
                      <CheckCircle color="primary" fontSize="small" />
                    </ListItemIcon>
                    <ListItemText primary="Historical trend tracking" />
                  </ListItem>
                  <ListItem sx={{ py: 0 }}>
                    <ListItemIcon sx={{ minWidth: 32 }}>
                      <CheckCircle color="primary" fontSize="small" />
                    </ListItemIcon>
                    <ListItemText primary="Actionable health insights" />
                  </ListItem>
                </List>
              </Grid>
              <Grid item xs={12} md={4} sx={{ textAlign: { md: 'right' } }}>
                <Button
                  variant="contained"
                  color="primary"
                  onClick={() => navigate('/medai-pass')}
                  endIcon={<ArrowForward />}
                >
                  Get MedAI Pass - $9/mo
                </Button>
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        {/* Disclaimer */}
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 4 }}>
          Note: Lab ordering is a preventive wellness service. If you have symptoms or need 
          diagnostic testing, please see your primary care provider. Lab prices are for 
          self-pay patients and do not include draw fees (typically $5-15 at Quest/Labcorp).
        </Typography>
      </Container>
    </>
  );
};

export default LabsPage;
