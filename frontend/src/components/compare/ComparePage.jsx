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
const LAST_REVIEWED = 'Dec 2026';

const COMPARISONS = {
  ro: {
    name: 'Ro Body',
    fullName: 'Ro Body Program',
    description: 'Compare MedAI vs Ro Body for GLP-1 weight loss prescriptions in Florida.',
    features: [
      { name: 'Membership required', medai: 'No — $0 membership', competitor: 'Yes — Ro Body membership', medaiWins: true },
      { name: 'Published membership fee', medai: '$0', competitor: '$39 first month, then $149/mo monthly plan', medaiWins: true },
      { name: 'New async / program visit', medai: '$49', competitor: 'Included in membership', medaiWins: null },
      { name: 'GLP-1 medication', medai: 'Patient pays cash pharmacy price', competitor: 'Billed separately from membership', medaiWins: null },
      { name: 'Branded GLP-1 options', medai: 'Yes — LillyDirect, NovoCare, cash pharmacies', competitor: 'Yes — branded cash-pay GLP-1s', medaiWins: null },
      { name: 'Cancel anytime', medai: 'Yes — no commitment', competitor: 'Yes', medaiWins: null },
      { name: 'Florida licensed clinicians', medai: 'Yes', competitor: 'Yes', medaiWins: null },
      { name: 'Pharmacy choice', medai: 'You choose cash pharmacy', competitor: 'Ro fulfillment / cash-pay options', medaiWins: true },
    ],
    faqs: [
      {
        question: 'How does MedAI compare to Ro Body for GLP-1 prescriptions?',
        answer: 'MedAI charges $49 per new async visit and $39 per refill, with $0 monthly membership. Ro Body publishes a membership of $39 for the first month, then $149/month on the monthly plan, with medication billed separately. Last reviewed Dec 2026.',
      },
      {
        question: 'Is MedAI cheaper than Ro Body?',
        answer: 'It depends on visit frequency and the cash price of the medication. With the same medication cost, MedAI patients pay per visit instead of a monthly membership. Compare current fees on each site before you enroll.',
      },
      {
        question: 'Does MedAI offer branded GLP-1 medications?',
        answer: 'Yes. MedAI can route branded GLP-1 prescriptions to cash-pay options such as LillyDirect and NovoCare. Ro Body also offers branded GLP-1 medications. A prescription is never guaranteed.',
      },
    ],
  },
  hims: {
    name: 'Hims',
    fullName: 'Hims GLP-1 Program',
    description: 'Compare MedAI vs Hims for GLP-1 weight loss prescriptions in Florida.',
    features: [
      { name: 'Membership required', medai: 'No — $0 membership', competitor: 'Yes — Care+ Weight Loss required', medaiWins: true },
      { name: 'Published program fee', medai: '$0 membership; $49 visit / $39 refill', competitor: '$39 first month, then $149/mo', medaiWins: true },
      { name: 'GLP-1 medication', medai: 'Patient pays cash pharmacy price', competitor: 'Billed separately from Care+', medaiWins: null },
      { name: 'Branded GLP-1 access', medai: 'LillyDirect, NovoCare, cash pharmacies', competitor: 'Yes — branded options including Wegovy and Glemway', medaiWins: null },
      { name: 'Pharmacy choice', medai: 'You choose', competitor: 'Hims partner pharmacies; transfer-out available', medaiWins: true },
    ],
    faqs: [
      {
        question: 'How does MedAI compare to Hims for GLP-1?',
        answer: 'MedAI charges $49 per new async visit and $39 per refill, with no membership. Hims requires an active Care+ Weight Loss plan ($39 for the first month, then $149/month) and bills medication separately. Last reviewed Dec 2026.',
      },
      {
        question: 'Can I get branded Wegovy, Zepbound, or Glemway through MedAI?',
        answer: 'MedAI can route branded GLP-1 prescriptions to cash-pay pharmacies such as LillyDirect and NovoCare when a clinician determines treatment is appropriate. Hims also offers branded GLP-1 options, including Wegovy and Glemway.',
      },
      {
        question: 'Which is more affordable for 12 months?',
        answer: 'Use the same medication cash price for both, then compare fees. MedAI has no membership. Hims Care+ is a monthly plan. Confirm current prices on each site; they change.',
      },
    ],
  },
  callondoc: {
    name: 'CallOnDoc',
    fullName: 'CallOnDoc',
    description: 'Compare MedAI vs CallOnDoc for async telehealth prescriptions in Florida.',
    features: [
      { name: 'Membership required', medai: 'No', competitor: 'No for a one-time visit', medaiWins: null },
      { name: 'Branded GLP-1 visit fee', medai: '$49', competitor: '$75 published visit price', medaiWins: true },
      { name: 'Refill visit', medai: '$39', competitor: 'See CallOnDoc current visit pricing', medaiWins: null },
      { name: 'Monthly membership', medai: '$0', competitor: 'Optional membership plans exist', medaiWins: null },
      { name: 'Cash pharmacy routing', medai: 'Yes — you choose', competitor: 'Pharmacy pickup or home delivery options', medaiWins: true },
      { name: 'GLP-1 routing', medai: 'LillyDirect, NovoCare, cash pharmacies', competitor: 'Brand-name pickup or compounded delivery plans', medaiWins: null },
      { name: 'Florida licensed', medai: 'Yes', competitor: 'Multi-state telehealth', medaiWins: null },
    ],
    faqs: [
      {
        question: 'How do MedAI and CallOnDoc visit fees compare?',
        answer: 'MedAI charges $49 per new async visit and $39 per refill. CallOnDoc lists branded GLP-1 visits such as Wegovy at $75, with medication paid separately at the pharmacy. Last reviewed Dec 2026.',
      },
      {
        question: 'What pharmacies does MedAI route to?',
        answer: 'MedAI routes to Cost Plus Drugs, Amazon Pharmacy, HealthWarehouse, LillyDirect, NovoCare, and your local Florida pharmacy. You choose where your prescription goes.',
      },
      {
        question: 'Does MedAI offer the same services as CallOnDoc?',
        answer: 'MedAI focuses on GLP-1 weight loss, hair loss, ED, acne, and maintenance refills for Florida patients. CallOnDoc offers a wider set of cash-pay visits.',
      },
    ],
  },
  telyrx: {
    name: 'TelyRx',
    fullName: 'TelyRx Telehealth',
    description: 'Compare MedAI vs TelyRx for async telehealth prescriptions in Florida.',
    features: [
      { name: 'Membership required', medai: 'No — $0 membership', competitor: 'Check TelyRx current terms', medaiWins: null },
      { name: 'Async visit fee', medai: '$49 new visit / $39 refill', competitor: 'Varies by visit type', medaiWins: null },
      { name: 'GLP-1 access', medai: 'Branded cash-pay routing', competitor: 'Varies by state and product', medaiWins: null },
      { name: 'Cash pharmacy routing', medai: 'Multiple cash pharmacies', competitor: 'Partner pharmacies', medaiWins: null },
      { name: 'Florida focus', medai: 'Florida-only async Rx', competitor: 'Multi-state', medaiWins: null },
    ],
    faqs: [
      {
        question: 'How does MedAI compare to TelyRx?',
        answer: 'MedAI is a Florida-focused platform with $49 async visits, $39 refills, no required membership, and cash pharmacy routing. Confirm TelyRx fees and medication options on their site. Last reviewed Dec 2026.',
      },
      {
        question: 'Which pharmacies can MedAI use?',
        answer: 'MedAI routes to cash pharmacies including Cost Plus Drugs, Amazon Pharmacy, LillyDirect, and NovoCare. You choose where the prescription is sent.',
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
      <Typography color="text.secondary" sx={{ mb: 1, maxWidth: 700 }}>
        {comparison.description}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 4, maxWidth: 700, fontSize: 14 }}>
        Last reviewed {LAST_REVIEWED}. Competitor fees and formularies change; confirm current terms on the other company&apos;s site.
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
          Ready to start a visit with MedAI?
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
export { COMPARISONS };
