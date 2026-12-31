import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PaymentResultPage from './PaymentResultPage';
import api from '../../services/api';

jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
  getApiErrorMessage: (error) => error?.message || 'Request failed',
}));

beforeEach(() => {
  sessionStorage.clear();
  api.get.mockReset();
  api.post.mockReset();
  api.get.mockResolvedValue({ data: {} });
});

test('success page confirms payment from session_id without a lookup token in the URL', async () => {
  sessionStorage.setItem(
    'medai_async_rx_checkout',
    JSON.stringify({
      intakeId: 'intake-1',
      lookupToken: 'lookup-token-value',
      category: 'glp1',
      sessionId: 'cs_test_123',
    }),
  );
  api.get.mockImplementation((url) => {
    if (String(url).startsWith('/api/intake/confirm/')) {
      return Promise.resolve({
        data: { selected_pharmacy: 'lillydirect', pharmacy_name: 'LillyDirect Zepbound', final_price_cents: 4900 },
      });
    }
    return Promise.resolve({
      data: {
        success: true,
        paid: true,
        payment_status: 'paid',
        amount_cents: 4900,
        product_type: 'visit',
      },
    });
  });

  render(
    <MemoryRouter initialEntries={['/intake/payment/success?session_id=cs_test_123&intake_id=intake-1']}>
      <PaymentResultPage outcome="success" />
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(screen.getByText(/Payment received/i)).toBeInTheDocument();
  });
  expect(api.get).toHaveBeenCalledWith('/api/payments/session/cs_test_123', {
    headers: { 'X-Async-Rx-Lookup-Token': 'lookup-token-value' },
  });
  expect(screen.getByText(/Amount paid to MedAI/i)).toBeInTheDocument();
  expect(screen.getByText(/Medication billed separately by/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Check your visit status/i })).toBeInTheDocument();
  expect(JSON.parse(sessionStorage.getItem('medai_async_rx_checkout')).lookupToken).toBe(
    'lookup-token-value',
  );
});

test('success page can confirm payment again after refresh', async () => {
  sessionStorage.setItem(
    'medai_async_rx_checkout',
    JSON.stringify({
      intakeId: 'intake-1',
      lookupToken: 'lookup-token-value',
      category: 'glp1',
      sessionId: 'cs_test_123',
    }),
  );
  api.get.mockImplementation((url) => {
    if (String(url).startsWith('/api/intake/confirm/')) {
      return Promise.resolve({ data: { pharmacy_name: 'Cost Plus Drugs' } });
    }
    return Promise.resolve({
      data: {
        success: true,
        paid: true,
        payment_status: 'paid',
        amount_cents: 4900,
        product_type: 'visit',
      },
    });
  });

  const { unmount } = render(
    <MemoryRouter initialEntries={['/intake/payment/success?session_id=cs_test_123&intake_id=intake-1']}>
      <PaymentResultPage outcome="success" />
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(screen.getByText(/Payment received/i)).toBeInTheDocument();
  });
  unmount();

  render(
    <MemoryRouter initialEntries={['/intake/payment/success?session_id=cs_test_123&intake_id=intake-1']}>
      <PaymentResultPage outcome="success" />
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(screen.getByText(/Payment received/i)).toBeInTheDocument();
  });
  expect(api.get.mock.calls.filter(([url]) => String(url).startsWith('/api/payments/session/')).length).toBe(2);
});

test('success page does not poll payment status without a stored lookup token', async () => {
  render(
    <MemoryRouter initialEntries={['/intake/payment/success?session_id=cs_test_123&intake_id=intake-1']}>
      <PaymentResultPage outcome="success" />
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(screen.getByText(/Payment confirmation unavailable/i)).toBeInTheDocument();
  });
  expect(api.get).not.toHaveBeenCalled();
});

test('cancel page retries checkout with the lookup token from sessionStorage', async () => {
  sessionStorage.setItem(
    'medai_async_rx_checkout',
    JSON.stringify({
      intakeId: 'intake-1',
      lookupToken: 'lookup-token-value',
      category: 'glp1',
      sessionId: 'cs_test_123',
    }),
  );
  api.post.mockResolvedValue({ data: { checkout_url: null, already_paid: true } });

  render(
    <MemoryRouter initialEntries={['/intake/payment/cancel?intake_id=intake-1&category=glp1']}>
      <PaymentResultPage outcome="cancel" />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole('button', { name: /Return to checkout/i }));

  await waitFor(() => {
    expect(api.post).toHaveBeenCalledWith('/api/payments/checkout', {
      intake_id: 'intake-1',
      lookup_token: 'lookup-token-value',
    });
  });
});

test('already-paid cancel retry polls the paid session instead of a newer stored session', async () => {
  sessionStorage.setItem(
    'medai_async_rx_checkout',
    JSON.stringify({
      intakeId: 'intake-1',
      lookupToken: 'lookup-token-value',
      category: 'glp1',
      sessionId: 'cs_newer_canceled',
    }),
  );
  api.post.mockResolvedValue({
    data: {
      checkout_url: null,
      already_paid: true,
      payment: { stripe_checkout_session_id: 'cs_paid_session' },
    },
  });
  api.get.mockImplementation((url) => {
    if (String(url).startsWith('/api/intake/confirm/')) {
      return Promise.resolve({ data: { pharmacy_name: 'LillyDirect Zepbound' } });
    }
    return Promise.resolve({
      data: {
        success: true,
        paid: true,
        payment_status: 'paid',
        amount_cents: 4900,
        product_type: 'visit',
      },
    });
  });

  render(
    <MemoryRouter initialEntries={['/intake/payment/cancel?intake_id=intake-1&category=glp1']}>
      <Routes>
        <Route path="/intake/payment/cancel" element={<PaymentResultPage outcome="cancel" />} />
        <Route path="/intake/payment/success" element={<PaymentResultPage outcome="success" />} />
      </Routes>
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole('button', { name: /Return to checkout/i }));

  await waitFor(() => {
    expect(screen.getByText(/Payment received/i)).toBeInTheDocument();
  });
  expect(api.get).toHaveBeenCalledWith('/api/payments/session/cs_paid_session', {
    headers: { 'X-Async-Rx-Lookup-Token': 'lookup-token-value' },
  });
  expect(api.get).not.toHaveBeenCalledWith(
    '/api/payments/session/cs_newer_canceled',
    expect.anything(),
  );
});
