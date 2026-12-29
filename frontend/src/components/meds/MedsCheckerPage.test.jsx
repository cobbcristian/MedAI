import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MedsCheckerPage from './MedsCheckerPage';
import api from '../../services/api';

jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
  getApiErrorMessage: (error) => error?.message || 'Request failed',
}));

jest.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <MedsCheckerPage />
    </MemoryRouter>,
  );

test('cash-only results show shipping-inclusive price', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/api/meds/insurance') return Promise.resolve({ data: { cards: [] } });
    if (url === '/api/meds/search') return Promise.resolve({ data: { concept: { name: 'finasteride' } } });
    if (url === '/api/meds/prices') {
      return Promise.resolve({
        data: {
          cost_plus: [{ price_total_with_shipping: 13.1, source: 'Mark Cuban Cost Plus Drugs' }],
          nadac_benchmark: { acquisition_cost: 4.2, source: 'CMS NADAC' },
        },
      });
    }
    return Promise.reject(new Error(`unexpected ${url}`));
  });
  api.post.mockResolvedValue({
    data: {
      found: true,
      estimate_only: false,
      coverage: { data_available: false, covered: null },
      cash_prices: { best_cost_plus: { price_total_with_shipping: 13.1 } },
      alternatives: [],
      summary: 'Cash price at Cost Plus Drugs.',
    },
  });

  renderPage();
  fireEvent.change(screen.getByLabelText(/Search a medication/i), { target: { value: 'finasteride' } });
  fireEvent.click(screen.getByRole('button', { name: /Check prices/i }));

  await waitFor(() => {
    expect(screen.getAllByText(/incl\. shipping/i).length).toBeGreaterThan(0);
  });
  expect(screen.getByText(/Can't compare|Lowest estimated cost/i)).toBeInTheDocument();
});

test('cash plus insurance shows formulary details without guaranteeing coverage', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/api/meds/insurance') {
      return Promise.resolve({ data: { cards: [{ id: 'c1', payer_name: 'Wellcare', member_id_masked: '•••• 1234', plan_key: 'partd:S4802-083-000' }] } });
    }
    if (url === '/api/meds/prices') {
      return Promise.resolve({ data: { cost_plus: [{ price_total_with_shipping: 10.66, source: 'Mark Cuban Cost Plus Drugs' }] } });
    }
    return Promise.resolve({ data: {} });
  });
  api.post.mockResolvedValue({
    data: {
      found: true,
      estimate_only: false,
      coverage: {
        data_available: true,
        covered: true,
        best: { tier_label: 'Tier 1', prior_authorization: false, step_therapy: false, quantity_limit: null },
      },
      estimated_copay: { amount: 5 },
      alternatives: [{ name: 'simvastatin', coverage: { tier_label: 'Tier 1' }, cheapest_cash_price: { price_total_with_shipping: 9.5 } }],
      summary: "Listed as covered on this plan's formulary.",
    },
  });
  renderPage();
  fireEvent.change(screen.getByLabelText(/Search a medication/i), { target: { value: 'atorvastatin' } });
  fireEvent.click(screen.getByRole('button', { name: /Check prices/i }));
  await waitFor(() => {
    expect(screen.getAllByText(/Listed as covered on this plan's formulary/i).length).toBeGreaterThan(0);
  });
  expect(screen.getByText(/Tier: Tier 1/i)).toBeInTheDocument();
  expect(screen.getByText(/Lowest estimated cost: insurance/i)).toBeInTheDocument();
  expect(screen.queryByText(/coverage is guaranteed/i)).not.toBeInTheDocument();
});

