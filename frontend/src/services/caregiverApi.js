import axios from 'axios';

const localApi = typeof window !== 'undefined' && window.location.hostname === 'localhost'
  ? 'http://localhost:8080'
  : 'https://medai-production-45a2.up.railway.app';

const caregiverApi = axios.create({
  baseURL: process.env.REACT_APP_API_URL || localApi,
  timeout: 15000,
});

caregiverApi.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function loginCaregiver(username, password) {
  const response = await caregiverApi.post('/api/auth/login', { username, password });
  localStorage.setItem('token', response.data.accessToken);
  if (response.data.refreshToken) {
    localStorage.setItem('refreshToken', response.data.refreshToken);
  }
  return response.data;
}

export async function registerCaregiver(payload) {
  const response = await caregiverApi.post('/api/public/family-updates/register', payload);
  return response.data;
}

export const caregiver = {
  listProfiles: () => caregiverApi.get('/api/caregiver/profiles').then((r) => r.data),
  createProfile: (payload) => caregiverApi.post('/api/caregiver/profiles', payload).then((r) => r.data),
  listMembers: (profileId) => caregiverApi.get(`/api/caregiver/profiles/${profileId}/members`).then((r) => r.data),
  invite: (profileId, payload) => caregiverApi.post(`/api/caregiver/profiles/${profileId}/invites`, payload).then((r) => r.data),
  listInvites: () => caregiverApi.get('/api/caregiver/invites').then((r) => r.data),
  acceptInvite: (token) => caregiverApi.post('/api/caregiver/invites/accept', { token }).then((r) => r.data),
  revokeMember: (profileId, membershipId) =>
    caregiverApi.delete(`/api/caregiver/profiles/${profileId}/members/${membershipId}`),
  medicationBoard: (profileId) =>
    caregiverApi.get(`/api/caregiver/profiles/${profileId}/medications`).then((r) => r.data),
  addMedication: (profileId, payload) =>
    caregiverApi.post(`/api/caregiver/profiles/${profileId}/medications`, payload).then((r) => r.data),
  confirmMedication: (profileId, medicationId) =>
    caregiverApi.post(`/api/caregiver/profiles/${profileId}/medications/${medicationId}/confirm`).then((r) => r.data),
  uploadDocument: (profileId, file, extractedText) => {
    const form = new FormData();
    form.append('file', file);
    if (extractedText) {
      form.append('extractedText', extractedText);
    }
    return caregiverApi
      .post(`/api/caregiver/profiles/${profileId}/medications/documents`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  resolveFlag: (profileId, flagId, payload) =>
    caregiverApi.post(`/api/caregiver/profiles/${profileId}/flags/${flagId}/resolve`, payload).then((r) => r.data),
  listVisits: (profileId) => caregiverApi.get(`/api/caregiver/profiles/${profileId}/visits`).then((r) => r.data),
  createVisit: (profileId, payload) =>
    caregiverApi.post(`/api/caregiver/profiles/${profileId}/visits`, payload).then((r) => r.data),
  generateVisitPrep: (profileId, visitId) =>
    caregiverApi
      .post(`/api/caregiver/profiles/${profileId}/visit-prep`, null, { params: visitId ? { visitId } : {} })
      .then((r) => r.data),
  listUpdates: (profileId) => caregiverApi.get(`/api/caregiver/profiles/${profileId}/updates`).then((r) => r.data),
  shareUpdate: (profileId, updateId) =>
    caregiverApi.post(`/api/caregiver/profiles/${profileId}/updates/${updateId}/share`).then((r) => r.data),
  listShares: (profileId, updateId) =>
    caregiverApi.get(`/api/caregiver/profiles/${profileId}/updates/${updateId}/share`).then((r) => r.data),
  revokeShare: (profileId, linkId) =>
    caregiverApi.post(`/api/caregiver/profiles/${profileId}/share-links/${linkId}/revoke`).then((r) => r.data),
  publicUpdate: (token) => caregiverApi.get(`/api/public/family-updates/${token}`).then((r) => r.data),
  publicPdfUrl: (token) =>
    `${caregiverApi.defaults.baseURL}/api/public/family-updates/${token}/pdf`,
};

export default caregiver;
