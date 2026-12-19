import api, { getBackendBaseUrl } from './api';
import { caregiver } from './caregiverApi';

afterEach(() => {
  jest.restoreAllMocks();
});

test('document upload leaves the multipart boundary to the browser', async () => {
  const post = jest.spyOn(api, 'post').mockResolvedValue({ data: { ok: true } });
  const file = new File(['Lisinopril 10 mg'], 'list.txt', { type: 'text/plain' });
  await caregiver.uploadDocument('profile-1', file, 'Lisinopril 10 mg');
  expect(post).toHaveBeenCalledTimes(1);
  const [, body, config] = post.mock.calls[0];
  expect(body).toBeInstanceOf(FormData);
  expect(config).toBeUndefined();
});

test('form uploads drop the default JSON content type so the boundary can be set', () => {
  const handler = api.interceptors.request.handlers.find((item) => item && item.fulfilled)?.fulfilled;
  const config = handler({
    url: '/api/caregiver/profiles/profile-1/medications/documents',
    data: new FormData(),
    headers: { 'Content-Type': 'application/json' },
  });
  expect(config.headers['Content-Type']).toBeUndefined();
});

test('public PDF links use the same backend host as the family update', () => {
  const base = getBackendBaseUrl();
  expect(base).toBeTruthy();
  expect(caregiver.publicPdfUrl('abc123')).toBe(`${base}/api/public/family-updates/abc123/pdf`);
});
