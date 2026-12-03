import React, { useCallback, useEffect, useState } from 'react';
import {
  Container,
  Typography,
  Box,
  Paper,
  Grid,
  TextField,
  Button,
  Alert,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Chip,
  Divider,
  Stack,
  Link as MuiLink,
} from '@mui/material';
import { Campaign, OpenInNew, Send, FileDownload } from '@mui/icons-material';
import { Link } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { OUTREACH_TEMPLATES } from './outreachTemplates';

const STAGES = ['new', 'contacted', 'meeting', 'pilot', 'won', 'lost'];

function csvEscape(val) {
  const s = val == null ? '' : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadLeadsCsv(rows) {
  const cols = [
    'id',
    'clinic_label',
    'contact_name',
    'email',
    'phone',
    'stage',
    'vertical',
    'created_at',
    'updated_at',
    'last_contacted_at',
    'notes',
  ];
  const lines = [cols.join(',')];
  for (const L of rows) {
    lines.push(cols.map((c) => csvEscape(L[c])).join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `medai-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function applyPlaceholders(text, lead) {
  const clinic = lead?.clinic_label || '[Clinic]';
  const name = lead?.contact_name || '[Name]';
  return text.replace(/\{\{clinic\}\}/g, clinic).replace(/\{\{name\}\}/g, name);
}

const leadFormEmpty = {
  contact_name: '',
  clinic_label: '',
  email: '',
  phone: '',
  vertical: '',
  stage: 'new',
  notes: '',
};

const GrowthHubPage = () => {
  const { user } = useAuth();
  const role = (user?.role || '').toLowerCase();
  const canGrow = role === 'doctor' || role === 'admin';

  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState(null);
  const [leadForm, setLeadForm] = useState(leadFormEmpty);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [mailLeadId, setMailLeadId] = useState('');

  const refreshPipeline = useCallback(async () => {
    if (!canGrow) return;
    setLoading(true);
    setErr('');
    try {
      const [leadsRes, statsRes] = await Promise.all([api.get('/api/leads'), api.get('/api/leads/stats')]);
      setLeads(leadsRes.data.leads || []);
      setStats(statsRes.data);
    } catch (e) {
      setErr(getApiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [canGrow]);

  useEffect(() => {
    refreshPipeline();
  }, [refreshPipeline]);

  const saveLead = async (e) => {
    e.preventDefault();
    setErr('');
    setOk('');
    try {
      await api.post('/api/leads', {
        contact_name: leadForm.contact_name,
        clinic_label: leadForm.clinic_label,
        email: leadForm.email || null,
        phone: leadForm.phone || null,
        vertical: leadForm.vertical || null,
        stage: leadForm.stage,
        notes: leadForm.notes || null,
      });
      setLeadForm(leadFormEmpty);
      setOk('Lead saved.');
      await refreshPipeline();
    } catch (e) {
      setErr(getApiErrorMessage(e));
    }
  };

  const updateStage = async (leadId, stage) => {
    setErr('');
    try {
      await api.patch(`/api/leads/${leadId}`, { stage });
      await refreshPipeline();
    } catch (e) {
      setErr(getApiErrorMessage(e));
    }
  };

  const fillFromLead = (lead) => {
    if (lead.email) setMailTo(lead.email);
    setMailLeadId(lead.id);
    setOk(`Composing for ${lead.clinic_label}.`);
  };

  const sendMail = async (e) => {
    e.preventDefault();
    setErr('');
    setOk('');
    try {
      const { data } = await api.post('/api/outreach/send', {
        to_email: mailTo.trim(),
        subject: mailSubject.trim(),
        body: mailBody,
        lead_id: mailLeadId || null,
      });
      const dry = data?.result?.dry_run;
      setOk(
        dry
          ? 'Dry run: email not sent. Unset OUTREACH_DRY_RUN on server and configure Resend.'
          : `Sent. Resend id: ${data?.result?.id || 'ok'}`
      );
      await refreshPipeline();
    } catch (e) {
      setErr(getApiErrorMessage(e));
    }
  };

  const applyTemplate = (tpl) => {
    const lead = mailLeadId ? leads.find((l) => l.id === mailLeadId) : null;
    setMailSubject(applyPlaceholders(tpl.subject, lead));
    setMailBody(applyPlaceholders(tpl.body, lead));
    setOk(`Loaded template: ${tpl.label}. Edit before sending.`);
  };

  if (!canGrow) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Alert severity="warning">
          Growth hub (CRM + email) is available for <strong>doctor</strong> or <strong>admin</strong> accounts. Log in
          with a provider or admin user to use it.
        </Alert>
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <Campaign color="primary" />
        <Typography variant="h4" component="h1">
          Growth hub
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Leads, Resend email, and quick links to demos and pilot proof. You are responsible for compliant outreach and
        truthful claims. With <strong>DATABASE_URL</strong> set to Postgres (same as auth), leads are stored in the{' '}
        <strong>crm_leads</strong> table and survive deploys. Without it, leads use a local JSON file (
        <code>ai_backend/data/crm_leads.json</code>), which can be lost on ephemeral disks.
      </Typography>

      <Paper sx={{ p: 2, mb: 3 }} variant="outlined">
        <Typography variant="subtitle2" gutterBottom>
          Product & proof
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Chip component={Link} to="/doctor-copilot" clickable icon={<OpenInNew />} label="Doctor Copilot" />
          <Chip component={Link} to="/pilot-metrics" clickable icon={<OpenInNew />} label="Pilot metrics" />
          <Chip component={Link} to="/provider-dashboard" clickable icon={<OpenInNew />} label="Provider dashboard" />
        </Box>
        <Typography variant="caption" display="block" sx={{ mt: 1.5, color: 'text.secondary' }}>
          Local client-discovery agent:{' '}
          <Box component="code" sx={{ bgcolor: 'grey.100', px: 0.5 }}>
            cd medai-research-agents; python scripts/run_command_center.py --mode leads
          </Box>
        </Typography>
      </Paper>

      {err && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setErr('')}>
          {err}
        </Alert>
      )}
      {ok && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setOk('')}>
          {ok}
        </Alert>
      )}

      {stats && (
        <Paper sx={{ p: 2, mb: 3 }} variant="outlined">
          <Typography variant="subtitle2" gutterBottom>
            Pipeline snapshot
          </Typography>
          <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center" sx={{ mb: 1 }}>
            <Chip size="small" color="primary" variant="outlined" label={`Total: ${stats.total}`} />
            <Chip size="small" variant="outlined" label={`Storage: ${stats.crm_storage}`} />
            {STAGES.map((s) =>
              stats.by_stage?.[s] ? (
                <Chip key={s} size="small" label={`${s}: ${stats.by_stage[s]}`} />
              ) : null
            )}
            {Object.keys(stats.by_stage || {}).filter((k) => !STAGES.includes(k)).length > 0 && (
              <Chip
                size="small"
                label={`Other: ${Object.entries(stats.by_stage || {})
                  .filter(([k]) => !STAGES.includes(k))
                  .reduce((a, [, v]) => a + v, 0)}`}
              />
            )}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            Ideas next: link pilot metrics to a lead ID; webhook when email bounces; calendar booking links (Cal.com).
          </Typography>
        </Paper>
      )}

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="h6" gutterBottom>
              New lead
            </Typography>
            <Box component="form" onSubmit={saveLead}>
              <TextField
                fullWidth
                required
                size="small"
                label="Contact name"
                value={leadForm.contact_name}
                onChange={(e) => setLeadForm((f) => ({ ...f, contact_name: e.target.value }))}
                sx={{ mb: 1.5 }}
              />
              <TextField
                fullWidth
                required
                size="small"
                label="Clinic / org"
                value={leadForm.clinic_label}
                onChange={(e) => setLeadForm((f) => ({ ...f, clinic_label: e.target.value }))}
                sx={{ mb: 1.5 }}
              />
              <TextField
                fullWidth
                size="small"
                label="Email"
                type="email"
                value={leadForm.email}
                onChange={(e) => setLeadForm((f) => ({ ...f, email: e.target.value }))}
                sx={{ mb: 1.5 }}
              />
              <TextField
                fullWidth
                size="small"
                label="Phone"
                value={leadForm.phone}
                onChange={(e) => setLeadForm((f) => ({ ...f, phone: e.target.value }))}
                sx={{ mb: 1.5 }}
              />
              <TextField
                fullWidth
                size="small"
                label="Vertical (e.g. DPC, urgent care)"
                value={leadForm.vertical}
                onChange={(e) => setLeadForm((f) => ({ ...f, vertical: e.target.value }))}
                sx={{ mb: 1.5 }}
              />
              <FormControl fullWidth size="small" sx={{ mb: 1.5 }}>
                <InputLabel>Stage</InputLabel>
                <Select
                  label="Stage"
                  value={leadForm.stage}
                  onChange={(e) => setLeadForm((f) => ({ ...f, stage: e.target.value }))}
                >
                  {STAGES.map((s) => (
                    <MenuItem key={s} value={s}>
                      {s}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                size="small"
                label="Notes"
                multiline
                minRows={2}
                value={leadForm.notes}
                onChange={(e) => setLeadForm((f) => ({ ...f, notes: e.target.value }))}
                sx={{ mb: 2 }}
              />
              <Button type="submit" variant="contained" disabled={loading}>
                Save lead
              </Button>
            </Box>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="h6" gutterBottom>
              Send email (Resend)
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
              Server needs <strong>RESEND_API_KEY</strong> and <strong>OUTREACH_FROM_EMAIL</strong> (verified domain).
              Use <strong>OUTREACH_DRY_RUN=1</strong> to test without sending. See ENV_CHECKLIST.md.
            </Alert>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
              Starters (replace [Your name]; link a lead for {'{{name}}'} / {'{{clinic}}'}):
            </Typography>
            <Stack direction="row" flexWrap="wrap" gap={0.75} sx={{ mb: 2 }}>
              {OUTREACH_TEMPLATES.map((tpl) => (
                <Button key={tpl.id} size="small" variant="outlined" onClick={() => applyTemplate(tpl)}>
                  {tpl.label}
                </Button>
              ))}
            </Stack>
            <Box component="form" onSubmit={sendMail}>
              <FormControl fullWidth size="small" sx={{ mb: 1.5 }}>
                <InputLabel>Link to lead (optional)</InputLabel>
                <Select
                  label="Link to lead (optional)"
                  value={mailLeadId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setMailLeadId(id);
                    const L = leads.find((l) => l.id === id);
                    if (L?.email) setMailTo(L.email);
                  }}
                >
                  <MenuItem value="">
                    <em>None</em>
                  </MenuItem>
                  {leads.map((L) => (
                    <MenuItem key={L.id} value={L.id}>
                      {L.clinic_label} — {L.contact_name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                required
                size="small"
                label="To email"
                type="email"
                value={mailTo}
                onChange={(e) => setMailTo(e.target.value)}
                sx={{ mb: 1.5 }}
              />
              <TextField
                fullWidth
                required
                size="small"
                label="Subject"
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                sx={{ mb: 1.5 }}
              />
              <TextField
                fullWidth
                required
                multiline
                minRows={8}
                label="Body (plain text)"
                value={mailBody}
                onChange={(e) => setMailBody(e.target.value)}
                sx={{ mb: 2 }}
                placeholder="Personalize every message. No medical claims or HIPAA guarantees."
              />
              <Button type="submit" variant="contained" color="secondary" startIcon={<Send />} disabled={loading}>
                Send email
              </Button>
            </Box>
          </Paper>
        </Grid>

        <Grid item xs={12}>
          <Paper sx={{ p: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 2 }}>
              <Typography variant="h6">Pipeline</Typography>
              <Button
                size="small"
                startIcon={<FileDownload />}
                variant="outlined"
                onClick={() => downloadLeadsCsv(leads)}
                disabled={!leads.length}
              >
                Export CSV
              </Button>
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Clinic</TableCell>
                    <TableCell>Contact</TableCell>
                    <TableCell>Email</TableCell>
                    <TableCell>Stage</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {leads.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5}>
                        <Typography variant="body2" color="text.secondary">
                          {loading ? 'Loading…' : 'No leads yet.'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                  {leads.map((L) => (
                    <TableRow key={L.id}>
                      <TableCell>{L.clinic_label}</TableCell>
                      <TableCell>{L.contact_name}</TableCell>
                      <TableCell>{L.email || '—'}</TableCell>
                      <TableCell sx={{ minWidth: 140 }}>
                        <Select
                          size="small"
                          value={L.stage || 'new'}
                          onChange={(e) => updateStage(L.id, e.target.value)}
                        >
                          {STAGES.map((s) => (
                            <MenuItem key={s} value={s}>
                              {s}
                            </MenuItem>
                          ))}
                        </Select>
                      </TableCell>
                      <TableCell align="right">
                        <Button size="small" onClick={() => fillFromLead(L)} disabled={!L.email}>
                          Use in composer
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>
      </Grid>

      <Divider sx={{ my: 4 }} />
      <Typography variant="caption" color="text.secondary">
        Resend:{' '}
        <MuiLink href="https://resend.com/docs" target="_blank" rel="noopener noreferrer">
          resend.com/docs
        </MuiLink>
      </Typography>
    </Container>
  );
};

export default GrowthHubPage;
