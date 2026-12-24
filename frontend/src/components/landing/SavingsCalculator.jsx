import React, { useState, useMemo } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Typography,
  Box,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Paper,
  Chip,
  Divider,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Alert
} from '@mui/material';
import {
  Close,
  TrendingDown,
  CheckCircle,
  LocalPharmacy,
  Calculate
} from '@mui/icons-material';

const MEDICATION_CATEGORIES = {
  glp1: {
    name: 'GLP-1 (Zepbound/Wegovy)',
    medications: [
      { 
        name: 'Zepbound (tirzepatide) via LillyDirect',
        medaiVisit: 49,
        medaiMedCost: 549, // LillyDirect vial pricing per month
        medaiTotal: 598,
        competitors: {
          'Hims': { visitCost: 0, medCost: 0, bundledMonthly: 299, note: 'Compound only, not brand' },
          'Ro Body': { visitCost: 0, medCost: 0, bundledMonthly: 149, note: 'Compound only, not brand' },
          'CallOnDoc': { visitCost: 69.99, medCost: 850, bundledMonthly: null, note: 'Brand Rx' },
          'TelyRx': { visitCost: 75, medCost: 900, bundledMonthly: null, note: 'Brand Rx' }
        },
        annualComparison: true
      },
      {
        name: 'Wegovy (semaglutide) via NovoCare',
        medaiVisit: 49,
        medaiMedCost: 500, // NovoCare savings program per month
        medaiTotal: 549,
        competitors: {
          'Hims': { visitCost: 0, medCost: 0, bundledMonthly: 299, note: 'Compound only, not brand' },
          'Ro Body': { visitCost: 0, medCost: 0, bundledMonthly: 149, note: 'Compound only, not brand' },
          'CallOnDoc': { visitCost: 69.99, medCost: 800, bundledMonthly: null, note: 'Brand Rx' },
          'TelyRx': { visitCost: 75, medCost: 850, bundledMonthly: null, note: 'Brand Rx' }
        },
        annualComparison: true
      }
    ]
  },
  hairLoss: {
    name: 'Hair Loss',
    medications: [
      {
        name: 'Finasteride 1mg (generic)',
        medaiVisit: 49,
        medaiMedCost: 9, // Cost Plus / Amazon
        medaiTotal: 58,
        competitors: {
          'Hims': { visitCost: 0, medCost: 0, bundledMonthly: 23, note: 'Monthly subscription' },
          'Ro': { visitCost: 0, medCost: 0, bundledMonthly: 15, note: 'Monthly subscription' },
          'Keeps': { visitCost: 0, medCost: 0, bundledMonthly: 25, note: 'Monthly subscription' },
          'GoodRx Care': { visitCost: 19, medCost: 10, bundledMonthly: null, note: 'Per visit' }
        },
        annualComparison: true
      },
      {
        name: 'Oral Minoxidil 2.5mg',
        medaiVisit: 49,
        medaiMedCost: 12, // Cost Plus
        medaiTotal: 61,
        competitors: {
          'Hims': { visitCost: 0, medCost: 0, bundledMonthly: 29, note: 'Monthly subscription' },
          'Ro': { visitCost: 0, medCost: 0, bundledMonthly: 20, note: 'Monthly subscription' },
          'Keeps': { visitCost: 0, medCost: 0, bundledMonthly: 25, note: 'Add-on' },
          'GoodRx Care': { visitCost: 19, medCost: 15, bundledMonthly: null, note: 'Per visit' }
        },
        annualComparison: true
      }
    ]
  },
  ed: {
    name: 'ED Treatment',
    medications: [
      {
        name: 'Tadalafil 5mg daily (generic Cialis)',
        medaiVisit: 49,
        medaiMedCost: 15, // Cost Plus 90-day
        medaiTotal: 64,
        competitors: {
          'Hims': { visitCost: 0, medCost: 0, bundledMonthly: 30, note: 'Monthly subscription' },
          'Ro': { visitCost: 0, medCost: 0, bundledMonthly: 20, note: 'Monthly subscription' },
          'BlueChew': { visitCost: 0, medCost: 0, bundledMonthly: 65, note: 'Monthly subscription' },
          'GoodRx Care': { visitCost: 19, medCost: 20, bundledMonthly: null, note: 'Per visit' }
        },
        annualComparison: true
      },
      {
        name: 'Sildenafil 50mg PRN (generic Viagra)',
        medaiVisit: 49,
        medaiMedCost: 10, // Cost Plus for 30 tabs
        medaiTotal: 59,
        competitors: {
          'Hims': { visitCost: 0, medCost: 0, bundledMonthly: 25, note: 'Monthly subscription' },
          'Ro': { visitCost: 0, medCost: 0, bundledMonthly: 20, note: 'Monthly subscription' },
          'BlueChew': { visitCost: 0, medCost: 0, bundledMonthly: 30, note: 'Monthly subscription' },
          'GoodRx Care': { visitCost: 19, medCost: 15, bundledMonthly: null, note: 'Per visit' }
        },
        annualComparison: true
      }
    ]
  },
  skincare: {
    name: 'Acne & Skincare',
    medications: [
      {
        name: 'Tretinoin 0.025% cream',
        medaiVisit: 49,
        medaiMedCost: 18, // Cost Plus / Amazon
        medaiTotal: 67,
        competitors: {
          'Curology': { visitCost: 0, medCost: 0, bundledMonthly: 30, note: 'Custom formula subscription' },
          'Apostrophe': { visitCost: 20, medCost: 0, bundledMonthly: 25, note: 'Monthly subscription' },
          'Nurx': { visitCost: 0, medCost: 0, bundledMonthly: 30, note: 'Monthly subscription' },
          'GoodRx Care': { visitCost: 19, medCost: 20, bundledMonthly: null, note: 'Per visit' }
        },
        annualComparison: true
      }
    ]
  }
};

