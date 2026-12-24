import React, { useEffect } from 'react';
import {
  Box,
  Button,
  Card,
  Container,
  Grid,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { Check, Close } from '@mui/icons-material';
import { useNavigate, useParams } from 'react-router-dom';

const LIVE_DOMAIN = 'https://medai-rho.vercel.app';

const COMPARISONS = {
  ro: {
    name: 'Ro Body',
    fullName: 'Ro Body Program',
    description: 'Compare MedAI vs Ro Body for GLP-1 weight loss prescriptions in Florida.',
    features: [
      { name: 'Monthly membership fee', medai: '$0', competitor: '$149/mo', medaiWins: true },
      { name: 'Async Rx visit', medai: '$49', competitor: 'Included', medaiWins: true },
      { name: 'GLP-1 medication', medai: 'Cash pharmacy pricing', competitor: 'Included in membership', medaiWins: null },
      { name: 'Annual cost (visits only)', medai: '~$196 (4 visits)', competitor: '$1,788', medaiWins: true },
      { name: 'Cancel anytime', medai: 'Yes - no commitment', competitor: 'Yes', medaiWins: null },
      { name: 'Florida licensed', medai: 'Yes', competitor: 'Yes', medaiWins: null },
      { name: 'Cash pharmacy routing', medai: 'Cost Plus, Amazon, LillyDirect', competitor: 'Ro Pharmacy only', medaiWins: true },
    ],
    faqs: [
      {
        question: 'How does MedAI compare to Ro Body for GLP-1 prescriptions?',
        answer: 'MedAI charges $49 per async visit with $0 monthly membership, while Ro Body charges $149/month. MedAI routes to ultra-low-cost cash pharmacies like Cost Plus Drugs and LillyDirect.',
      },
      {
        question: 'Is MedAI cheaper than Ro Body?',
        answer: 'For most patients, yes. MedAI\'s $49 visits plus cash pharmacy pricing typically costs less than Ro Body\'s $149/month membership, especially if you need fewer than monthly visits.',
      },
      {
        question: 'Does MedAI offer the same medications as Ro Body?',
        answer: 'MedAI provides access to branded GLP-1 medications (Wegovy, Zepbound) through LillyDirect and NovoCare patient programs, as well as compounded semaglutide through partner pharmacies.',
      },
    ],
  },
  hims: {
    name: 'Hims',
    fullName: 'Hims GLP-1 Program',
    description: 'Compare MedAI vs Hims for GLP-1 weight loss prescriptions in Florida.',
    features: [
      { name: 'Monthly membership fee', medai: '$0', competitor: '$0', medaiWins: null },
      { name: 'GLP-1 compound cost', medai: 'Cash pharmacy pricing', competitor: '$199/mo', medaiWins: true },
      { name: 'Async Rx visit', medai: '$49', competitor: 'Included', medaiWins: null },
      { name: 'Branded GLP-1 access', medai: 'LillyDirect, NovoCare', competitor: 'Compound only', medaiWins: true },
      { name: 'Annual cost (compound)', medai: '~$1,996 + visits', competitor: '$2,388', medaiWins: true },
      { name: 'Pharmacy choice', medai: 'You choose', competitor: 'Hims only', medaiWins: true },
    ],
    faqs: [
      {
        question: 'How does MedAI compare to Hims for GLP-1?',
        answer: 'MedAI charges $49 per async visit and routes to your choice of cash pharmacy. Hims charges $199/month for compounded semaglutide. MedAI gives you access to both branded and compounded options.',
      },
      {
        question: 'Can I get branded Wegovy or Zepbound through MedAI?',
        answer: 'Yes. MedAI routes to LillyDirect (Zepbound) and NovoCare (Wegovy) patient programs. Hims offers only compounded semaglutide.',
      },
      {
        question: 'Which is more affordable for 12 months?',
        answer: 'It depends on your medication choice. For compounded semaglutide, MedAI\'s cash pharmacy pricing plus $49 visits is typically cheaper than Hims\' $199/month. For branded GLP-1s, MedAI is the only option.',
      },
    ],
  },
  callondoc: {
    name: 'CallOnDoc',
    fullName: 'CallOnDoc',
    description: 'Compare MedAI vs CallOnDoc for async telehealth prescriptions in Florida.',
    features: [
      { name: 'Async visit fee', medai: '$49', competitor: '$69.99', medaiWins: true },
      { name: 'Refill visit', medai: '$39', competitor: '$69.99', medaiWins: true },
      { name: 'Monthly membership', medai: '$0', competitor: '$0', medaiWins: null },
      { name: 'Cash pharmacy routing', medai: 'Yes - you choose', competitor: 'Limited', medaiWins: true },
      { name: 'GLP-1 routing', medai: 'LillyDirect, NovoCare, etc.', competitor: 'Partner pharmacies', medaiWins: true },
      { name: 'Florida licensed', medai: 'Yes', competitor: 'Yes', medaiWins: null },
    ],
    faqs: [
      {
        question: 'Is MedAI cheaper than CallOnDoc?',
        answer: 'Yes. MedAI charges $49 per async visit vs CallOnDoc\'s $69.99. For refills, MedAI is $39 vs CallOnDoc\'s $69.99.',
      },
      {
        question: 'What pharmacies does MedAI route to?',
        answer: 'MedAI routes to Cost Plus Drugs, Amazon Pharmacy, HealthWarehouse, LillyDirect, NovoCare, and your local Florida pharmacy. You choose where your prescription goes.',
      },
      {
        question: 'Does MedAI offer the same services as CallOnDoc?',
        answer: 'MedAI focuses on GLP-1 weight loss, hair loss, ED, acne, and maintenance refills. For these categories, MedAI offers lower prices and more pharmacy options.',
      },
    ],
  },
  telyrx: {
    name: 'TelyRx',
    fullName: 'TelyRx Telehealth',
    description: 'Compare MedAI vs TelyRx for async telehealth prescriptions in Florida.',
    features: [
      { name: 'Async visit fee', medai: '$49', competitor: 'Varies', medaiWins: true },
      { name: 'Monthly membership', medai: '$0', competitor: '$0', medaiWins: null },
      { name: 'GLP-1 access', medai: 'Branded + compound', competitor: 'Varies by state', medaiWins: true },
      { name: 'Cash pharmacy routing', medai: 'Multiple options', competitor: 'Partner pharmacies', medaiWins: true },
      { name: 'Florida focus', medai: 'Florida-first', competitor: 'Multi-state', medaiWins: null },
    ],
    faqs: [
      {
        question: 'How does MedAI compare to TelyRx?',
        answer: 'MedAI is a Florida-focused platform with $49 async visits and transparent cash pharmacy routing. We specialize in GLP-1, hair loss, ED, and acne treatments.',
      },
      {
        question: 'Which has better pharmacy options?',
        answer: 'MedAI routes to major cash pharmacies including Cost Plus Drugs, Amazon Pharmacy, LillyDirect, and NovoCare. This gives you more choices for the lowest medication prices.',
      },
    ],
  },
};

const ComparePage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const comparison = COMPARISONS[slug];

  useEffect(() => {
    if (!comparison) return;

    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'faq-schema';
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      url: `${LIVE_DOMAIN}/compare/${slug}`,
      mainEntity: comparison.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
    document.head.appendChild(script);

    return () => {
      const existing = document.getElementById('faq-schema');
      if (existing) existing.remove();
    };
  }, [comparison, slug]);

  if (!comparison) {
    return (
      <Container maxWidth="md" sx={{ py: 8, textAlign: 'center' }}>
        <Typography variant="h4" sx={{ mb: 2 }}>
          Comparison Not Found
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 4 }}>
          We don't have a comparison page for "{slug}". Check out our available comparisons:
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center', flexWrap: 'wrap' }}>
          {Object.keys(COMPARISONS).map((key) => (
            <Button key={key} variant="outlined" onClick={() => navigate(`/compare/${key}`)}>
              MedAI vs {COMPARISONS[key].name}
            </Button>
          ))}
        </Box>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 4, md: 8 } }}>
      <Typography
        sx={{
          fontSize: 12,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: 'secondary.main',
          mb: 1,
        }}
      >
        Florida Cash-Pay Rx Comparison
      </Typography>
      <Typography variant="h2" sx={{ mb: 2 }}>
        MedAI vs {comparison.fullName}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 4, maxWidth: 700 }}>
        {comparison.description}
      </Typography>

      <TableContainer component={Paper} sx={{ mb: 6 }}>
        <Table>
          <TableHead>
            <TableRow sx={{ bgcolor: 'primary.main' }}>
              <TableCell sx={{ color: 'primary.contrastText', fontWeight: 600 }}>Feature</TableCell>
              <TableCell sx={{ color: 'primary.contrastText', fontWeight: 600 }}>MedAI</TableCell>
              <TableCell sx={{ color: 'primary.contrastText', fontWeight: 600 }}>{comparison.name}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {comparison.features.map((feature, i) => (
              <TableRow key={i} sx={{ '&:nth-of-type(odd)': { bgcolor: 'action.hover' } }}>
                <TableCell>{feature.name}</TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    {feature.medaiWins === true && <Check sx={{ color: 'success.main', fontSize: 20 }} />}
                    {feature.medai}
                  </Box>
                </TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    {feature.medaiWins === true && <Close sx={{ color: 'error.main', fontSize: 20 }} />}
                    {feature.competitor}
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Typography variant="h4" sx={{ mb: 3 }}>
        Frequently Asked Questions
      </Typography>
      <Grid container spacing={3} sx={{ mb: 6 }}>
        {comparison.faqs.map((faq, i) => (
          <Grid item xs={12} key={i}>
            <Card sx={{ p: 3 }}>
              <Typography variant="h6" component="h3" sx={{ mb: 1 }}>
                {faq.question}
              </Typography>
              <Typography color="text.secondary">{faq.answer}</Typography>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Card sx={{ p: 4, bgcolor: 'primary.main', color: 'primary.contrastText', textAlign: 'center' }}>
        <Typography variant="h4" sx={{ mb: 2 }}>
          Ready to save with MedAI?
        </Typography>
        <Typography sx={{ mb: 3, opacity: 0.9 }}>
          $0 membership. $49 async visits. Cash pharmacy routing.
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button
            variant="contained"
            size="large"
            onClick={() => navigate('/intake/glp1')}
            sx={{ bgcolor: '#F4F7F6', color: '#0F1C1A', '&:hover': { bgcolor: '#FFFFFF' } }}
          >
            Start $49 GLP-1 Visit
          </Button>
          <Button
            variant="outlined"
            size="large"
            onClick={() => navigate('/memberships')}
            sx={{ borderColor: '#F4F7F6', color: '#F4F7F6' }}
          >
            View All Pricing
          </Button>
        </Box>
      </Card>

      <Box sx={{ mt: 6 }}>
        <Typography variant="h5" sx={{ mb: 2 }}>
          Other Comparisons
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          {Object.keys(COMPARISONS)
            .filter((key) => key !== slug)
            .map((key) => (
              <Button key={key} variant="outlined" onClick={() => navigate(`/compare/${key}`)}>
                MedAI vs {COMPARISONS[key].name}
              </Button>
            ))}
        </Box>
      </Box>
    </Container>
  );
};

export default ComparePage;
