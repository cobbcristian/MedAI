import React, { useEffect, useState, useCallback } from 'react';
import {
  Container,
  Typography,
  Box,
  Paper,
  TextField,
  Button,
  Grid,
  Alert,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Tooltip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Chip,
} from '@mui/material';
import { Download, Timeline, InfoOutlined } from '@mui/icons-material';
import { Link } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const emptyForm = {
  clinic_label: '',
  metric_name: '',
  baseline_value: '',
  current_value: '',
  pilot_week: '',
  notes: '',
  lead_id: '',
};

const PilotMetricsPage = () => {
  const { user } = useAuth();
  const role = (user?.role || '').toLowerCase();
  const canLinkLead = role === 'doctor' || role === 'admin';

  const [form, setForm] = useState(emptyForm);
  const [leads, setLeads] = useState([]);
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/api/pilot-metrics');
      setRecords(data.records || []);
    } catch (e) {
      setError(getApiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadLeadsForSelect = useCallback(async () => {
    if (!canLinkLead) return;
    try {
      const { data } = await api.get('/api/leads');
      setLeads(data.leads || []);
    } catch {
      setLeads([]);
    }
  }, [canLinkLead]);

  useEffect(() => {
    loadLeadsForSelect();
  }, [loadLeadsForSelect]);

  const handleChange = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    if (!form.clinic_label.trim() || !form.metric_name.trim()) {
      setError('Clinic / project name and metric name are required.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/api/pilot-metrics', {
        clinic_label: form.clinic_label.trim(),
        metric_name: form.metric_name.trim(),
        baseline_value: form.baseline_value.trim() || null,
        current_value: form.current_value.trim() || null,
        pilot_week: form.pilot_week.trim() || null,
        notes: form.notes.trim() || null,
        lead_id: form.lead_id || null,
      });
      setForm(emptyForm);
      setSavedMsg('Saved. Use these rows in proposals and case studies (verify numbers with the clinic).');
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), records }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medai-pilot-metrics-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <Timeline color="primary" />
        <Typography variant="h4" component="h1">
          Pilot metrics
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Log business pilot outcomes (e.g. minutes per note, same-day note rate). Do not enter patient identifiers or PHI.
      </Typography>

      <Alert severity="info" icon={<InfoOutlined />} sx={{ mb: 2 }}>
        Run the client acquisition agent locally:{' '}
        <Box component="code" sx={{ bgcolor: 'grey.100', px: 0.5 }}>
          python scripts/run_command_center.py --mode leads
        </Box>{' '}
        from <Box component="span" fontWeight={600}>medai-research-agents</Box> (needs OPENAI_API_KEY). You still send
        outreach and close deals yourself.
        {canLinkLead && (
          <>
            {' '}
            Link metrics to a CRM lead from <Chip component={Link} to="/growth" size="small" clickable label="Growth hub" />.
          </>
        )}
      </Alert>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      {savedMsg && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSavedMsg('')}>
          {savedMsg}
        </Alert>
      )}

      <Grid container spacing={3}>
        <Grid item xs={12} md={5}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="h6" gutterBottom>
              Add measurement
            </Typography>
            <Box component="form" onSubmit={handleSubmit}>
              {canLinkLead && (
                <FormControl fullWidth size="small" sx={{ mb: 1.5 }}>
                  <InputLabel>Link to CRM lead (optional)</InputLabel>
                  <Select
                    label="Link to CRM lead (optional)"
                    value={form.lead_id}
                    onChange={(e) => {
                      const id = e.target.value;
                      const L = leads.find((l) => l.id === id);
                      setForm((f) => ({
                        ...f,
                        lead_id: id,
                        clinic_label: L ? L.clinic_label : f.clinic_label,
                      }));
                    }}
                  >
                    <MenuItem value="">
                      <em>None</em>
                    </MenuItem>
                    {leads.map((L) => (
                      <MenuItem key={L.id} value={L.id}>
                        {L.clinic_label} — {L.contact_name} ({L.stage})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}
              <TextField
                fullWidth
                required
                size="small"
                label="Clinic or pilot name"
                value={form.clinic_label}
                onChange={handleChange('clinic_label')}
                sx={{ mb: 1.5 }}
                placeholder="e.g. Riverside Family Practice pilot"
              />
              <TextField
                fullWidth
                required
                size="small"
                label="Metric"
                value={form.metric_name}
                onChange={handleChange('metric_name')}
                sx={{ mb: 1.5 }}
                placeholder="e.g. Minutes to complete note after visit"
              />
              <TextField
                fullWidth
                size="small"
                label="Baseline (before)"
                value={form.baseline_value}
                onChange={handleChange('baseline_value')}
                sx={{ mb: 1.5 }}
              />
              <TextField
                fullWidth
                size="small"
                label="Current / after"
                value={form.current_value}
                onChange={handleChange('current_value')}
                sx={{ mb: 1.5 }}
              />
              <TextField
                fullWidth
                size="small"
                label="Pilot week / phase"
                value={form.pilot_week}
                onChange={handleChange('pilot_week')}
                sx={{ mb: 1.5 }}
                placeholder="Week 2"
              />
              <TextField
                fullWidth
                size="small"
                label="Notes"
                multiline
                minRows={3}
                value={form.notes}
                onChange={handleChange('notes')}
                sx={{ mb: 2 }}
                placeholder="Context, methodology, caveats…"
              />
              <Button type="submit" variant="contained" disabled={loading}>
                Save entry
              </Button>
            </Box>
          </Paper>
        </Grid>
        <Grid item xs={12} md={7}>
          <Paper sx={{ p: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6">History</Typography>
              <Tooltip title="Download JSON">
                <span>
                  <IconButton onClick={exportJson} disabled={!records.length} color="primary">
                    <Download />
                  </IconButton>
                </span>
              </Tooltip>
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>When</TableCell>
                    <TableCell>Clinic / pilot</TableCell>
                    {canLinkLead && <TableCell>CRM lead</TableCell>}
                    <TableCell>Metric</TableCell>
                    <TableCell>Before → After</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {records.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={canLinkLead ? 5 : 4}>
                        <Typography variant="body2" color="text.secondary">
                          {loading ? 'Loading…' : 'No entries yet.'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                  {records.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {(r.created_at || '').slice(0, 16).replace('T', ' ')}
                      </TableCell>
                      <TableCell>{r.clinic_label}</TableCell>
                      {canLinkLead && (
                        <TableCell>
                          {r.lead_clinic_label || (r.lead_id ? `…${String(r.lead_id).slice(-6)}` : '—')}
                        </TableCell>
                      )}
                      <TableCell>{r.metric_name}</TableCell>
                      <TableCell>
                        {r.baseline_value || '—'} → {r.current_value || '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>
      </Grid>
    </Container>
  );
};

export default PilotMetricsPage;
