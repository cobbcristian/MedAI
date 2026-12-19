import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CaregiverCoordinationPage from './CaregiverCoordinationPage';
import { caregiver } from '../../services/caregiverApi';

let mockUser = { email: 'alex@care.test', emailVerified: true, name: 'Alex Caregiver' };

jest.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

jest.mock('../../services/caregiverApi', () => ({
  caregiver: {
    listProfiles: jest.fn(),
    listInvites: jest.fn(),
    listMembers: jest.fn(),
    medicationBoard: jest.fn(),
    listVisits: jest.fn(),
    listUpdates: jest.fn(),
    createProfile: jest.fn(),
    verifyEmail: jest.fn(),
    resendVerification: jest.fn(),
    addMedication: jest.fn(),
    listShares: jest.fn(),
    generateVisitPrep: jest.fn(),
  },
}));

beforeEach(() => {
  mockUser = { email: 'alex@care.test', emailVerified: true, name: 'Alex Caregiver' };
  localStorage.removeItem('medai.activeCareProfileId');
  caregiver.listProfiles.mockResolvedValue([
    { id: '1', displayName: 'Alex Caregiver', kind: 'SELF', relationship: 'Self', role: 'OWNER' },
    { id: '2', displayName: 'Margaret Chen', kind: 'CARED_FOR', relationship: 'Parent', role: 'OWNER' },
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

test('helpers can view a family update and cannot create a private share link', async () => {
  caregiver.listProfiles.mockResolvedValue([
    { id: '2', displayName: 'Margaret Chen', kind: 'CARED_FOR', relationship: 'Parent', role: 'HELPER' },
  ]);
  caregiver.listUpdates.mockResolvedValue([
    { id: 'u1', title: 'Family update for Margaret Chen', body: 'Family update for Margaret Chen\nOrganizational summary.' },
  ]);
  render(<CaregiverCoordinationPage />);
  await waitFor(() => {
    expect(screen.getByLabelText('Active profile')).toBeInTheDocument();
  });
  await userEvent.click(screen.getByRole('tab', { name: /visits and updates/i }));
  expect(await screen.findByText(/Family update for Margaret Chen/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /create private link/i })).not.toBeInTheDocument();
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

test('keeps the newly selected profile after a slow save on the previous profile', async () => {
  let finishAdd;
  caregiver.addMedication.mockImplementation(() => new Promise((resolve) => {
    finishAdd = resolve;
  }));
  caregiver.medicationBoard.mockImplementation((profileId) => Promise.resolve({
    medications: String(profileId) === '2'
      ? [{ id: 'm2', name: 'Margaret Med', dosage: '5 mg', reviewStatus: 'CONFIRMED', sourceKind: 'MANUAL' }]
      : [{ id: 'm1', name: 'Alex Med', dosage: '10 mg', reviewStatus: 'CONFIRMED', sourceKind: 'MANUAL' }],
    flags: [],
    documents: [],
    disclaimer: 'This check only compares names and dosages on the list. It is not medical advice.',
  }));

  render(<CaregiverCoordinationPage />);
  await waitFor(() => {
    expect(screen.getByLabelText('Active profile')).toBeInTheDocument();
  });

  await userEvent.click(screen.getByRole('tab', { name: /medication list/i }));
  expect(await screen.findByText(/Alex Med/i)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Name'), 'Vitamin D');
  await userEvent.click(screen.getByRole('button', { name: /add to list/i }));

  await userEvent.click(screen.getByLabelText('Active profile'));
  await userEvent.click(await screen.findByRole('option', { name: /Margaret Chen/i }));
  await waitFor(() => {
    expect(localStorage.getItem('medai.activeCareProfileId')).toBe('2');
  });

  finishAdd({ id: 'm3' });
  expect(await screen.findByText(/Margaret Med/i)).toBeInTheDocument();
  expect(screen.queryByText(/Alex Med/i)).not.toBeInTheDocument();
});

test('lets an unverified account resend a verification email', async () => {
  mockUser = { email: 'alex@care.test', emailVerified: false, name: 'Alex Caregiver' };
  caregiver.resendVerification.mockResolvedValue({ verificationToken: 'fresh-token' });
  render(<CaregiverCoordinationPage />);

  const resend = await screen.findByRole('button', { name: 'Resend verification email' });
  expect(resend).toHaveTextContent(/^Resend verification email$/);
  await userEvent.click(resend);
  await waitFor(() => {
    expect(caregiver.resendVerification).toHaveBeenCalled();
  });
  await waitFor(() => {
    expect(screen.getByLabelText('Verification token')).toHaveValue('fresh-token');
  });
});
