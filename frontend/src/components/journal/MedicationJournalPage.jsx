import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Checkbox,
  Container,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Typography,
} from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../services/api';
import {
  COMMON_SIDE_EFFECTS,
  SEVERE_SYMPTOMS,
  URGENT_CARE_NOTE,
  needsUrgentCareNote,
  refillCtaLabel,
} from '../../utils/journalSafety';

const floridaToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

const emptyMed = {
  name: '',
  strength: '',
  start_date: '',
  schedule: 'weekly',
  pharmacy: '',
  days_supply: 30,
  last_fill_date: '',
};

const MedicationJournalPage = () => {
  const [medications, setMedications] = useState([]);
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState(emptyMed);
  const [selectedId, setSelectedId] = useState('');
  const [entryForm, setEntryForm] = useState({
    logged_on: floridaToday(),
    dose_taken: '',
    strength_differed: false,
    expected_strength: '',
    received_strength: '',
    side_effects: [],
    severity: 1,
    weight_lbs: '',
    notes: '',
  });
  const [error, setError] = useState(null);
  const [exportData, setExportData] = useState(null);

  const selected = medications.find((med) => med.id === selectedId) || medications[0];

  const load = async () => {
    try {
      const [medRes, entryRes] = await Promise.all([
        api.get('/api/journal/medications'),
        api.get('/api/journal/entries'),
      ]);
      const meds = medRes.data.medications || [];
      setMedications(meds);
      setEntries(entryRes.data.entries || []);
      if (!selectedId && meds[0]) setSelectedId(meds[0].id);
    } catch (e) {
      setError(getApiErrorMessage(e));
    }
  };

  useEffect(() => {
    load();
    api
      .get('/api/wearables/health-context')
      .then(({ data }) => {
        const metrics = data?.context?.metrics || [];
        const mass = metrics.find((metric) => metric.id === 'HKQuantityTypeIdentifierBodyMass');
        const kg = mass?.latest ?? mass?.avg_7d;
        if (typeof kg === 'number') {
          setEntryForm((prev) => (prev.weight_lbs ? prev : { ...prev, weight_lbs: (kg * 2.20462).toFixed(1) }));
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveMedication = async (event) => {
    event.preventDefault();
    setError(null);
    try {
      await api.post('/api/journal/medications', {
        ...form,
        days_supply: form.days_supply ? Number(form.days_supply) : null,
      });
      setForm(emptyMed);
      await load();
    } catch (e) {
      setError(getApiErrorMessage(e));
    }
  };

  const saveEntry = async (event) => {
    event.preventDefault();
    if (!selected?.id) return;
    setError(null);
    try {
      await api.post('/api/journal/entries', {
        ...entryForm,
        medication_id: selected.id,
        severity: Number(entryForm.severity),
        weight_lbs: entryForm.weight_lbs === '' ? null : Number(entryForm.weight_lbs),
      });
      await load();
    } catch (e) {
      setError(getApiErrorMessage(e));
    }
  };

  const removeMed = async (id) => {
    await api.delete(`/api/journal/medications/${id}`);
    await load();
  };

  const removeEntry = async (id) => {
    await api.delete(`/api/journal/entries/${id}`);
    await load();
  };

  const exportSummary = async () => {
    const { data } = await api.get('/api/journal/export');
    setExportData(data);
  };

  const urgent = needsUrgentCareNote({
    severity: entryForm.severity,
    sideEffects: entryForm.side_effects,
  });

  const selectedEntries = useMemo(
    () => entries.filter((entry) => !selected || entry.medication_id === selected.id),
    [entries, selected],
  );

  const toggleEffect = (effect) => {
    setEntryForm((prev) => {
      const has = prev.side_effects.includes(effect);
      return {
        ...prev,
        side_effects: has ? prev.side_effects.filter((item) => item !== effect) : [...prev.side_effects, effect],
      };
    });
  };

  return (
    <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 } }}>
      <Typography variant="h3" sx={{ mb: 1 }}>
        My medications
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Free medication journal for doses, side effects, delivered strength, and weight. No MedAI Pass required.
      </Typography>
      <Alert severity="warning" sx={{ mb: 3 }}>
        {URGENT_CARE_NOTE} This journal does not give dosing advice.
      </Alert>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Card sx={{ p: 3, mb: 3 }} component="form" onSubmit={saveMedication}>
        <Typography variant="h6" sx={{ mb: 2 }}>
          Add a medication
        </Typography>
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          <TextField required label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <TextField label="Strength / dose" value={form.strength} onChange={(e) => setForm({ ...form, strength: e.target.value })} />
          <TextField type="date" label="Start date" InputLabelProps={{ shrink: true }} value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
          <FormControl>
            <InputLabel>Schedule</InputLabel>
            <Select label="Schedule" value={form.schedule} onChange={(e) => setForm({ ...form, schedule: e.target.value })}>
              <MenuItem value="daily">Daily</MenuItem>
              <MenuItem value="weekly">Weekly</MenuItem>
              <MenuItem value="twice_daily">Twice daily</MenuItem>
              <MenuItem value="as_needed">As needed</MenuItem>
              <MenuItem value="other">Other</MenuItem>
            </Select>
          </FormControl>
          <TextField label="Pharmacy" value={form.pharmacy} onChange={(e) => setForm({ ...form, pharmacy: e.target.value })} />
          <TextField type="number" label="Days supply" value={form.days_supply} onChange={(e) => setForm({ ...form, days_supply: e.target.value })} />
          <TextField type="date" label="Last fill date" InputLabelProps={{ shrink: true }} value={form.last_fill_date} onChange={(e) => setForm({ ...form, last_fill_date: e.target.value })} />
        </Box>
        <Button type="submit" variant="contained" sx={{ mt: 2 }}>
          Save medication
        </Button>
      </Card>

      {medications.map((med) => (
        <Card key={med.id} sx={{ p: 3, mb: 2 }}>
          <Typography variant="h6">
            {med.name} {med.strength || ''}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {med.schedule || 'schedule not set'} · {med.pharmacy || 'pharmacy not set'}
          </Typography>
          {med.label && (
            <Typography sx={{ mt: 1 }}>
              {med.overdue ? 'Refill overdue' : med.label}
            </Typography>
          )}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1 }}>
            <Button size="small" variant={selected?.id === med.id ? 'contained' : 'outlined'} onClick={() => setSelectedId(med.id)}>
              Log entries
            </Button>
            <Button size="small" component={RouterLink} to="/intake/refill">
              {refillCtaLabel(med)}
            </Button>
            <Button size="small" color="error" onClick={() => removeMed(med.id)}>
              Delete
            </Button>
          </Box>
        </Card>
      ))}

      {selected && (
        <Card sx={{ p: 3, mb: 3 }} component="form" onSubmit={saveEntry}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Log an entry for {selected.name}
          </Typography>
          {urgent && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {URGENT_CARE_NOTE}
            </Alert>
          )}
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField type="date" label="Date" InputLabelProps={{ shrink: true }} value={entryForm.logged_on} onChange={(e) => setEntryForm({ ...entryForm, logged_on: e.target.value })} />
            <TextField label="Dose taken" value={entryForm.dose_taken} onChange={(e) => setEntryForm({ ...entryForm, dose_taken: e.target.value })} />
            <TextField type="number" label="Severity (1-5)" value={entryForm.severity} onChange={(e) => setEntryForm({ ...entryForm, severity: e.target.value })} />
            <TextField type="number" label="Weight (lb)" value={entryForm.weight_lbs} onChange={(e) => setEntryForm({ ...entryForm, weight_lbs: e.target.value })} />
            <TextField label="Expected strength" value={entryForm.expected_strength} onChange={(e) => setEntryForm({ ...entryForm, expected_strength: e.target.value })} />
            <TextField label="Received strength" value={entryForm.received_strength} onChange={(e) => setEntryForm({ ...entryForm, received_strength: e.target.value })} />
          </Box>
          <FormControlLabel
            control={
              <Checkbox
                checked={entryForm.strength_differed}
                onChange={(e) => setEntryForm({ ...entryForm, strength_differed: e.target.checked })}
              />
            }
            label="Received a different strength than expected"
          />
          <Typography variant="subtitle2" sx={{ mt: 1 }}>
            Side effects
          </Typography>
          {[...COMMON_SIDE_EFFECTS, ...SEVERE_SYMPTOMS].map((effect) => (
            <FormControlLabel
              key={effect}
              control={<Checkbox checked={entryForm.side_effects.includes(effect)} onChange={() => toggleEffect(effect)} />}
              label={effect}
            />
          ))}
          <TextField
            fullWidth
            sx={{ mt: 1 }}
            label="Other notes"
            value={entryForm.notes}
            onChange={(e) => setEntryForm({ ...entryForm, notes: e.target.value })}
          />
          <Button type="submit" variant="contained" sx={{ mt: 2 }}>
            Save entry
          </Button>
        </Card>
      )}

      <Card sx={{ p: 3, mb: 3 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>
          Dose, side-effect, and weight history
        </Typography>
        {selectedEntries.map((entry) => (
          <Box key={entry.id} sx={{ mb: 1.5, pb: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Typography variant="body2">
              {entry.logged_on}: dose {entry.dose_taken || '—'} · severity {entry.severity || '—'} · weight {entry.weight_lbs ?? '—'}
            </Typography>
            {entry.strength_differed && (
              <Typography variant="body2">Received a different strength than expected ({entry.received_strength || 'not recorded'}).</Typography>
            )}
            {(entry.side_effects || []).length > 0 && (
              <Typography variant="body2">Side effects: {entry.side_effects.join(', ')}</Typography>
            )}
            <Button size="small" onClick={() => removeEntry(entry.id)}>
              Delete entry
            </Button>
          </Box>
        ))}
        <Button variant="outlined" onClick={exportSummary} sx={{ mr: 1 }}>
          Export clinician summary
        </Button>
        <Button variant="outlined" onClick={() => window.print()}>
          Print
        </Button>
        {exportData && (
          <Box sx={{ mt: 2 }}>
            <Typography variant="subtitle2">Clinician summary</Typography>
            <Typography variant="body2">{exportData.disclaimer}</Typography>
            {(exportData.medications || []).map((med) => (
              <Box key={med.id} sx={{ mt: 1 }}>
                <Typography fontWeight={700}>
                  {med.name} {med.strength || ''}
                </Typography>
                {(med.dose_history || []).map((row) => (
                  <Typography key={`${med.id}-${row.date}-dose`} variant="body2">
                    {row.date}: {row.dose_taken || 'dose n/a'}
                  </Typography>
                ))}
                {(med.side_effects || []).map((row) => (
                  <Typography key={`${med.id}-${row.date}-se`} variant="body2">
                    {row.date}: {(row.side_effects || []).join(', ')} (severity {row.severity})
                  </Typography>
                ))}
                {(med.weights || []).map((row) => (
                  <Typography key={`${med.id}-${row.date}-wt`} variant="body2">
                    {row.date}: {row.weight_lbs} lb
                  </Typography>
                ))}
              </Box>
            ))}
          </Box>
        )}
      </Card>
    </Container>
  );
};

export default MedicationJournalPage;
