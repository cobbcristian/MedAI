import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Container,
  MenuItem,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import api, { getApiErrorMessage } from '../../services/api';

const STATUSES = [
  { id: 'ordered', label: 'Ordered' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'collected', label: 'Collected' },
  { id: 'results_ready', label: 'Results ready' },
];

function money(cents) {
  return `$${((Number(cents) || 0) / 100).toFixed(2)}`;
}

const AdminCatalogPage = () => {
  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = async () => {
    const [catalog, allOrders] = await Promise.all([
      api.get('/api/catalog/items'),
      api.get('/api/catalog/orders'),
    ]);
    setItems((catalog.data.items || []).map((item) => ({ ...item, draftPrice: String((item.price_cents / 100).toFixed(2)) })));
    setOrders(allOrders.data.orders || []);
  };

  useEffect(() => {
    load().catch((err) => setError(getApiErrorMessage(err)));
  }, []);

  const save = async (item) => {
    const dollars = Number(item.draftPrice);
    if (!Number.isFinite(dollars) || dollars < 0) {
      setError('Enter a price of zero or more.');
      return;
    }
    setError('');
    try {
      await api.patch(`/api/catalog/items/${item.id}`, {
        price_cents: Math.round(dollars * 100),
        available: item.available,
        name: item.name,
        description: item.description,
        what_it_checks: item.what_it_checks,
        prep_notes: item.prep_notes,
        turnaround: item.turnaround,
      });
      setNotice(`${item.name} saved. The price stays marked as a placeholder.`);
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const setStatus = async (order, status) => {
    try {
      await api.patch(`/api/catalog/orders/${order.id}`, { status });
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const cancelUnpaid = async (order) => {
    try {
      const { data } = await api.post(`/api/catalog/orders/${order.id}/cancel`);
      if (data.order?.status !== 'cancelled') {
        setNotice('Stripe already recorded payment, so this order was not cancelled.');
      }
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  const edit = (id, patch) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h4" sx={{ mb: 1 }}>Catalog and orders</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Prices are placeholders until a partner contract replaces them. Availability controls what members can add to a cart.
      </Typography>
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {notice ? <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert> : null}

      <Box sx={{ display: 'grid', gap: 2 }}>
        {items.map((item) => (
          <Box key={item.id} sx={{ p: 2, bgcolor: 'background.paper', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
            <Typography fontWeight={700}>{item.kind} · {item.category}</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1, mt: 1 }}>
              <TextField size="small" label="Name" value={item.name} onChange={(event) => edit(item.id, { name: event.target.value })} />
              <TextField size="small" label="Placeholder price (USD)" value={item.draftPrice} onChange={(event) => edit(item.id, { draftPrice: event.target.value })} />
              <TextField size="small" label="What it checks" value={item.what_it_checks} onChange={(event) => edit(item.id, { what_it_checks: event.target.value })} />
              <TextField size="small" label="Turnaround" value={item.turnaround} onChange={(event) => edit(item.id, { turnaround: event.target.value })} />
              <TextField size="small" label="Description" value={item.description} onChange={(event) => edit(item.id, { description: event.target.value })} />
              <TextField size="small" label="Prep" value={item.prep_notes} onChange={(event) => edit(item.id, { prep_notes: event.target.value })} />
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <Switch checked={item.available} onChange={(event) => edit(item.id, { available: event.target.checked })} />
                <Typography>{item.available ? 'Available' : 'Hidden'}</Typography>
              </Box>
              <Button variant="contained" onClick={() => save(item)}>Save</Button>
            </Box>
          </Box>
        ))}
      </Box>

      <Typography variant="h5" sx={{ mt: 4, mb: 1 }}>Orders</Typography>
      <Box sx={{ display: 'grid', gap: 1 }}>
        {orders.map((order) => (
          <Box key={order.id} sx={{ p: 2, bgcolor: 'background.paper', borderRadius: 2, display: 'grid', gridTemplateColumns: { xs: '1fr', md: '2fr 1fr auto' }, gap: 1, alignItems: 'center' }}>
            <Box>
              <Typography fontWeight={700}>{order.items.map((item) => item.name).join(', ')}</Typography>
              <Typography variant="body2" color="text.secondary">{money(order.total_cents)} · member {order.user_id}</Typography>
            </Box>
            {order.status === 'pending_payment' || order.status === 'cancelled' ? (
              <Box>
                <Typography>{order.status === 'pending_payment' ? 'Awaiting payment' : 'Cancelled'}</Typography>
                {order.status === 'pending_payment' ? (
                  <Button size="small" onClick={() => cancelUnpaid(order)}>Cancel unpaid order</Button>
                ) : null}
              </Box>
            ) : (
              <TextField select size="small" value={order.status} onChange={(event) => setStatus(order, event.target.value)}>
                {STATUSES.map((status) => (
                  <MenuItem key={status.id} value={status.id}>{status.label}</MenuItem>
                ))}
              </TextField>
            )}
          </Box>
        ))}
      </Box>
    </Container>
  );
};

export default AdminCatalogPage;
