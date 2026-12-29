import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import IntakePage from './IntakePage';
import api from '../../services/api';

jest.mock('../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
  },
  getApiErrorMessage: (error) => error?.response?.data?.detail || error?.message || 'Request failed',
}));

beforeEach(() => {
  api.get.mockImplementation((url) => {
    if (url === '/api/meds/prices') {
      return Promise.resolve({
        data: {
          cost_plus: [{ price_total_with_shipping: 12.4, source: 'Mark Cuban Cost Plus Drugs' }],
        },
      });
    }
    return Promise.resolve({ data: {} });
  });
});

const fillRefillForm = async () => {
  fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'patient@example.com' } });
  fireEvent.change(screen.getByLabelText(/Medication name and strength/i), { target: { value: 'atorvastatin 20mg' } });
  fireEvent.change(screen.getByLabelText(/Approximate date of last fill/i), { target: { value: '2026-10-01' } });
  fireEvent.mouseDown(
    screen.getByRole('combobox', { name: /Has your condition or medication list changed/i }),
  );
  fireEvent.click(await screen.findByRole('option', { name: 'No' }));
  fireEvent.change(screen.getByLabelText(/Relevant medical history/i), { target: { value: 'none' } });
  fireEvent.change(screen.getByLabelText(/Current medications/i), { target: { value: 'atorvastatin' } });
  fireEvent.change(screen.getByLabelText(/Allergies/i), { target: { value: 'none' } });
  fireEvent.click(screen.getByLabelText(/Florida resident/i));
  fireEvent.click(screen.getByLabelText(/I consent to an async clinical review/i));
};

const renderIntake = () =>
  render(
    <MemoryRouter initialEntries={['/intake/refill']}>
      <Routes>
        <Route path="/intake/:category" element={<IntakePage />} />
      </Routes>
    </MemoryRouter>,
  );

test('checkout failure keeps the visit unpaid and offers retry instead of queued success', async () => {
  api.post.mockImplementation((url) => {
    if (url === '/api/intake/submit') {
      return Promise.resolve({
        data: {
          success: true,
          intake_id: 'intake-1',
          lookup_token: 'lookup-token-value',
          category: 'refill',
          category_name: 'Prescription Refill',
          base_price_cents: 3900,
          discount_cents: 0,
          final_price_cents: 3900,
          your_referral_code: 'ABC12345',
          status: 'awaiting_payment',
        },
      });
    }
    if (url === '/api/payments/checkout') {
      const error = new Error('Checkout failed');
      error.response = { status: 400, data: { detail: 'Checkout could not be started.' } };
      return Promise.reject(error);
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });

  renderIntake();
  await fillRefillForm();
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Continue to payment/i })).not.toBeDisabled();
  });
  fireEvent.click(screen.getByRole('button', { name: /Continue to payment/i }));

  await waitFor(() => {
    expect(screen.getByText(/Payment needed/i)).toBeInTheDocument();
  });
  expect(screen.getByText(/Checkout could not be started/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Retry payment/i })).toBeInTheDocument();
  expect(screen.queryByText(/Request Submitted/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/queued for clinician review/i)).not.toBeInTheDocument();
});

test('checkout 503 keeps an awaiting_payment visit unpaid instead of showing queued review', async () => {
  api.post.mockImplementation((url) => {
    if (url === '/api/intake/submit') {
      return Promise.resolve({
        data: {
          success: true,
          intake_id: 'intake-1',
          lookup_token: 'lookup-token-value',
          category: 'refill',
          category_name: 'Prescription Refill',
          base_price_cents: 3900,
          discount_cents: 0,
          final_price_cents: 3900,
          your_referral_code: 'ABC12345',
          status: 'awaiting_payment',
        },
      });
    }
    if (url === '/api/payments/checkout') {
      const error = new Error('Checkout unavailable');
      error.response = { status: 503, data: { detail: 'Card payment is not configured.' } };
      return Promise.reject(error);
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });

  renderIntake();
  await fillRefillForm();
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Continue to payment/i })).not.toBeDisabled();
  });
  fireEvent.click(screen.getByRole('button', { name: /Continue to payment/i }));

  await waitFor(() => {
    expect(screen.getByText(/Payment needed/i)).toBeInTheDocument();
  });
  expect(screen.getByRole('button', { name: /Retry payment/i })).toBeInTheDocument();
  expect(screen.queryByText(/Request Submitted/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/queued for clinician review/i)).not.toBeInTheDocument();
});

test('checkout 503 still shows queued review when Stripe payments are not required', async () => {
  api.post.mockImplementation((url) => {
    if (url === '/api/intake/submit') {
      return Promise.resolve({
        data: {
          success: true,
          intake_id: 'intake-1',
          lookup_token: 'lookup-token-value',
          category: 'refill',
          category_name: 'Prescription Refill',
          base_price_cents: 3900,
          discount_cents: 0,
          final_price_cents: 3900,
          your_referral_code: 'ABC12345',
          status: 'pending_review',
        },
      });
    }
    if (url === '/api/payments/checkout') {
      const error = new Error('Checkout unavailable');
      error.response = { status: 503, data: { detail: 'Card payment is not configured.' } };
      return Promise.reject(error);
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });

  renderIntake();
  await fillRefillForm();
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Continue to payment/i })).not.toBeDisabled();
  });
  fireEvent.click(screen.getByRole('button', { name: /Continue to payment/i }));

  await waitFor(() => {
    expect(screen.getByText(/Request Submitted/i)).toBeInTheDocument();
  });
  expect(screen.getByText(/queued for clinician review/i)).toBeInTheDocument();
});

test('order summary shows due today, pharmacy estimate, and one-time charge copy', async () => {
  renderIntake();
  expect(screen.queryByText(/Estimated Total/i)).not.toBeInTheDocument();
  expect(screen.getByText(/Due today to MedAI/i)).toBeInTheDocument();
  expect(screen.getByText(/Medication \(paid to pharmacy, estimate\)/i)).toBeInTheDocument();
  expect(screen.getByText(/Estimated first-month total/i)).toBeInTheDocument();
  expect(screen.getByText(/One-time charge/i)).toBeInTheDocument();
  expect(screen.getByText(/No membership\. No automatic renewal\./i)).toBeInTheDocument();
  expect(screen.getByText(/Do you have insurance\?/i)).toBeInTheDocument();
});
