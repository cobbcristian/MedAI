import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MedicationJournalPage from './MedicationJournalPage';
import api from '../../services/api';

jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
  getApiErrorMessage: (error) => error?.message || 'Request failed',
}));

beforeEach(() => {
  api.get.mockImplementation((url) => {
    if (url === '/api/journal/medications') {
      return Promise.resolve({
        data: {
          medications: [
            {
              id: 'med-1',
              name: 'semaglutide',
              strength: '0.25 mg',
              schedule: 'weekly',
              last_fill_date: '2026-12-01',
              days_supply: 28,
              overdue: false,
              label: 'Refill due in 3 days',
            },
          ],
        },
      });
    }
    if (url === '/api/journal/entries') return Promise.resolve({ data: { entries: [] } });
    if (url === '/api/wearables/health-context') return Promise.resolve({ data: { context: { metrics: [] } } });
    if (url === '/api/journal/export') {
      return Promise.resolve({
        data: {
          disclaimer: 'not a diagnosis',
          medications: [{ id: 'med-1', name: 'semaglutide', dose_history: [], side_effects: [], weights: [] }],
        },
      });
    }
    return Promise.resolve({ data: {} });
  });
});

test('journal shows refill link and urgent-care note for severe symptoms', async () => {
  render(
    <MemoryRouter>
      <MedicationJournalPage />
    </MemoryRouter>,
  );
  await waitFor(() => {
    expect(screen.getAllByText(/semaglutide/i).length).toBeGreaterThan(0);
  });
  expect(screen.getByRole('link', { name: /\$39 refill/i })).toHaveAttribute('href', '/intake/refill');
  fireEvent.click(screen.getByLabelText(/trouble breathing/i));
  expect(screen.getAllByText(/Call 911 for emergencies/i).length).toBeGreaterThan(0);
});
