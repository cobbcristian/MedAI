import api, { getBackendBaseUrl } from './api';

export const caregiver = {
  listProfiles: () => api.get('/api/caregiver/profiles').then((r) => r.data),
  createProfile: (payload) => api.post('/api/caregiver/profiles', payload).then((r) => r.data),
  listMembers: (profileId) => api.get(`/api/caregiver/profiles/${profileId}/members`).then((r) => r.data),
  invite: (profileId, payload) => api.post(`/api/caregiver/profiles/${profileId}/invites`, payload).then((r) => r.data),
  listInvites: () => api.get('/api/caregiver/invites').then((r) => r.data),
  acceptInvite: (token) => api.post('/api/caregiver/invites/accept', { token }).then((r) => r.data),
  revokeMember: (profileId, membershipId) =>
    api.delete(`/api/caregiver/profiles/${profileId}/members/${membershipId}`),
  medicationBoard: (profileId) =>
    api.get(`/api/caregiver/profiles/${profileId}/medications`).then((r) => r.data),
  addMedication: (profileId, payload) =>
    api.post(`/api/caregiver/profiles/${profileId}/medications`, payload).then((r) => r.data),
  confirmMedication: (profileId, medicationId) =>
    api.post(`/api/caregiver/profiles/${profileId}/medications/${medicationId}/confirm`).then((r) => r.data),
  uploadDocument: (profileId, file, extractedText) => {
    const form = new FormData();
    form.append('file', file);
    if (extractedText) {
      form.append('extractedText', extractedText);
    }
    return api
      .post(`/api/caregiver/profiles/${profileId}/medications/documents`, form)
      .then((r) => r.data);
  },
  resolveFlag: (profileId, flagId, payload) =>
    api.post(`/api/caregiver/profiles/${profileId}/flags/${flagId}/resolve`, payload).then((r) => r.data),
  listVisits: (profileId) => api.get(`/api/caregiver/profiles/${profileId}/visits`).then((r) => r.data),
  createVisit: (profileId, payload) =>
    api.post(`/api/caregiver/profiles/${profileId}/visits`, payload).then((r) => r.data),
  generateVisitPrep: (profileId, visitId) =>
    api
      .post(`/api/caregiver/profiles/${profileId}/visit-prep`, null, { params: visitId ? { visitId } : {} })
      .then((r) => r.data),
  listUpdates: (profileId) => api.get(`/api/caregiver/profiles/${profileId}/updates`).then((r) => r.data),
  shareUpdate: (profileId, updateId) =>
    api.post(`/api/caregiver/profiles/${profileId}/updates/${updateId}/share`).then((r) => r.data),
  listShares: (profileId, updateId) =>
    api.get(`/api/caregiver/profiles/${profileId}/updates/${updateId}/share`).then((r) => r.data),
  revokeShare: (profileId, linkId) =>
    api.post(`/api/caregiver/profiles/${profileId}/share-links/${linkId}/revoke`).then((r) => r.data),
  publicUpdate: (token) => api.get(`/api/public/family-updates/${token}`).then((r) => r.data),
  publicPdfUrl: (token) => `${getBackendBaseUrl()}/api/public/family-updates/${token}/pdf`,
  verifyEmail: (token) => api.post('/api/auth/verify-email', { token }).then((r) => r.data),
  resendVerification: () => api.post('/api/auth/resend-verification').then((r) => r.data),
};

export default caregiver;
