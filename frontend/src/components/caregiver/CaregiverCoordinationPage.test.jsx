import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CaregiverCoordinationPage from './CaregiverCoordinationPage';
import { caregiver } from '../../services/caregiverApi';

jest.mock('../../services/caregiverApi', () => ({
  loginCaregiver: jest.fn(),
  registerCaregiver: jest.fn(),
  caregiver: {
    listProfiles: jest.fn(),
    listInvites: jest.fn(),
    listMembers: jest.fn(),
    medicationBoard: jest.fn(),
    listVisits: jest.fn(),
    listUpdates: jest.fn(),
    createProfile: jest.fn(),
  },
}));

beforeEach(() => {
  localStorage.setItem('token', 'test-token');
  localStorage.removeItem('medai.activeCareProfileId');
  caregiver.listProfiles.mockResolvedValue([
    { id: 1, displayName: 'Alex Caregiver', kind: 'SELF', relationship: 'Self', role: 'OWNER' },
    { id: 2, displayName: 'Margaret Chen', kind: 'CARED_FOR', relationship: 'Parent', role: 'OWNER' },
  ]);
  caregiver.listInvites.mockResolvedValue([]);
  caregiver.listMembers.mockResolvedValue([]);
  caregiver.medicationBoard.mockResolvedValue({
    medications: [],
    flags: [],
    documents: [],
    disclaimer: 'This check only compares names and dosages on the list. It is not medical advice.',
  });
  caregiver.listVisits.mockResolvedValue([]);
  caregiver.listUpdates.mockResolvedValue([]);
});

test('switches between the signed-in profile and a cared-for profile', async () => {
  render(<CaregiverCoordinationPage />);

  await waitFor(() => {
    expect(screen.getByLabelText('Active profile')).toBeInTheDocument();
  });

  await userEvent.click(screen.getByLabelText('Active profile'));
  await userEvent.click(await screen.findByRole('option', { name: /Margaret Chen/i }));

  await waitFor(() => {
    expect(localStorage.getItem('medai.activeCareProfileId')).toBe('2');
  });
  expect(screen.getByText(/Switched to Margaret Chen/i)).toBeInTheDocument();
});

test('still loads profiles when invites cannot be listed', async () => {
  caregiver.listInvites.mockRejectedValue({ response: { data: { message: 'Verify your email' } } });
  render(<CaregiverCoordinationPage />);

  await waitFor(() => {
    expect(screen.getByLabelText('Active profile')).toBeInTheDocument();
  });
  expect(screen.queryByText(/Verify your email/i)).not.toBeInTheDocument();
});

test('ignores a failed load for a profile that is no longer active', async () => {
  let rejectFirst;
  caregiver.listMembers.mockImplementation((profileId) => {
    if (String(profileId) === '1') {
      return new Promise((_, reject) => {
        rejectFirst = reject;
      });
    }
    return Promise.resolve([]);
  });

  render(<CaregiverCoordinationPage />);
  await waitFor(() => {
    expect(screen.getByLabelText('Active profile')).toBeInTheDocument();
  });

  await userEvent.click(screen.getByLabelText('Active profile'));
  await userEvent.click(await screen.findByRole('option', { name: /Margaret Chen/i }));
  await waitFor(() => {
    expect(localStorage.getItem('medai.activeCareProfileId')).toBe('2');
  });

  rejectFirst({ response: { data: { message: 'Old profile failed' } } });
  await waitFor(() => {
    expect(screen.queryByText(/Old profile failed/i)).not.toBeInTheDocument();
  });
});
