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
  Accordion,
  AccordionSummary,
  AccordionDetails,
} from '@mui/material';
import {
  Biotech,
  Image,
  Science,
  Gavel,
  WarningAmber,
  ExpandMore,
  LocalHospital,
  Assignment,
  Campaign,
} from '@mui/icons-material';

/**
 * Strategic + integration playbook: programs comparable to Prenuvo (preventive whole-body MRI)
 * and Function Health (broad lab membership / longevity-style panels). Educational only.
 */
const AdvancedScreeningPlaybookPage = () => {
  const navigate = useNavigate();

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
        <Biotech color="primary" fontSize="large" />
        <Typography variant="h4" component="h1">
          Advanced screening &amp; deep labs playbook
        </Typography>
      </Box>

      <Typography variant="body1" color="text.secondary" paragraph>
        Two high-growth models in consumer and employer-funded health are{' '}
        <strong>preventive full-body MRI</strong> (often positioned as cancer and disease screening) and{' '}
        <strong>annual “100+ biomarker” lab memberships</strong> with longitudinal tracking. MedAI does not replace
        radiologists or laboratory medicine; it can sit in the <strong>workflow layer</strong>: intake, scheduling
        context, patient-friendly explanations under clinician oversight, document ingestion, and operations metrics.
      </Typography>

      <Alert severity="warning" icon={<WarningAmber />} sx={{ mb: 2 }}>
        <strong>Not affiliated.</strong> MedAI is not sponsored by, endorsed by, or partnered with Prenuvo Inc. or
        Function Health, Inc. Trademarks belong to their owners. This page describes program archetypes and how
        software can support <em>your</em> licensed clinical model—after counsel and contracts define scope.
      </Alert>

      <Typography variant="h6" gutterBottom sx={{ mt: 2 }}>
        Prenuvo-style: preventive whole-body MRI
      </Typography>
      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Typography variant="body2" paragraph>
          Typical stack: consumer booking and payment, imaging-center scheduling, standardized protocols, radiologist
          interpretation, follow-up pathways for incidental findings, and strict consent around{' '}
          <strong>screening vs diagnostic</strong> claims. AI can assist with draft patient letters and visit prep{' '}
          <em>only</em> as clinician-approved documentation—not autonomous diagnosis from imaging.
        </Typography>
        <List dense>
          <ListItem>
            <ListItemText
              primary="MedAI hooks today"
              secondary="Upload imaging (DICOM, PNG, JPEG, WebP, TIFF, BMP, GIF) for assistive review workflows (Scan Analysis) with radiologist-in-the-loop; chat and video for results counseling."
            />
          </ListItem>
          <ListItem>
            <ListItemText
              primary="You still need"
              secondary="Licensed imaging partners, malpractice coverage, state and FDA-aware marketing review, pathways for false positives and incidentalomas."
            />
          </ListItem>
        </List>
      </Paper>

      <Typography variant="h6" gutterBottom>
        Function Health-style: deep lab panels &amp; membership
      </Typography>
      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Typography variant="body2" paragraph>
          Typical stack: national phlebotomy network (e.g. Labcorp/Quest), requisition logic, PDF/CSV result ingestion,
          patient dashboards for trends, and optional clinician review add-ons. AI can parse uploaded lab PDFs into
          structured summaries for <strong>provider review</strong>—not unsupervised treatment changes.
        </Typography>
        <List dense>
          <ListItem>
            <ListItemText
              primary="MedAI hooks today"
              secondary="Lab uploads: PDF, CSV, TSV, XLS, XLSX via bloodwork endpoints; medical records for longitudinal context; appointments for review visits."
            />
          </ListItem>
          <ListItem>
            <ListItemText
              primary="You still need"
              secondary="CLIA/CAP context for any lab marketing, physician relationship for abnormal results, clear opt-in for repeat draws and subscriptions."
            />
          </ListItem>
        </List>
      </Paper>

      <Typography variant="h6" gutterBottom>
        Where MedAI maps on the value chain
      </Typography>
      <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>
                <strong>Capability</strong>
              </TableCell>
              <TableCell>
                <strong>Prenuvo-style program</strong>
              </TableCell>
              <TableCell>
                <strong>Function-style program</strong>
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow>
              <TableCell>Intake &amp; education</TableCell>
              <TableCell>Eligibility, contraindications, consent copy</TableCell>
              <TableCell>Panel description, cadence, what results do / do not mean</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Artifact processing</TableCell>
              <TableCell>DICOM / image export → assistive workflows (clinician-approved)</TableCell>
              <TableCell>PDF/CSV labs → structured draft for clinician review</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Ongoing relationship</TableCell>
              <TableCell>Follow-up imaging reminders, care navigation</TableCell>
              <TableCell>Year-over-year trend views, re-test prompts</TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Compliance</TableCell>
              <TableCell colSpan={2}>HIPAA BAAs, marketing substantiation, state imaging regulations, FTC health claims</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>

      <Accordion defaultExpanded={false}>
        <AccordionSummary expandIcon={<ExpandMore />}>
          <Typography fontWeight={600}>Operational checklist (both archetypes)</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <List dense>
            <ListItem>
              <ListItemText primary="Single clinical owner" secondary="Medical director signs off on all patient-facing AI copy." />
            </ListItem>
            <ListItem>
              <ListItemText primary="Abnormal result SLAs" secondary="Who calls the patient, by when, and what is escalated to 911." />
            </ListItem>
            <ListItem>
              <ListItemText primary="Data minimization" secondary="Only store imaging/lab artifacts you must; retention schedule in the BAA." />
            </ListItem>
            <ListItem>
              <ListItemText primary="Pilot metrics" secondary="Time-to-reviewed-result, patient comprehension quiz NPS, clinician edit rate on drafts." />
            </ListItem>
          </List>
        </AccordionDetails>
      </Accordion>

      <Alert severity="info" icon={<Gavel />} sx={{ mt: 2 }}>
        Screening programs attract regulatory scrutiny. Build the <strong>clinical protocol and legal memo</strong>{' '}
        before you tune prompts or add automations.
      </Alert>

      <Grid container spacing={2} sx={{ mt: 1 }}>
        <Grid item xs={12} sm={6}>
          <Paper sx={{ p: 2, height: '100%' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
              <Image color="primary" />
              <Typography variant="subtitle1" fontWeight={600}>
                Imaging workflows
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              Use Scan Analysis only with explicit clinician oversight and appropriate disclaimers. No autonomous
              cancer diagnosis in product UX.
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={12} sm={6}>
          <Paper sx={{ p: 2, height: '100%' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
              <Science color="secondary" />
              <Typography variant="subtitle1" fontWeight={600}>
                Lab workflows
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              Route abnormal or critical values to human review first; use enhanced bloodwork analysis as a draft for
              licensed providers.
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 3 }}>
        <Button variant="contained" startIcon={<Image />} onClick={() => navigate('/scan-analysis')}>
          Scan analysis
        </Button>
        <Button variant="outlined" startIcon={<Science />} onClick={() => navigate('/advanced-ai')}>
          Advanced AI &amp; bloodwork
        </Button>
        <Button variant="outlined" onClick={() => navigate('/solutions/pharmacy-telehealth')}>
          Rx telehealth playbook
        </Button>
        <Button variant="outlined" onClick={() => navigate('/solutions/consumer-brand')}>
          Consumer brand roadmap
        </Button>
        <Button variant="outlined" color="secondary" startIcon={<Campaign />} onClick={() => navigate('/growth')}>
          Growth hub
        </Button>
        <Button variant="outlined" startIcon={<Assignment />} onClick={() => navigate('/pilot-metrics')}>
          Pilot metrics
        </Button>
        <Button variant="outlined" startIcon={<LocalHospital />} onClick={() => navigate('/doctor-copilot')}>
          Doctor Copilot
        </Button>
      </Box>

      <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 4 }}>
        “Prenuvo” and “Function Health” are used descriptively for well-known program archetypes. MedAI is an
        independent software project.
      </Typography>
    </Container>
  );
};

export default AdvancedScreeningPlaybookPage;
