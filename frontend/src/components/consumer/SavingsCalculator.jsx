import React, { useMemo, useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Container,
  Grid,
  Slider,
  Typography,
} from '@mui/material';
import { TrendingDown } from '@mui/icons-material';
import {
  COMPETITOR_FEE_NOTES,
  DEFAULT_CALCULATOR_INPUTS,
  MEDAI_FEES,
  PRICE_AS_OF,
  SELF_PAY_PRICE_NOTES,
  calculateAnnualCosts,
} from '../../utils/savingsCalculator';

const formatMoney = (value) =>
  `$${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

const SavingsCalculator = ({ sx } = {}) => {
  const [monthsOnMedication, setMonthsOnMedication] = useState(DEFAULT_CALCULATOR_INPUTS.monthsOnMedication);
  const [refillVisits, setRefillVisits] = useState(DEFAULT_CALCULATOR_INPUTS.refillVisits);
  const [pharmacyCostPerMonth, setPharmacyCostPerMonth] = useState(
    DEFAULT_CALCULATOR_INPUTS.pharmacyCostPerMonth,
  );

  const savings = useMemo(
    () => calculateAnnualCosts({ monthsOnMedication, refillVisits, pharmacyCostPerMonth }),
    [monthsOnMedication, refillVisits, pharmacyCostPerMonth],
  );

  const cards = [
    { key: 'medai', highlight: true, savings: 0 },
    { key: 'hims', highlight: false, savings: savings.vsHims },
    { key: 'ro', highlight: false, savings: savings.vsRo },
    { key: 'callondoc', highlight: false, savings: savings.vsCallondoc },
  ];

  return (
    <Box sx={{ bgcolor: '#0F1C1A', color: '#F4F7F6', py: { xs: 8, md: 10 }, ...sx }}>
      <Container maxWidth="lg">
        <Typography variant="h3" sx={{ mb: 1, fontSize: { xs: '2rem', md: '2.5rem' } }}>
          Annual Savings Calculator
        </Typography>
        <Typography sx={{ opacity: 0.7, mb: 2, maxWidth: 720 }}>
          Same medication cash price for every provider. Totals below add that shared pharmacy
          cost to each company&apos;s visit or membership fees, so the difference is the fee model.
        </Typography>
        <Typography variant="caption" sx={{ opacity: 0.6, display: 'block', mb: 5, maxWidth: 720 }}>
          Default scenario: 12 months of branded GLP-1 self-pay at LillyDirect Zepbound vials from
          $299/mo, one ${MEDAI_FEES.newVisit} MedAI visit, and {DEFAULT_CALCULATOR_INPUTS.refillVisits}{' '}
          ${MEDAI_FEES.refill} 90-day refills. Prices as of {PRICE_AS_OF}.
        </Typography>

        <Grid container spacing={4}>
          <Grid item xs={12} md={5}>
            <Box sx={{ mb: 4 }}>
              <Typography gutterBottom>Months on medication: {monthsOnMedication}</Typography>
              <Slider
                value={monthsOnMedication}
                min={1}
                max={12}
                step={1}
                onChange={(_, v) => setMonthsOnMedication(v)}
                sx={{ color: '#7EC8A3' }}
              />
            </Box>
            <Box sx={{ mb: 4 }}>
              <Typography gutterBottom>90-day refill visits: {refillVisits}</Typography>
              <Slider
                value={refillVisits}
                min={0}
                max={12}
                step={1}
                onChange={(_, v) => setRefillVisits(v)}
                sx={{ color: '#7EC8A3' }}
              />
            </Box>
            <Box sx={{ mb: 4 }}>
              <Typography gutterBottom>
                Shared monthly medication cost: ${pharmacyCostPerMonth}
              </Typography>
              <Slider
                value={pharmacyCostPerMonth}
                min={50}
                max={800}
                step={1}
                onChange={(_, v) => setPharmacyCostPerMonth(v)}
                sx={{ color: '#7EC8A3' }}
              />
              <Typography variant="caption" sx={{ opacity: 0.7, display: 'block', mt: 1 }}>
                Self-pay cash prices as of {PRICE_AS_OF}. The same monthly amount is applied to
                MedAI, Hims, Ro, and CallOnDoc.
              </Typography>
              <Box component="ul" sx={{ m: 0, mt: 1, pl: 2, opacity: 0.65 }}>
                {SELF_PAY_PRICE_NOTES.map((note) => (
                  <Typography component="li" variant="caption" key={note.label} sx={{ display: 'list-item' }}>
                    {note.label}: {note.detail}{' '}
                    <Box
                      component="a"
                      href={note.source}
                      target="_blank"
                      rel="noopener noreferrer"
                      sx={{ color: 'inherit', textDecoration: 'underline' }}
                    >
                      Source
                    </Box>
                  </Typography>
                ))}
              </Box>
            </Box>
          </Grid>

          <Grid item xs={12} md={7}>
            <Grid container spacing={2}>
              {cards.map((item) => {
                const provider = savings.providers[item.key];
                return (
                  <Grid item xs={6} sm={3} key={item.key}>
                    <Card
                      sx={{
                        bgcolor: item.highlight ? '#7EC8A3' : 'rgba(255,255,255,0.08)',
                        color: item.highlight ? '#0F1C1A' : '#F4F7F6',
                        height: '100%',
                      }}
                    >
                      <CardContent sx={{ textAlign: 'center' }}>
                        <Typography variant="overline" sx={{ opacity: 0.8 }}>
                          {provider.name}
                        </Typography>
                        <Typography
                          sx={{
                            fontFamily: '"Instrument Serif", Georgia, serif',
                            fontSize: '2rem',
                            lineHeight: 1.2,
                          }}
                        >
                          {formatMoney(provider.total)}
                        </Typography>
                        <Typography variant="caption" sx={{ opacity: 0.7, display: 'block' }}>
                          / year
                        </Typography>
                        <Typography variant="caption" sx={{ opacity: 0.75, display: 'block', mt: 1 }}>
                          Fees {formatMoney(provider.fees)}
                        </Typography>
                        <Typography variant="caption" sx={{ opacity: 0.75, display: 'block' }}>
                          Meds {formatMoney(provider.medication)}
                        </Typography>
                        {item.savings > 0 && (
                          <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                            <TrendingDown sx={{ fontSize: 16 }} />
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              Save {formatMoney(item.savings)}
                            </Typography>
                          </Box>
                        )}
                      </CardContent>
                    </Card>
                  </Grid>
                );
              })}
            </Grid>
            <Typography variant="caption" sx={{ opacity: 0.55, display: 'block', mt: 2 }}>
              MedAI: $0 membership, ${MEDAI_FEES.newVisit} new visit, ${MEDAI_FEES.refill} refill, $
              {MEDAI_FEES.multiMedBundle} multi-med bundle. Patient pays the pharmacy directly.
              Hims: {COMPETITOR_FEE_NOTES.hims.summary} ({COMPETITOR_FEE_NOTES.hims.sourceLabel}).
              Ro Body: {COMPETITOR_FEE_NOTES.ro.summary} ({COMPETITOR_FEE_NOTES.ro.sourceLabel}).
              CallOnDoc: {COMPETITOR_FEE_NOTES.callondoc.summary} ({COMPETITOR_FEE_NOTES.callondoc.sourceLabel}).
              Medication totals use {monthsOnMedication} × ${pharmacyCostPerMonth}.
            </Typography>
          </Grid>
        </Grid>
      </Container>
    </Box>
  );
};

export default SavingsCalculator;
