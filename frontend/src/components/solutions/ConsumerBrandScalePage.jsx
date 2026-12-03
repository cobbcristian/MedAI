import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Container,
  Typography,
  Box,
  Paper,
  Grid,
  Button,
  Alert,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  List,
  ListItem,
  ListItemText,
} from '@mui/material';
import { Storefront, Campaign, LocalHospital, Gavel, WarningAmber } from '@mui/icons-material';

/**
 * Strategic roadmap: what "Hims-class" DTC telehealth brands actually stack—MedAI is one layer.
 * Not affiliated with Hims & Hers Health, Inc. Educational comparison only.
 */
const ConsumerBrandScalePage = () => {
  const navigate = useNavigate();

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
        <Storefront color="primary" fontSize="large" />
        <Typography variant="h4" component="h1">
          Consumer brand at scale (Hims-class)
        </Typography>
      </Box>

      <Typography variant="body1" color="text.secondary" paragraph>
        Brands like <strong>Hims &amp; Hers</strong> combine a <strong>consumer brand</strong>, a{' '}
        <strong>telehealth medical group</strong>, <strong>pharmacy / fulfillment</strong>,{' '}
        <strong>payments and subscriptions</strong>, and a <strong>compliant marketing engine</strong>. AI accelerates
        creative and operations, but it does not replace licenses, contracts, or counsel. MedAI can be the{' '}
        <strong>software spine</strong> for intake, care delivery workflows, documentation, and growth ops—if you build
        the regulated pieces around it.
      </Typography>

      <Alert severity="warning" icon={<WarningAmber />} sx={{ mb: 2 }}>
        This page is strategy only. MedAI does not sell medications, operate a medical group, or run DTC advertising for
        you. Controlled substances, disease claims, and “before/after” marketing are heavily regulated.
      </Alert>

      <Typography variant="h6" gutterBottom sx={{ mt: 2 }}>
        What you need besides this codebase
      </Typography>
      <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>
                <strong>Capability</strong>
              </TableCell>
              <TableCell>
                <strong>Typical Hims-class stack</strong>
              </TableCell>
              <TableCell>
                <strong>MedAI today</strong>
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableCell>Brand &amp; DTC site</TableCell>
              <TableCell>Performance marketing, landing pages, trust &amp; safety</TableCell>
              <TableCell>You bring brand + site; we don’t host your consumer storefront</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Clinical entity</TableCell>
              <TableCell>Licensed physicians, state coverage, protocols</TableCell>
              <TableCell>Your or partner medical group—not included</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Pharmacy</TableCell>
              <TableCell>E-prescribe, mail-order, formulary per SKU</TableCell>
              <TableCell>Integrate later with approved vendors</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Patient journey software</TableCell>
              <TableCell>Intake → async/sync visit → Rx → refill</TableCell>
              <TableCell align="top">Intake, chat, video hooks, copilot, metrics—extend as you validate</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Compliance</TableCell>
              <TableCell>HIPAA, FDA/FTC, state boards, pharmacy rules</TableCell>
              <TableCell>Your counsel defines scope; we avoid deceptive UX</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>

      <Typography variant="h6" gutterBottom>
        Phased path (realistic)
      </Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6}>
          <Paper sx={{ p: 2, height: '100%' }}>
            <Typography variant="subtitle1" fontWeight={600} gutterBottom>
              Phase 1 — Prove ops (now)
            </Typography>
            <List dense>
              <ListItem>
                <ListItemText primary="Sell B2B pilots: documentation + intake for clinics" />
              </ListItem>
              <ListItem>
                <ListItemText primary="Log pilot metrics + CRM; get one case study" />
              </ListItem>
            </List>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={6}>
          <Paper sx={{ p: 2, height: '100%' }}>
            <Typography variant="subtitle1" fontWeight={600} gutterBottom>
              Phase 2 — One vertical DTC (with counsel)
            </Typography>
            <List dense>
              <ListItem>
                <ListItemText primary="Single formulary + one medical group + one pharmacy partner" />
              </ListItem>
              <ListItem>
                <ListItemText primary="Soft launch; manual review of all marketing claims" />
              </ListItem>
            </List>
          </Paper>
        </Grid>
        <Grid item xs={12}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="subtitle1" fontWeight={600} gutterBottom>
              Phase 3 — Scale like a public DTC brand
            </Typography>
            <List dense>
              <ListItem>
                <ListItemText primary="Multi-state expansion, subscription economics, brand TV/CTV, rigorous legal ops" />
              </ListItem>
              <ListItem>
                <ListItemText primary="Only after Phase 1–2 are boring, profitable, and defensible" />
              </ListItem>
            </List>
          </Paper>
        </Grid>
      </Grid>

      <Alert severity="info" icon={<Gavel />}>
        If “next Hims” is the goal, your first hire is often <strong>healthcare counsel + medical director</strong>,
        not more features. Software follows the operating model—not the reverse.
      </Alert>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 3 }}>
        <Button variant="outlined" onClick={() => navigate('/solutions/advanced-screening')}>
          Screening &amp; deep labs (Prenuvo / Function-style)
        </Button>
        <Button variant="outlined" onClick={() => navigate('/solutions/pharmacy-telehealth')}>
          Rx telehealth playbook
        </Button>
        <Button variant="contained" startIcon={<Campaign />} color="secondary" onClick={() => navigate('/growth')}>
          Growth hub
        </Button>
        <Button variant="outlined" startIcon={<LocalHospital />} onClick={() => navigate('/doctor-copilot')}>
          Doctor Copilot
        </Button>
      </Box>

      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 4 }}>
        MedAI is not sponsored by or affiliated with Hims &amp; Hers Health, Inc. Trademarks belong to their owners.
      </Typography>
    </Container>
  );
};

export default ConsumerBrandScalePage;
