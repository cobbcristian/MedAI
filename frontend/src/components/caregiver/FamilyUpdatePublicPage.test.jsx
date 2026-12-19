import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FamilyUpdatePublicPage from './FamilyUpdatePublicPage';
import { caregiver } from '../../services/caregiverApi';

jest.mock('../../services/caregiverApi', () => ({
  caregiver: {
    publicUpdate: jest.fn(),
    publicPdfUrl: (token) => `https://medai-fl-api.azurewebsites.net/api/public/family-updates/${token}/pdf`,
  },
}));

test('public family update shows the note and no ads or donation prompts', async () => {
  caregiver.publicUpdate.mockResolvedValue({
    title: 'Family update for Margaret Chen',
    body: 'Family update for Margaret Chen\nMedications on the confirmed list\n- Lisinopril, 10 mg\nThis note is an organizational summary for the family. It is not medical advice and does not replace the clinician.',
    disclaimer: 'This note is an organizational summary for the family. It is not medical advice and does not replace the clinician.',
  });

  render(
    <MemoryRouter initialEntries={['/family-update/abc']}>
      <Routes>
        <Route path="/family-update/:token" element={<FamilyUpdatePublicPage />} />
      </Routes>
    </MemoryRouter>
  );

  await waitFor(() => {
    expect(screen.getAllByText(/Family update for Margaret Chen/i).length).toBeGreaterThan(0);
  });
  expect(screen.getAllByText(/not medical advice/i).length).toBeGreaterThan(0);
  expect(screen.queryByText(/donat/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/sponsored/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/pricing/i)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /print/i })).toBeInTheDocument();
});
