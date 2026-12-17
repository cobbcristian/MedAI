import React from 'react';
import { Box, Chip, Typography } from '@mui/material';

const STATUS_COLOR = {
  Optimal: { bg: '#E5F5EE', fg: '#14574D' },
  'In range': { bg: '#E7F0F4', fg: '#1E4A45' },
  Watch: { bg: '#FBF3D8', fg: '#7A5B08' },
};

function StatusChip({ status }) {
  const tone = STATUS_COLOR[status] || STATUS_COLOR['In range'];
  return (
    <Chip
      size="small"
      label={status}
      sx={{
        bgcolor: tone.bg,
        color: tone.fg,
        fontWeight: 700,
        height: 24,
      }}
    />
  );
}

/**
 * Clearly labeled sample records for portal tabs that have no uploaded chart yet.
 * One column on a phone so nothing sits in a squeezed side-by-side layout.
 */
const SampleShowcase = ({ demo }) => {
  if (!demo?.groups?.length) return null;
  return (
    <Box sx={{ mt: 6, width: '100%', minWidth: 0 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 1 }}>
        <Typography variant="h4" sx={{ fontSize: { xs: '1.6rem', md: '1.9rem' }, mr: 1 }}>
          {demo.title}
        </Typography>
        <Chip label="Sample data" size="small" sx={{ bgcolor: '#E7F0EE', color: 'primary.dark', fontWeight: 700 }} />
      </Box>
      <Typography sx={{ color: 'text.secondary', mb: 3, maxWidth: 720 }}>{demo.intro}</Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', gap: 2.5, width: '100%', minWidth: 0 }}>
        {demo.groups.map((group) => (
          <Box
            key={group.title}
            sx={{
              p: { xs: 2, sm: 3 },
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              minWidth: 0,
            }}
          >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', mb: 0.5 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '1.05rem' }}>{group.title}</Typography>
              <Chip label="Sample data" size="small" variant="outlined" sx={{ height: 22, fontSize: 11 }} />
            </Box>
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: group.note ? 1 : 2 }}>
              {[group.date, group.facility].filter(Boolean).join(' · ')}
            </Typography>
            {group.note ? (
              <Typography sx={{ color: 'text.secondary', mb: 2, fontSize: '0.95rem' }}>{group.note}</Typography>
            ) : null}
            {(group.rows || []).map((row) => (
              <Box
                key={row.label}
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', sm: 'row' },
                  justifyContent: 'space-between',
                  gap: 1,
                  py: 1.4,
                  borderTop: '1px solid',
                  borderColor: 'divider',
                  minWidth: 0,
                }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography sx={{ fontWeight: 700 }}>{row.label}</Typography>
                  {row.optimal || row.reference ? (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {row.optimal ? `Optimal ${row.optimal}` : ''}
                      {row.optimal && row.reference ? ' · ' : ''}
                      {row.reference ? `Reference ${row.reference}` : ''}
                    </Typography>
                  ) : null}
                  {row.note ? (
                    <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.4 }}>
                      {row.note}
                    </Typography>
                  ) : null}
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0, flexWrap: 'wrap' }}>
                  {row.status ? <StatusChip status={row.status} /> : null}
                  <Typography sx={{ fontWeight: 700, color: 'primary.main' }}>{row.value}</Typography>
                </Box>
              </Box>
            ))}
          </Box>
        ))}
      </Box>
      {demo.focus?.length ? (
        <Box sx={{ mt: 2.5, p: { xs: 2, sm: 3 }, bgcolor: '#0F1C1A', color: '#F4F7F6' }}>
          <Typography sx={{ fontWeight: 700, mb: 1 }}>Sample focus areas</Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.2 }}>
            {demo.focus.map((item) => (
              <li key={item}>
                <Typography component="span" sx={{ color: 'inherit' }}>
                  {item}
                </Typography>
              </li>
            ))}
          </Box>
        </Box>
      ) : null}
    </Box>
  );
};

export default SampleShowcase;
