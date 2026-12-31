import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import VisitStatusPage from './VisitStatusPage';
import api from '../../services/api';

jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
  getApiErrorMessage: (error) => error?.message || 'Request failed',
}));

beforeEach(() => {
  sessionStorage.clear();
  api.get.mockReset();
  api.post.mockReset();
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } });
  delete window.location;
  window.location = { assign: jest.fn() };
});

const renderStatus = (path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/visit/status/:lookupToken" element={<VisitStatusPage />} />
        <Route path="/visit/status" element={<VisitStatusPage />} />
      </Routes>
    </MemoryRouter>,
  );

test('status page shows stored payment and pending review without fake progress', async () => {
  api.get.mockResolvedValue({
    data: {
      intake_id: 'intake-1',
      category: 'glp1',
      category_name: 'Branded Self-Pay GLP-1',
      final_price_cents: 4900,
      status: 'pending_review',
      payment_status: 'paid',
      submitted_at: '2026-12-29T15:00:00+00:00',
      clinician_status: 'pending_review',
      pharmacy_name: 'LillyDirect Zepbound',
    },
  });
  renderStatus('/visit/status/abcdefghijklmnopqrstuv');
  await waitFor(() => {
    expect(screen.getByText(/Branded Self-Pay GLP-1/i)).toBeInTheDocument();
  });
  expect(screen.getAllByText(/Pending clinician review/i).length).toBeGreaterThan(0);
  expect(screen.getByText(/Payment: Paid/i)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Copy status link/i }));
  expect(navigator.clipboard.writeText).toHaveBeenCalled();
});

test('invalid token shows a not-found message without a stack trace', async () => {
  api.get.mockRejectedValue(new Error('Intake not found or token expired'));
  renderStatus('/visit/status/abcdefghijklmnopqrstuv');
  await waitFor(() => {
    expect(screen.getByText(/We couldn't find that visit/i)).toBeInTheDocument();
  });
  expect(screen.queryByText(/Traceback/i)).not.toBeInTheDocument();
});

test('unpaid visits offer Complete payment', async () => {
  api.get.mockResolvedValue({
    data: {
      intake_id: 'intake-1',
      category_name: 'Hair Loss',
      final_price_cents: 4900,
      status: 'awaiting_payment',
      payment_status: 'unpaid',
      submitted_at: '2026-12-29T15:00:00+00:00',
      clinician_status: 'pending_review',
    },
  });
  api.post.mockResolvedValue({ data: { checkout_url: null } });
  renderStatus('/visit/status/abcdefghijklmnopqrstuv');
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Complete payment/i })).toBeInTheDocument();
  });
});

test('pending payments stay labeled pending and can retry checkout', async () => {
  api.get.mockResolvedValue({
    data: {
      intake_id: 'intake-1',
      category_name: 'Hair Loss',
      final_price_cents: 4900,
      payment_status: 'pending',
      submitted_at: '2026-12-29T15:00:00+00:00',
      clinician_status: 'pending_review',
    },
  });
  renderStatus('/visit/status/abcdefghijklmnopqrstuv');
  await waitFor(() => {
    expect(screen.getByText(/Payment: Payment pending/i)).toBeInTheDocument();
  });
  expect(screen.getByRole('button', { name: /Complete payment/i })).toBeInTheDocument();
});

test('status checkout keeps the same visit estimate and drops another visit estimate', async () => {
  sessionStorage.setItem(
    'medai_async_rx_checkout',
    JSON.stringify({
      intakeId: 'other-intake',
      lookupToken: 'zzzzzzzzzzzzzzzzzzzzzz',
      medication: 'semaglutide',
      selectedPharmacy: 'lillydirect',
      medicationEstimate: { available: true, amount: 99, display: '$99.00' },
    }),
  );
  api.get.mockResolvedValue({
    data: {
      intake_id: 'intake-1',
      category: 'hair_loss',
      category_name: 'Hair Loss',
      final_price_cents: 4900,
      payment_status: 'unpaid',
      submitted_at: '2026-12-29T15:00:00+00:00',
      clinician_status: 'pending_review',
    },
  });
  api.post.mockResolvedValue({ data: { checkout_url: 'https://checkout.example/pay', session_id: 'cs_new' } });
  renderStatus('/visit/status/abcdefghijklmnopqrstuv');
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Complete payment/i })).toBeInTheDocument();
  });
  fireEvent.click(screen.getByRole('button', { name: /Complete payment/i }));
  await waitFor(() => {
    expect(window.location.assign).toHaveBeenCalledWith('https://checkout.example/pay');
  });
  const saved = JSON.parse(sessionStorage.getItem('medai_async_rx_checkout'));
  expect(saved.intakeId).toBe('intake-1');
  expect(saved.lookupToken).toBe('abcdefghijklmnopqrstuv');
  expect(saved.medicationEstimate).toBeUndefined();
  expect(saved.medication).toBeUndefined();
  expect(saved.selectedPharmacy).toBeUndefined();
});

test('status checkout preserves the estimate for the same visit', async () => {
  sessionStorage.setItem(
    'medai_async_rx_checkout',
    JSON.stringify({
      intakeId: 'intake-1',
      lookupToken: 'abcdefghijklmnopqrstuv',
      medication: 'finasteride',
      selectedPharmacy: 'costplus',
      medicationEstimate: { available: true, amount: 13.1, display: '$13.10 incl. shipping' },
    }),
  );
  api.get.mockResolvedValue({
    data: {
      intake_id: 'intake-1',
      category: 'hair_loss',
      category_name: 'Hair Loss',
      final_price_cents: 4900,
      payment_status: 'unpaid',
      submitted_at: '2026-12-29T15:00:00+00:00',
      clinician_status: 'pending_review',
    },
  });
  api.post.mockResolvedValue({ data: { checkout_url: 'https://checkout.example/pay', session_id: 'cs_same' } });
  renderStatus('/visit/status/abcdefghijklmnopqrstuv');
  await waitFor(() => {
    expect(screen.getByRole('button', { name: /Complete payment/i })).toBeInTheDocument();
  });
  fireEvent.click(screen.getByRole('button', { name: /Complete payment/i }));
  await waitFor(() => {
    expect(window.location.assign).toHaveBeenCalled();
  });
  const saved = JSON.parse(sessionStorage.getItem('medai_async_rx_checkout'));
  expect(saved.medicationEstimate.amount).toBe(13.1);
  expect(saved.medication).toBe('finasteride');
});

test('refunded visits show Refunded', async () => {
  api.get.mockResolvedValue({
    data: {
      intake_id: 'intake-1',
      category_name: 'Hair Loss',
      final_price_cents: 4900,
      payment_status: 'refunded',
      submitted_at: '2026-12-29T15:00:00+00:00',
      clinician_status: 'not_prescribed',
    },
  });
  renderStatus('/visit/status/abcdefghijklmnopqrstuv');
  await waitFor(() => {
    expect(screen.getByText(/Payment: Refunded/i)).toBeInTheDocument();
  });
});
