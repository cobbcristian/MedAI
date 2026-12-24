import React from 'react';
import {
  Container,
  Typography,
  Box,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Button,
  Grid,
  Card,
  CardContent,
  Chip,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Accordion,
  AccordionSummary,
  AccordionDetails
} from '@mui/material';
import {
  CheckCircle,
  Cancel,
  ArrowForward,
  ExpandMore
} from '@mui/icons-material';
import { useParams, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';

const COMPARISON_DATA = {
  'medai-vs-hims': {
    title: 'MedAI vs Hims',
    metaTitle: 'MedAI vs Hims 2024 | Florida Telehealth Comparison',
    metaDescription: 'Compare MedAI and Hims for online prescriptions in Florida. MedAI offers $49 flat-fee visits with no monthly subscription vs Hims subscription model.',
    competitor: 'Hims',
    comparisons: [
      { feature: 'Visit Fee', medai: '$49 flat fee', competitor: '$0 (bundled)', winner: 'tie' },
      { feature: 'Monthly Subscription', medai: 'None required', competitor: '$15-$299/mo required', winner: 'medai' },
      { feature: 'GLP-1 (Brand)', medai: 'Yes (Zepbound, Wegovy)', competitor: 'No (compounds only)', winner: 'medai' },
      { feature: 'Pharmacy Choice', medai: 'Your choice (Cost Plus, Amazon, etc.)', competitor: 'Hims pharmacy only', winner: 'medai' },
      { feature: 'Hair Loss Meds', medai: '$9-15/mo via cash pharmacy', competitor: '$23/mo subscription', winner: 'medai' },
      { feature: 'ED Meds', medai: '$10-20/mo via cash pharmacy', competitor: '$20-65/mo subscription', winner: 'medai' },
      { feature: 'Tretinoin', medai: '$18/mo via cash pharmacy', competitor: '$30/mo subscription', winner: 'medai' },
      { feature: 'No Tracking Pixels', medai: 'Yes', competitor: 'No', winner: 'medai' },
      { feature: 'State Coverage', medai: 'Florida only (for now)', competitor: 'Most states', winner: 'competitor' }
    ],
    faqs: [
      {
        question: 'Is MedAI cheaper than Hims?',
        answer: 'For most medications, yes. MedAI charges a one-time $49 visit fee and routes prescriptions to ultra-low-cost cash pharmacies like Cost Plus Drugs. There is no monthly subscription required. Hims bundles visit costs into monthly subscriptions that typically run $15-$299/month depending on the product.'
      },
      {
        question: 'Does MedAI offer GLP-1 medications like Hims?',
        answer: 'MedAI prescribes brand GLP-1 medications (Zepbound via LillyDirect, Wegovy via NovoCare). Hims offers compounded semaglutide, which is not FDA-approved as a branded product. If you want brand GLP-1s with manufacturer savings programs, MedAI is the better choice.'
      },
      {
        question: 'Can I cancel anytime with MedAI?',
        answer: 'MedAI has no subscription to cancel - you pay per visit. The optional MedAI Pass ($9/mo) can be cancelled anytime with one click.'
      }
    ]
  },
  'medai-vs-ro': {
    title: 'MedAI vs Ro',
    metaTitle: 'MedAI vs Ro 2024 | Online Prescription Comparison',
    metaDescription: 'Compare MedAI and Ro for telehealth in Florida. MedAI: $49 flat visits, your pharmacy choice. Ro: subscription model with bundled pharmacy.',
    competitor: 'Ro',
    comparisons: [
      { feature: 'Visit Fee', medai: '$49 flat fee', competitor: '$0 (bundled)', winner: 'tie' },
      { feature: 'Monthly Subscription', medai: 'None required', competitor: 'Required for most products', winner: 'medai' },
      { feature: 'GLP-1 (Brand)', medai: 'Yes (Zepbound, Wegovy)', competitor: 'Compounds only', winner: 'medai' },
      { feature: 'Pharmacy Choice', medai: 'Your choice', competitor: 'Ro pharmacy only', winner: 'medai' },
      { feature: 'Body Program (GLP-1)', medai: 'N/A', competitor: '$149/mo compound', winner: 'medai' },
      { feature: 'Hair Loss', medai: '$9-15/mo cash pharmacy', competitor: '$15-20/mo subscription', winner: 'medai' },
      { feature: 'ED Meds', medai: '$10-20/mo cash pharmacy', competitor: '$20/mo subscription', winner: 'medai' },
      { feature: 'State Coverage', medai: 'Florida only', competitor: 'Most states', winner: 'competitor' }
    ],
    faqs: [
      {
        question: 'What is the difference between MedAI and Ro?',
        answer: 'MedAI operates on a pay-per-visit model ($49 flat fee) with no required subscriptions, letting you choose your own pharmacy. Ro uses a subscription model where medications are bundled and shipped from their pharmacy.'
      },
      {
        question: 'Does Ro offer brand GLP-1s?',
        answer: 'Ro Body offers compounded semaglutide and tirzepatide, not brand medications. MedAI prescribes brand Zepbound and Wegovy with routing to LillyDirect and NovoCare savings programs.'
      }
    ]
  },
  'medai-vs-callondoc': {
    title: 'MedAI vs CallOnDoc',
    metaTitle: 'MedAI vs CallOnDoc 2024 | Async Telehealth Comparison',
    metaDescription: 'Compare MedAI and CallOnDoc for async prescriptions. MedAI $49 visits vs CallOnDoc $69.99. Both offer pay-per-visit models.',
    competitor: 'CallOnDoc',
    comparisons: [
      { feature: 'Standard Visit Fee', medai: '$49', competitor: '$69.99', winner: 'medai' },
      { feature: 'Simple Refill Fee', medai: '$39', competitor: '$49.99', winner: 'medai' },
      { feature: 'Monthly Subscription', medai: 'None required', competitor: 'None required', winner: 'tie' },
      { feature: 'GLP-1 Prescribing', medai: 'Yes (brand)', competitor: 'Yes (brand)', winner: 'tie' },
      { feature: 'Pharmacy Choice', medai: 'Your choice', competitor: 'Your choice', winner: 'tie' },
      { feature: 'Cash Pharmacy Routing', medai: 'Built-in Cost Plus/Amazon routing', competitor: 'Manual selection', winner: 'medai' },
      { feature: 'Response Time', medai: '24 hours', competitor: '1-2 hours', winner: 'competitor' },
      { feature: 'State Coverage', medai: 'Florida only', competitor: 'Multiple states', winner: 'competitor' }
    ],
    faqs: [
      {
        question: 'Is MedAI cheaper than CallOnDoc?',
        answer: 'Yes, MedAI charges $49 for standard visits vs CallOnDoc\'s $69.99. For simple refills, MedAI is $39 vs CallOnDoc\'s $49.99.'
      },
      {
        question: 'Which is faster - MedAI or CallOnDoc?',
        answer: 'CallOnDoc typically offers faster response times (1-2 hours vs MedAI\'s 24-hour standard). If speed is your priority, CallOnDoc may be better. If cost is your priority, MedAI saves $20+ per visit.'
      }
    ]
  },
  'florida-cash-pay-pharmacy-guide': {
    title: 'Florida Cash-Pay Pharmacy Guide',
    metaTitle: 'Best Cash-Pay Pharmacies in Florida 2024 | No Insurance Needed',
    metaDescription: 'Complete guide to cash-pay pharmacies in Florida. Compare Cost Plus Drugs, Amazon Pharmacy, HealthWarehouse, LillyDirect, and NovoCare pricing.',
    competitor: null,
    isGuide: true,
    sections: [
      {
        title: 'Cost Plus Drugs',
        content: 'Mark Cuban\'s transparent pharmacy with cost-plus pricing. See the exact manufacturer cost plus a 15% margin plus $5 pharmacy fee. Best for: generic medications, transparent pricing.',
        url: 'https://costplusdrugs.com'
      },
      {
        title: 'Amazon Pharmacy / RxPass',
        content: 'Amazon\'s pharmacy service offers RxPass - $5/month for 80+ generic medications with Prime. Best for: Prime members, generic maintenance meds.',
        url: 'https://pharmacy.amazon.com'
      },
      {
        title: 'HealthWarehouse',
        content: 'Licensed US online pharmacy with competitive generic pricing. Ships nationwide. Best for: generic medications, 90-day supplies.',
        url: 'https://healthwarehouse.com'
      },
      {
        title: 'LillyDirect (Zepbound)',
        content: 'Eli Lilly\'s direct-to-patient program for Zepbound (tirzepatide). Offers vial pricing starting around $549/month. Best for: brand Zepbound without insurance.',
        url: 'https://lillydirect.com'
      },
      {
        title: 'NovoCare (Wegovy)',
        content: 'Novo Nordisk\'s patient savings program for Wegovy. Eligible patients can pay as low as $0-$500/month depending on eligibility. Best for: brand Wegovy savings.',
        url: 'https://novocare.com'
      }
    ],
    faqs: [
      {
        question: 'What is a cash-pay pharmacy?',
        answer: 'A cash-pay pharmacy offers transparent pricing without insurance. You pay the actual cost of medications, often much lower than insurance copays for generics. MedAI routes prescriptions to these pharmacies to save you money.'
      },
      {
        question: 'How much can I save with cash-pay pharmacies?',
        answer: 'Savings vary by medication. Generic finasteride costs $9/month at Cost Plus vs $23+/month via subscription telehealth. Generic tadalafil costs $15/month vs $65+/month at retail. Brand GLP-1s via LillyDirect/NovoCare often beat insurance prices.'
      },
      {
        question: 'Can I use my insurance at cash-pay pharmacies?',
        answer: 'Some cash-pay pharmacies (like Amazon Pharmacy) accept insurance. However, for many generics, the cash price is lower than your insurance copay. Compare before using insurance.'
      }
    ]
  }
};

const ComparisonPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();
  const data = COMPARISON_DATA[slug];

  if (!data) {
    return (
      <Container maxWidth="md" sx={{ py: 4, textAlign: 'center' }}>
        <Typography variant="h4">Page not found</Typography>
        <Button onClick={() => navigate('/home')}>Return Home</Button>
      </Container>
    );
  }

  const jsonLdFaq = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": data.faqs?.map(faq => ({
      "@type": "Question",
      "name": faq.question,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": faq.answer
      }
    }))
  };

  return (
    <>
      <Helmet>
        <title>{data.metaTitle}</title>
        <meta name="description" content={data.metaDescription} />
        <link rel="canonical" href={`https://medai.health/compare/${slug}`} />
        <script type="application/ld+json">
          {JSON.stringify(jsonLdFaq)}
        </script>
      </Helmet>

      <Box sx={{ bgcolor: 'primary.main', color: 'white', py: 6 }}>
        <Container maxWidth="lg">
          <Typography variant="h3" component="h1" sx={{ fontWeight: 'bold', mb: 2 }}>
            {data.title}
          </Typography>
          <Typography variant="h6" sx={{ opacity: 0.9 }}>
            {data.isGuide 
              ? 'Your complete guide to saving on prescriptions in Florida'
              : `Honest comparison of MedAI vs ${data.competitor} for Florida telehealth`
            }
          </Typography>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ py: 6 }}>
        {/* Comparison Table (if applicable) */}
        {data.comparisons && (
          <>
            <Typography variant="h4" component="h2" sx={{ fontWeight: 'bold', mb: 3 }}>
              Feature Comparison
            </Typography>
            <TableContainer component={Paper} sx={{ mb: 6 }}>
              <Table>
                <TableHead>
                  <TableRow sx={{ bgcolor: 'grey.100' }}>
                    <TableCell sx={{ fontWeight: 'bold' }}>Feature</TableCell>
                    <TableCell sx={{ fontWeight: 'bold', bgcolor: 'primary.light', color: 'white' }}>
                      MedAI
                    </TableCell>
                    <TableCell sx={{ fontWeight: 'bold' }}>{data.competitor}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {data.comparisons.map((row, i) => (
                    <TableRow key={i}>
                      <TableCell>{row.feature}</TableCell>
                      <TableCell sx={{ bgcolor: row.winner === 'medai' ? 'success.light' : 'transparent' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {row.winner === 'medai' && <CheckCircle color="success" fontSize="small" />}
                          {row.medai}
                        </Box>
                      </TableCell>
                      <TableCell sx={{ bgcolor: row.winner === 'competitor' ? 'success.light' : 'transparent' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {row.winner === 'competitor' && <CheckCircle color="success" fontSize="small" />}
                          {row.competitor}
                        </Box>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}

        {/* Guide Sections (if applicable) */}
        {data.sections && (
          <>
            <Typography variant="h4" component="h2" sx={{ fontWeight: 'bold', mb: 3 }}>
              Cash-Pay Pharmacy Options
            </Typography>
            <Grid container spacing={3} sx={{ mb: 6 }}>
              {data.sections.map((section, i) => (
                <Grid item xs={12} md={6} key={i}>
                  <Card sx={{ height: '100%' }}>
                    <CardContent>
                      <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 1 }}>
                        {section.title}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        {section.content}
                      </Typography>
                      {section.url && (
                        <Button 
                          href={section.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          size="small"
                        >
                          Visit Website →
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
          </>
        )}

        {/* FAQs */}
        {data.faqs && (
          <>
            <Typography variant="h4" component="h2" sx={{ fontWeight: 'bold', mb: 3 }}>
              Frequently Asked Questions
            </Typography>
            {data.faqs.map((faq, i) => (
              <Accordion key={i} sx={{ mb: 1 }}>
                <AccordionSummary expandIcon={<ExpandMore />}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    {faq.question}
                  </Typography>
                </AccordionSummary>
                <AccordionDetails>
                  <Typography variant="body2" color="text.secondary">
                    {faq.answer}
                  </Typography>
                </AccordionDetails>
              </Accordion>
            ))}
          </>
        )}

        {/* CTA */}
        <Paper sx={{ p: 4, mt: 6, textAlign: 'center', bgcolor: 'primary.light' }}>
          <Typography variant="h5" sx={{ fontWeight: 'bold', mb: 2 }}>
            Ready to try MedAI?
          </Typography>
          <Typography variant="body1" sx={{ mb: 3 }}>
            Start your $49 async Rx visit today. No membership required.
          </Typography>
          <Button
            variant="contained"
            color="primary"
            size="large"
            onClick={() => navigate('/intake')}
            endIcon={<ArrowForward />}
          >
            Start Your Visit
          </Button>
        </Paper>
      </Container>
    </>
  );
};

export default ComparisonPage;