test('signed-in lookup without a strength keeps the cash price range', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/api/meds/insurance') return Promise.resolve({ data: { cards: [] } });
    if (url === '/api/meds/prices') {
      return Promise.resolve({
        data: {
          cost_plus: [
            { strength: '1mg', price_total_with_shipping: 13.1 },
            { strength: '5mg', price_total_with_shipping: 18.4 },
          ],
        },
      });
    }
    return Promise.resolve({ data: {} });
  });
  api.post.mockResolvedValue({
    data: {
      found: true,
      estimate_only: false,
      coverage: { data_available: false },
      cash_prices: {
        best_cost_plus: { price_total_with_shipping: 13.1 },
        cost_plus: [
          { strength: '1mg', price_total_with_shipping: 13.1 },
          { strength: '5mg', price_total_with_shipping: 18.4 },
        ],
      },
      alternatives: [],
    },
  });
  renderPage();
  fireEvent.change(screen.getByLabelText(/Search a medication/i), { target: { value: 'finasteride' } });
  fireEvent.click(screen.getByRole('button', { name: /Check prices/i }));
  await waitFor(() => {
    expect(screen.getAllByText(/varies by strength/i).length).toBeGreaterThan(0);
  });
  expect(screen.queryByText(/Cash price: \$13\.10 incl\. shipping/i)).not.toBeInTheDocument();
});

test('empty prices rows fall back to answer strengths and keep the cash range', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/api/meds/insurance') return Promise.resolve({ data: { cards: [] } });
    if (url === '/api/meds/prices') {
      return Promise.resolve({ data: { cost_plus: [] } });
    }
    return Promise.resolve({ data: {} });
  });
  api.post.mockResolvedValue({
    data: {
      found: true,
      estimate_only: false,
      coverage: { data_available: true, covered: true },
      estimated_copay: { amount: 25 },
      cash_prices: {
        best_cost_plus: { price_total_with_shipping: 13.1 },
        cost_plus: [
          { strength: '1mg', price_total_with_shipping: 13.1 },
          { strength: '5mg', price_total_with_shipping: 18.4 },
        ],
      },
      alternatives: [],
    },
  });
  renderPage();
  fireEvent.change(screen.getByLabelText(/Search a medication/i), { target: { value: 'finasteride' } });
  fireEvent.click(screen.getByRole('button', { name: /Check prices/i }));
  await waitFor(() => {
    expect(screen.getAllByText(/varies by strength/i).length).toBeGreaterThan(0);
  });
  expect(screen.getByText(/Lowest estimated cost: cash/i)).toBeInTheDocument();
  expect(screen.queryByText(/Lowest estimated cost: insurance/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/Cash price: \$13\.10 incl\. shipping/i)).not.toBeInTheDocument();
});

test('estimate-only insurance responses show the employer-plan notice', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/api/meds/insurance') return Promise.resolve({ data: { cards: [{ id: 'c1', payer_name: 'Aetna', member_id_masked: '****12' }] } });
    if (url === '/api/meds/prices') {
      return Promise.resolve({ data: { cost_plus: [{ price_total_with_shipping: 20 }] } });
    }
    return Promise.resolve({ data: {} });
  });
  api.post.mockResolvedValue({
    data: {
      found: true,
      estimate_only: true,
      coverage: { data_available: false },
      estimated_copay: { amount: 25 },
      alternatives: [],
      summary: 'ESTIMATE ONLY',
    },
  });

  renderPage();
  fireEvent.change(screen.getByLabelText(/Search a medication/i), { target: { value: 'sildenafil' } });
  fireEvent.click(screen.getByRole('button', { name: /Check prices/i }));
  await waitFor(() => {
    expect(screen.getByText(/Estimate only: your employer plan has no public formulary/i)).toBeInTheDocument();
  });
});

test('upstream errors show a retry message', async () => {
  api.get.mockImplementation((url) => {
    if (url === '/api/meds/insurance') return Promise.resolve({ data: { cards: [] } });
    if (url === '/api/meds/prices') return Promise.reject(new Error('Cost Plus is not responding'));
    return Promise.resolve({ data: {} });
  });
  renderPage();
  fireEvent.change(screen.getByLabelText(/Search a medication/i), { target: { value: 'tretinoin' } });
  fireEvent.click(screen.getByRole('button', { name: /Check prices/i }));
  await waitFor(() => {
    expect(screen.getByText(/Cost Plus is not responding/i)).toBeInTheDocument();
  });
  expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
});
