import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LabNextStepsPanel from './LabNextStepsPanel';

beforeEach(() => {
  Object.assign(navigator, {
    clipboard: { writeText: jest.fn().mockResolvedValue(undefined) },
  });
});

test('groups markers and copies clinician questions', async () => {
  render(
    <MemoryRouter>
      <LabNextStepsPanel
        observations={[
          {
            id: '1',
            name: 'LDL',
            value: '160',
            unit: 'mg/dL',
            reference_range: '< 100',
            observed_at: '2026-12-01',
            status: 'high',
          },
          {
            id: '2',
            name: 'HDL',
            value: '55',
            unit: 'mg/dL',
            reference_range: '> 40',
            observed_at: '2026-12-01',
          },
        ]}
      />
    </MemoryRouter>,
  );

  expect(screen.getByText(/Outside reference range/i)).toBeInTheDocument();
  expect(screen.getAllByText(/LDL/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: /Copy questions/i }));
  expect(navigator.clipboard.writeText).toHaveBeenCalled();
  expect(screen.getAllByText(/not a diagnosis/i).length).toBeGreaterThan(0);
});

test('sample data stays labeled as sample', () => {
  render(
    <MemoryRouter>
      <LabNextStepsPanel
        observations={[
          {
            id: 's1',
            name: 'Fasting Glucose',
            value: '88',
            unit: 'mg/dL',
            reference_range: '70-99',
            sample: true,
          },
        ]}
      />
    </MemoryRouter>,
  );
  expect(screen.getByText(/Sample data/i)).toBeInTheDocument();
});
