import React from 'react';
import {
  Container,
  Typography,
  Grid,
  Card,
  CardContent,
  CardActionArea,
  Box,
  Chip,
  Alert
} from '@mui/material';
import {
  ArrowForward,
  Security,
  Schedule
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

const INTAKE_CATEGORIES = [
  {
    id: 'glp1',
    title: 'GLP-1 Weight Loss',
    subtitle: 'Zepbound, Wegovy (brand only)',
    icon: '💉',
    price: 49,
    description: 'Get branded GLP-1 medications routed to LillyDirect or NovoCare savings programs.',
    tags: ['Zepbound', 'Wegovy', 'Brand GLP-1']
  },
  {
    id: 'hair-loss',
    title: 'Hair Loss',
    subtitle: 'Finasteride, Oral Minoxidil',
    icon: '💇',
    price: 49,
    description: 'FDA-approved treatments for male pattern hair loss at ultra-low cash prices.',
    tags: ['Finasteride', 'Minoxidil', '90-day supply']
  },
  {
    id: 'ed',
    title: 'ED Treatment',
    subtitle: 'Tadalafil, Sildenafil',
    icon: '💊',
    price: 49,
    description: 'Generic Cialis and Viagra at a fraction of retail cost from cash pharmacies.',
    tags: ['Tadalafil', 'Sildenafil', 'Generic']
  },
  {
    id: 'skincare',
    title: 'Acne & Skincare',
    subtitle: 'Tretinoin, Acne Treatments',
    icon: '✨',
    price: 49,
    description: 'Prescription-strength retinoids and acne treatments without expensive subscriptions.',
    tags: ['Tretinoin', 'Acne Rx']
  },
  {
    id: 'refill',
    title: '90-Day Maintenance Refill',
    subtitle: 'Existing prescriptions',
    icon: '🔄',
    price: 39,
    description: 'Simple refills for maintenance medications you\'re already taking.',
    tags: ['Refills', 'Maintenance', 'Chronic']
  }
];

const IntakeSelection = () => {
  const navigate = useNavigate();

  return (
    <>
      <Helmet>
        <title>Start Your Async Rx Visit | MedAI Florida Telehealth</title>
        <meta name="description" content="Begin your $49 flat-fee async prescription visit. Choose from GLP-1 weight loss, hair loss, ED, skincare, or maintenance refills. No membership required." />
      </Helmet>

      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Box sx={{ textAlign: 'center', mb: 4 }}>
          <Typography variant="h4" component="h1" sx={{ fontWeight: 'bold', mb: 1 }}>
            What brings you in today?
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
            Select your treatment category to begin your async visit
          </Typography>
          <Box sx={{ display: 'flex', justifyContent: 'center', gap: 3, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Security fontSize="small" color="primary" />
              <Typography variant="body2">HIPAA Compliant</Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Schedule fontSize="small" color="primary" />
              <Typography variant="body2">24hr Response</Typography>
            </Box>
          </Box>
        </Box>

        <Alert severity="info" sx={{ mb: 4 }}>
          <strong>Florida residents only:</strong> MedAI currently serves patients located in Florida. 
          You must be physically present in Florida at the time of your visit.
        </Alert>

        <Grid container spacing={3}>
          {INTAKE_CATEGORIES.map((category) => (
            <Grid item xs={12} sm={6} md={4} key={category.id}>
              <Card 
                sx={{ 
                  height: '100%',
                  transition: 'all 0.2s',
                  '&:hover': {
                    transform: 'translateY(-4px)',
                    boxShadow: 6
                  }
                }}
              >
                <CardActionArea 
                  onClick={() => navigate(`/intake/${category.id}`)}
                  sx={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}
                >
                  <CardContent sx={{ flexGrow: 1 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                      <Typography variant="h2" component="span">
                        {category.icon}
                      </Typography>
                      <Chip 
                        label={`$${category.price}`} 
                        color="primary" 
                        sx={{ fontWeight: 'bold' }}
                      />
                    </Box>
                    <Typography variant="h6" component="h2" sx={{ fontWeight: 'bold', mb: 0.5 }}>
                      {category.title}
                    </Typography>
                    <Typography variant="body2" color="primary" sx={{ mb: 1 }}>
                      {category.subtitle}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      {category.description}
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                      {category.tags.map((tag, i) => (
                        <Chip key={i} label={tag} size="small" variant="outlined" />
                      ))}
                    </Box>
                  </CardContent>
                  <Box 
                    sx={{ 
                      p: 2, 
                      bgcolor: 'grey.50', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      gap: 1
                    }}
                  >
                    <Typography variant="button" color="primary">
                      Start Visit
                    </Typography>
                    <ArrowForward fontSize="small" color="primary" />
                  </Box>
                </CardActionArea>
              </Card>
            </Grid>
          ))}
        </Grid>

        <Box sx={{ mt: 6, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            Need something else? <a href="/chat">Chat with our team</a> for assistance.
          </Typography>
        </Box>
      </Container>
    </>
  );
};

export default IntakeSelection;
