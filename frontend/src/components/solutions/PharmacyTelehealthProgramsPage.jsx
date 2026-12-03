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
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Accordion,
  AccordionSummary,
  AccordionDetails,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {
  LocalPharmacy,
  CheckCircle,
  LocalHospital,
  Assignment,
  Campaign,
  WarningAmber,
  Gavel,
} from '@mui/icons-material';

/**
 * Multi-therapeutic positioning: clinics/partners run medication-related telehealth under their licenses.
 * Includes a DTC *readiness* checklist only — not prescribing, formulary, or checkout in this app.
 */
const PharmacyTelehealthProgramsPage = () => {
  const navigate = useNavigate();

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
        <LocalPharmacy color="primary" fontSize="large" />
        <Typography variant="h4" component="h1">
          Telehealth &amp; medication programs
        </Typography>
      </Box>

      <Typography variant="body1" color="text.secondary" paragraph>
        This applies to <strong>any therapeutic area</strong> your licensed clinicians cover—chronic disease,
        dermatology, infectious disease, metabolic/weight care, HRT, and others. MedAI stays an{' '}
        <strong>operations and documentation layer</strong>: intake, visits, notes, messaging, and metrics.{' '}
        <strong>What you prescribe, which drugs are in scope, and how patients pay for medications</strong> are
        decided by your clinicians, pharmacy partners, and lawyers—not by a feature flag in this repository.
      </Typography>

      <Alert severity="warning" icon={<WarningAmber />} sx={{ mb: 2 }}>
        Many drug classes (e.g. controlled substances, GLP‑1s, antibiotics) have{' '}
        <strong>federal and state restrictions</strong>, telehealth prescribing rules, FDA/FTC marketing limits, and
        board oversight. There is no “support every drug for everyone” mode that is automatically legal. Your formulary
        must be <strong>designed with qualified counsel</strong>.
      </Alert>

      <Alert severity="info" icon={<Gavel />} sx={{ mb: 3 }}>
        <strong>Full consumer (DTC) path:</strong> If you sell care directly to patients at scale, treat it as a{' '}
        <strong>separate product and compliance program</strong>—entity structure, physician network, pharmacy
        contracts, state licensure, advertising review, and privacy (HIPAA/BAA). The accordion below is an internal
        readiness outline only; it is not legal advice.
      </Alert>

      <Grid container spacing={2}>
        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 2, height: '100%' }}>
            <Typography variant="h6" gutterBottom>
              What MedAI can support (any program you legally run)
            </Typography>
            <List dense>
              <ListItem>
                <ListItemIcon>
                  <CheckCircle color="success" />
                </ListItemIcon>
                <ListItemText
                  primary="Intake &amp; triage"
                  secondary="Structured questionnaires and routing to the correct visit or clinician."
                />
              </ListItem>
              <ListItem>
                <ListItemIcon>
                  <CheckCircle color="success" />
                </ListItemIcon>
                <ListItemText
                  primary="Visits &amp; documentation"
                  secondary="Doctor Copilot: draft SOAP / summaries—providers approve all chart output."
                />
              </ListItem>
              <ListItem>
                <ListItemIcon>
                  <CheckCircle color="success" />
                </ListItemIcon>
                <ListItemText
                  primary="Follow-up &amp; messaging"
                  secondary="Patient comms with human oversight; no autonomous prescribing decisions."
                />
              </ListItem>
              <ListItem>
                <ListItemIcon>
                  <CheckCircle color="success" />
                </ListItemIcon>
                <ListItemText
                  primary="Growth &amp; proof"
                  secondary="CRM leads, Resend outreach, pilot metrics linked to accounts."
                />
              </ListItem>
            </List>
          </Paper>
        </Grid>
        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 2, height: '100%', bgcolor: 'grey.50' }}>
            <Typography variant="h6" gutterBottom>
              What this codebase does not replace
            </Typography>
            <Typography variant="body2" color="text.secondary" paragraph>
              A licensed <strong>telehealth medical group</strong>, <strong>pharmacy or PBM contract</strong>,{' '}
              <strong>formulary &amp; protocols</strong>, <strong>ad compliance</strong>, or{' '}
              <strong>payment split</strong> between visit fees and drug fulfillment. Those are business and
              regulatory layers you attach <em>around</em> MedAI—or we integrate later via vetted APIs once your counsel
              approves vendors.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Saying you need “every drug” in product copy is a <strong>red flag for regulators</strong>. In practice
              you ship a <strong>defined formulary per program</strong> after legal/clinical sign-off.
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Accordion sx={{ mt: 3 }} defaultExpanded>
        <AccordionSummary expandIcon={<ExpandMoreIcon />}>
          <Typography fontWeight={600}>Consumer (DTC) path — readiness checklist</Typography>
        </AccordionSummary>
        <AccordionDetails>
          <Typography variant="body2" color="text.secondary" paragraph>
            Use this with your attorney and clinical leadership before scaling patient acquisition.
          </Typography>
          <List dense>
            <ListItem>
              <ListItemText
                primary="Entity & ownership"
                secondary="Operating company, professional entities, MSO/PC structure as counsel recommends."
              />
            </ListItem>
            <ListItem>
              <ListItemText
                primary="Clinical"
                secondary="Credentialing, state licensure matrix, protocols, malpractice, peer review, formulary per program."
              />
            </ListItem>
            <ListItem>
              <ListItemText
                primary="Pharmacy"
                secondary="Mail-order / retail partners, e-prescribing, controlled substance compliance, 503B or branded sourcing as applicable."
              />
            </ListItem>
            <ListItem>
              <ListItemText
                primary="Marketing & claims"
                secondary="FDA/FTC, state boards, no misleading before/after or ‘FDA approved’ implications; review AI-generated ads."
              />
            </ListItem>
            <ListItem>
              <ListItemText
                primary="Privacy & security"
                secondary="HIPAA, BAAs, data retention, breach plan; minimize PHI in analytics."
              />
            </ListItem>
            <ListItem>
              <ListItemText
                primary="Payments"
                secondary="Separate flows for professional services vs medication where required; tax and discount rules."
              />
            </ListItem>
          </List>
        </AccordionDetails>
      </Accordion>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 3 }}>
        <Button variant="outlined" onClick={() => navigate('/solutions/advanced-screening')}>
          Screening &amp; deep labs (Prenuvo / Function-style playbook)
        </Button>
        <Button variant="outlined" onClick={() => navigate('/solutions/consumer-brand')}>
          Consumer brand at scale (Hims-class roadmap)
        </Button>
        <Button variant="contained" startIcon={<LocalHospital />} onClick={() => navigate('/doctor-copilot')}>
          Doctor Copilot
        </Button>
        <Button variant="outlined" startIcon={<Assignment />} onClick={() => navigate('/pilot-metrics')}>
          Pilot metrics
        </Button>
        <Button variant="outlined" color="secondary" startIcon={<Campaign />} onClick={() => navigate('/growth')}>
          Growth hub
        </Button>
      </Box>
    </Container>
  );
};

export default PharmacyTelehealthProgramsPage;
