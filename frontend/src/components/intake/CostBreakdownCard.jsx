import React from 'react';
import { Box, Typography } from '@mui/material';

const CostBreakdownCard = ({ breakdown, referralDiscountCents = 0, visitName, visitFeeCents }) => {
  if (!breakdown) return null;
  return (
    <Box>
      {visitName && (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, gap: 1 }}>
          <Typography>{visitName}</Typography>
          <Typography>${((visitFeeCents || 0) / 100).toFixed(2)}</Typography>
        </Box>
      )}
      {referralDiscountCents > 0 && (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, color: 'success.main' }}>
          <Typography>Referral Discount</Typography>
          <Typography>-${(referralDiscountCents / 100).toFixed(2)}</Typography>
        </Box>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, gap: 1 }}>
        <Typography>Due today to MedAI</Typography>
        <Typography fontWeight={700}>{breakdown.dueTodayDisplay}</Typography>
      </Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1, gap: 1 }}>
        <Typography>Medication (paid to pharmacy, estimate)</Typography>
        <Typography sx={{ textAlign: 'right' }}>{breakdown.medicationDisplay}</Typography>
      </Box>
      {breakdown.pharmacyName ? (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          Selected pharmacy: {breakdown.pharmacyName}. Medication is billed separately by the pharmacy.
        </Typography>
      ) : (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
          Medication is billed separately by the pharmacy.
        </Typography>
      )}
      <Box sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 2, mt: 2 }}>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
          Estimated first-month total
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {breakdown.firstMonthDisplay} (estimate)
        </Typography>
      </Box>
    </Box>
  );
};

export default CostBreakdownCard;
