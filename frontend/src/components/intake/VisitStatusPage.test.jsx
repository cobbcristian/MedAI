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
  api.get.mockReset();
  api.post.mockReset();
  Object.assign(navigator, { clipboard: { writeText: jest.fn().mockResolvedValue(undefined) } });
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