const SavingsCalculator = ({ open, onClose }) => {
  const [selectedCategory, setSelectedCategory] = useState('hairLoss');
  const [selectedMedIndex, setSelectedMedIndex] = useState(0);

  const category = MEDICATION_CATEGORIES[selectedCategory];
  const medication = category?.medications[selectedMedIndex];

  const calculateAnnualSavings = useMemo(() => {
    if (!medication) return null;

    const medaiAnnual = medication.annualComparison 
      ? (medication.medaiVisit * 4) + (medication.medaiMedCost * 12) // 4 visits/year + 12 months meds
      : medication.medaiTotal;

    const competitorSavings = Object.entries(medication.competitors).map(([name, data]) => {
      let annualCost;
      if (data.bundledMonthly) {
        annualCost = data.bundledMonthly * 12;
      } else {
        annualCost = medication.annualComparison 
          ? (data.visitCost * 4) + (data.medCost * 12)
          : data.visitCost + data.medCost;
      }
      return {
        name,
        annualCost,
        savings: annualCost - medaiAnnual,
        note: data.note
      };
    });

    return {
      medaiAnnual,
      competitors: competitorSavings.sort((a, b) => b.savings - a.savings)
    };
  }, [medication]);

  const maxSavings = calculateAnnualSavings?.competitors[0]?.savings || 0;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Calculate color="primary" />
            <Typography variant="h6" component="span">
              Annual Savings Calculator
            </Typography>
          </Box>
          <IconButton onClick={onClose} size="small">
            <Close />
          </IconButton>
        </Box>
      </DialogTitle>
      <DialogContent>
        <Grid container spacing={3}>
          {/* Selection Controls */}
          <Grid item xs={12} sm={6}>
            <FormControl fullWidth>
              <InputLabel>Treatment Category</InputLabel>
              <Select
                value={selectedCategory}
                label="Treatment Category"
                onChange={(e) => {
                  setSelectedCategory(e.target.value);
                  setSelectedMedIndex(0);
                }}
              >
                {Object.entries(MEDICATION_CATEGORIES).map(([key, cat]) => (
                  <MenuItem key={key} value={key}>{cat.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={6}>
            <FormControl fullWidth>
              <InputLabel>Medication</InputLabel>
              <Select
                value={selectedMedIndex}
                label="Medication"
                onChange={(e) => setSelectedMedIndex(e.target.value)}
              >
                {category?.medications.map((med, i) => (
                  <MenuItem key={i} value={i}>{med.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          {/* Savings Summary */}
          {maxSavings > 0 && (
            <Grid item xs={12}>
              <Alert 
                severity="success" 
                icon={<TrendingDown />}
                sx={{ 
                  bgcolor: 'success.light', 
                  '& .MuiAlert-message': { width: '100%' }
                }}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    Save up to ${maxSavings.toLocaleString()}/year with MedAI
                  </Typography>
                  <Chip 
                    label={`MedAI: $${calculateAnnualSavings?.medaiAnnual}/yr`} 
                    color="success" 
                    sx={{ fontWeight: 'bold' }}
                  />
                </Box>
              </Alert>
            </Grid>
          )}

          {/* MedAI Breakdown */}
          <Grid item xs={12} md={5}>
            <Paper sx={{ p: 3, bgcolor: 'primary.main', color: 'white', height: '100%' }}>
              <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 2 }}>
                MedAI Cost Breakdown
              </Typography>
              <Box sx={{ mb: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                  <Typography>Flat visit fee</Typography>
                  <Typography sx={{ fontWeight: 'bold' }}>${medication?.medaiVisit}</Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                  <Typography>Medication (cash pharmacy)</Typography>
                  <Typography sx={{ fontWeight: 'bold' }}>${medication?.medaiMedCost}/mo</Typography>
                </Box>
                <Divider sx={{ my: 1, bgcolor: 'rgba(255,255,255,0.3)' }} />
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>
                    Annual Total
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 'bold' }}>
                    ${calculateAnnualSavings?.medaiAnnual}
                  </Typography>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 3 }}>
                <CheckCircle fontSize="small" />
                <Typography variant="body2">No monthly membership required</Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
                <LocalPharmacy fontSize="small" />
                <Typography variant="body2">Your choice of cash pharmacy</Typography>
              </Box>
            </Paper>
          </Grid>

          {/* Competitor Comparison */}
          <Grid item xs={12} md={7}>
            <Paper sx={{ p: 2 }}>
              <Typography variant="h6" sx={{ fontWeight: 'bold', mb: 2 }}>
                vs. Competitors (Annual Cost)
              </Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Provider</TableCell>
                      <TableCell align="right">Annual Cost</TableCell>
                      <TableCell align="right">Your Savings</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {calculateAnnualSavings?.competitors.map((comp) => (
                      <TableRow key={comp.name}>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                            {comp.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {comp.note}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          ${comp.annualCost.toLocaleString()}
                        </TableCell>
                        <TableCell align="right">
                          {comp.savings > 0 ? (
                            <Chip 
                              label={`+$${comp.savings.toLocaleString()}`}
                              color="success"
                              size="small"
                            />
                          ) : (
                            <Chip 
                              label={`$${Math.abs(comp.savings).toLocaleString()}`}
                              color="default"
                              size="small"
                            />
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Grid>

          {/* Disclaimer */}
          <Grid item xs={12}>
            <Typography variant="caption" color="text.secondary">
              * Prices are estimates based on publicly available information as of 2024. 
              Actual costs may vary. MedAI medication costs reflect cash-pay pricing at 
              Cost Plus Drugs, Amazon Pharmacy, or manufacturer programs (LillyDirect, NovoCare). 
              Competitor prices reflect their published pricing models.
            </Typography>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button 
          variant="contained" 
          color="primary"
          onClick={() => {
            onClose();
            window.location.href = '/intake';
          }}
        >
          Start Your $49 Visit
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default SavingsCalculator;
