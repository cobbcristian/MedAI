import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useSearchParams } from 'react-router-dom';
import api, { getApiErrorMessage } from '../../services/api';

const CART_KEY = 'medai.catalog.cart';
const PENDING_KEY = 'medai.catalog.pending';
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'panel', label: 'Blood panels' },
  { id: 'biomarker', label: 'Biomarkers' },
  { id: 'scan', label: 'Scans' },
];
const GOALS = ['Heart', 'Hormones', 'Thyroid', 'Nutrients', 'Inflammation', 'Body composition', 'Imaging', 'Full body'];
const STATUS_LABEL = {
  pending_payment: 'Awaiting payment',
  ordered: 'Ordered',
  scheduled: 'Scheduled',
  collected: 'Collected',
  results_ready: 'Results ready',
  cancelled: 'Cancelled',
};

function money(cents) {
  return `$${((Number(cents) || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

function readCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeCart(ids) {
  localStorage.setItem(CART_KEY, JSON.stringify(ids));
}

function dropFromCart(ids) {
  const remaining = readCart().filter((id) => !ids.includes(id));
  writeCart(remaining);
  return remaining;
}

const CatalogShop = () => {
  const [params] = useSearchParams();
  const initialKind = FILTERS.some((filter) => filter.id === params.get('kind')) ? params.get('kind') : 'all';
  const [kind, setKind] = useState(initialKind);
  const [query, setQuery] = useState('');
  const [sex, setSex] = useState('any');
  const [items, setItems] = useState([]);
  const [priceNote, setPriceNote] = useState('');
  const [cart, setCart] = useState(readCart);
  const [active, setActive] = useState(null);
  const [orders, setOrders] = useState([]);
  const [suggestion, setSuggestion] = useState(null);
  const [age, setAge] = useState('');
  const [goalSex, setGoalSex] = useState('');
  const [goals, setGoals] = useState([]);
  const [useHealth, setUseHealth] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [labName, setLabName] = useState('');
  const [labValue, setLabValue] = useState('');
  const [labUnit, setLabUnit] = useState('');
  const [panelName, setPanelName] = useState('My lab results');

  const load = async () => {
    const [catalog, mine] = await Promise.all([
      api.get('/api/catalog/items'),
      api.get('/api/catalog/orders'),
    ]);
    setItems(catalog.data.items || []);
    setPriceNote(catalog.data.price_note || '');
    setOrders(mine.data.orders || []);
  };

  useEffect(() => {
    load().catch((err) => setError(getApiErrorMessage(err)));
  }, []);

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    const checkout = params.get('checkout');
    const orderId = params.get('order_id');
    if (!checkout || !orderId) return;
    let pending = [];
    try {
      const parsed = JSON.parse(sessionStorage.getItem(PENDING_KEY) || '[]');
      pending = Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
    } catch {
      pending = [];
    }
    if (pending.length) setCart(dropFromCart(pending));
    sessionStorage.removeItem(PENDING_KEY);
    if (checkout === 'success') {
      const sessionId = params.get('session_id');
      if (!sessionId) {
        setError('Stripe did not return a checkout session.');
        return;
      }
      api.post(`/api/catalog/orders/${orderId}/confirm`, { session_id: sessionId })
        .then(() => {
          setNotice('Payment received. The order is Ordered until the visit is scheduled.');
          return load();
        })
        .catch((err) => setError(getApiErrorMessage(err)));
      return;
    }
    if (checkout === 'cancel') {
      api.post(`/api/catalog/orders/${orderId}/cancel`)
        .then((response) => {
          const status = response.data?.order?.status;
          setNotice(status === 'cancelled'
            ? 'Checkout was cancelled. Nothing was charged.'
            : 'This order was already paid, so it was not cancelled.');
          return load();
        })
        .catch((err) => setError(getApiErrorMessage(err)));
    }
  }, [params]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter((item) => {
      if (sex !== 'any' && item.sex !== 'any' && item.sex !== sex) return false;
      if (needle) {
        return `${item.name} ${item.description} ${item.what_it_checks} ${item.category}`.toLowerCase().includes(needle);
      }
      if (kind !== 'all' && item.kind !== kind) return false;
      return true;
    });
  }, [items, kind, query, sex]);

  const cartItems = cart.map((id) => items.find((item) => item.id === id)).filter(Boolean);
  const cartTotal = cartItems.reduce((sum, item) => sum + item.price_cents, 0);

  const add = (item) => {
    setCart((current) => (current.includes(item.id) ? current : [...current, item.id]));
    setActive(null);
  };

  const suggest = async () => {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/api/catalog/suggest', {
        age: age === '' ? null : Number(age),
        sex: goalSex || null,
        goals,
        use_health_context: useHealth,
      });
      setSuggestion(data);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const checkout = async (ids, note) => {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/api/catalog/checkout', {
        item_ids: ids,
        suggestion_note: note || undefined,
      });
      if (data.checkout_url) {
        sessionStorage.setItem(PENDING_KEY, JSON.stringify(ids));
        setCart(dropFromCart(ids));
        window.location.assign(data.checkout_url);
        return;
      }
      setCart(dropFromCart(ids));
      setNotice(data.message || 'Order saved.');
      setSuggestion(null);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveLab = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post('/api/labs/results', {
        panel_name: panelName || 'My lab results',
        status: 'ready',
        biomarkers: [{ name: labName, value: labValue, unit: labUnit, status: 'entered' }],
        notify: false,
      });
      setLabName('');
      setLabValue('');
      setLabUnit('');
      setNotice('Result saved. MedAI can use it the next time you ask a question.');
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const uploadLab = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    setBusy(true);
    setError('');
    try {
      await api.post('/api/labs/results/upload', body);
      setNotice('File saved. MedAI can use those rows the next time you ask a question.');
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleGoal = (goal) => {
    setGoals((current) => (current.includes(goal) ? current.filter((item) => item !== goal) : [...current, goal]));
  };

  return (
    <Container maxWidth="lg" sx={{ py: 5 }}>
      <Typography variant="overline" color="primary">Labs and scans</Typography>
      <Typography variant="h2" sx={{ fontSize: { xs: '2.4rem', md: '3.2rem' }, mb: 1 }}>
        Pick what you want
      </Typography>
      <Typography color="text.secondary" sx={{ maxWidth: 720, mb: 2 }}>
        Choose blood panels, individual biomarkers, or scans. {priceNote} Nothing here is a diagnosis, and a clinician reviews results.
      </Typography>
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {notice ? <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert> : null}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ mb: 2 }}>
        {FILTERS.map((filter) => (
          <Button key={filter.id} variant={kind === filter.id ? 'contained' : 'outlined'} onClick={() => setKind(filter.id)}>
            {filter.label}
          </Button>
        ))}
        <TextField size="small" label="Search" value={query} onChange={(event) => setQuery(event.target.value)} />
        <TextField size="small" select label="Show" value={sex} onChange={(event) => setSex(event.target.value)} sx={{ minWidth: 140 }}>
          <MenuItem value="any">Everyone</MenuItem>
          <MenuItem value="female">Female ranges</MenuItem>
          <MenuItem value="male">Male ranges</MenuItem>
        </TextField>
      </Stack>
      {query.trim() ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Search looks through panels, biomarkers, and scans.
        </Typography>
      ) : null}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '2fr 1fr' }, gap: 2 }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, alignContent: 'start' }}>
          {visible.length === 0 ? (
            <Typography color="text.secondary">Nothing matches that filter.</Typography>
          ) : null}
          {visible.map((item) => (
            <Card key={item.id} variant="outlined">
              <CardContent>
                <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
                  <Chip size="small" label={item.category} />
                  {item.sex !== 'any' ? <Chip size="small" label={item.sex} /> : null}
                </Stack>
                <Typography variant="h6">{item.name}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ minHeight: 44, mt: 0.5 }}>{item.description}</Typography>
                <Typography sx={{ mt: 1, fontWeight: 700 }}>{money(item.price_cents)}</Typography>
                <Typography variant="caption" color="text.secondary">Placeholder price</Typography>
                <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                  <Button size="small" onClick={() => setActive(item)}>Details</Button>
                  <Button size="small" variant="contained" onClick={() => add(item)}>Add</Button>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Box>

        <Stack spacing={2}>
          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6">Cart</Typography>
              {cartItems.length === 0 ? <Typography color="text.secondary">Nothing selected yet.</Typography> : null}
              {cartItems.map((item) => (
                <Stack key={item.id} direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
                  <Typography variant="body2">{item.name}</Typography>
                  <Button size="small" onClick={() => setCart((current) => current.filter((id) => id !== item.id))}>Remove</Button>
                </Stack>
              ))}
              <Typography sx={{ mt: 1 }}>Total {money(cartTotal)}</Typography>
              <Button fullWidth variant="contained" sx={{ mt: 1 }} disabled={!cartItems.length || busy} onClick={() => checkout(cartItems.map((item) => item.id))}>
                Checkout
              </Button>
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6">Suggest a bundle</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Uses the age, sex, and goals you enter. Apple Health is used only when you leave that switch on, and only the summary already saved to your account.
              </Typography>
              <TextField size="small" fullWidth label="Age" value={age} onChange={(event) => setAge(event.target.value.replace(/[^\d]/g, '').slice(0, 3))} sx={{ mb: 1 }} />
              <TextField size="small" select fullWidth label="Sex" value={goalSex} onChange={(event) => setGoalSex(event.target.value)} sx={{ mb: 1 }}>
                <MenuItem value="">Prefer not to say</MenuItem>
                <MenuItem value="female">Female</MenuItem>
                <MenuItem value="male">Male</MenuItem>
              </TextField>
              <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mb: 1 }}>
                {GOALS.map((goal) => (
                  <Chip key={goal} label={goal} color={goals.includes(goal) ? 'primary' : 'default'} onClick={() => toggleGoal(goal)} />
                ))}
              </Stack>
              <FormControlLabel control={<Switch checked={useHealth} onChange={(event) => setUseHealth(event.target.checked)} />} label="Use my Apple Health summary" />
              <Button fullWidth variant="outlined" disabled={busy} onClick={suggest}>Suggest</Button>
              {suggestion ? (
                <Box sx={{ mt: 1 }}>
                  {suggestion.reasons.map((reason) => (
                    <Typography key={reason} variant="body2" sx={{ mb: 0.5 }}>{reason}</Typography>
                  ))}
                  <Button size="small" sx={{ mt: 1 }} onClick={() => checkout(suggestion.items.map((item) => item.id), suggestion.reasons.join(' '))}>
                    Add suggestion and checkout
                  </Button>
                </Box>
              ) : null}
            </CardContent>
          </Card>
        </Stack>
      </Box>

      <Typography variant="h5" sx={{ mt: 5, mb: 1 }}>Orders</Typography>
      <Stack spacing={1}>
        {orders.length === 0 ? <Typography color="text.secondary">No orders yet.</Typography> : null}
        {orders.map((order) => (
          <Card key={order.id} variant="outlined">
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography fontWeight={700}>{order.items.map((item) => item.name).join(', ')}</Typography>
                <Chip label={STATUS_LABEL[order.status] || order.status} color={order.status === 'results_ready' ? 'success' : 'default'} />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {money(order.total_cents)} · {new Date(order.created_at).toLocaleString()} · {order.price_note}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Stack>

      <Typography variant="h5" sx={{ mt: 5, mb: 1 }}>Add results</Typography>
      <Typography color="text.secondary" sx={{ mb: 1 }}>
        Enter a result or upload a .csv or .txt file with name, value, unit on each line. These rows are added to your educational answers alongside Apple Health. They are not a diagnosis.
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 1 }}>
        <TextField size="small" label="Panel name" value={panelName} onChange={(event) => setPanelName(event.target.value)} />
        <TextField size="small" label="Marker" value={labName} onChange={(event) => setLabName(event.target.value)} />
        <TextField size="small" label="Value" value={labValue} onChange={(event) => setLabValue(event.target.value)} />
        <TextField size="small" label="Unit" value={labUnit} onChange={(event) => setLabUnit(event.target.value)} />
        <Button variant="contained" disabled={busy || !labName || !labValue} onClick={saveLab}>Save</Button>
      </Stack>
      <Button component="label" variant="outlined">
        Upload CSV or text
        <input hidden type="file" accept=".csv,.txt,text/plain,text/csv" onChange={uploadLab} />
      </Button>

      <Dialog open={Boolean(active)} onClose={() => setActive(null)} fullWidth maxWidth="sm">
        {active ? (
          <>
            <DialogTitle>{active.name}</DialogTitle>
            <DialogContent>
              <Typography sx={{ mb: 1 }}>{active.description}</Typography>
              <Typography variant="subtitle2">What it checks</Typography>
              <Typography variant="body2" sx={{ mb: 1 }}>{active.what_it_checks}</Typography>
              <Typography variant="subtitle2">Prep</Typography>
              <Typography variant="body2" sx={{ mb: 1 }}>{active.prep_notes}</Typography>
              <Typography variant="subtitle2">Turnaround</Typography>
              <Typography variant="body2" sx={{ mb: 1 }}>{active.turnaround}</Typography>
              <Typography fontWeight={700}>{money(active.price_cents)}</Typography>
              <Typography variant="caption" color="text.secondary">{active.price_note}</Typography>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setActive(null)}>Close</Button>
              <Button variant="contained" onClick={() => add(active)}>Add to cart</Button>
            </DialogActions>
          </>
        ) : null}
      </Dialog>
    </Container>
  );
};

export default CatalogShop;
