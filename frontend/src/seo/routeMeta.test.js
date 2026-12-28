import { PUBLIC_SITEMAP_PATHS, seoForPath } from './routeMeta';

test('public marketing routes get unique titles and canonicals', () => {
  const home = seoForPath('/');
  const pricing = seoForPath('/memberships');
  const hims = seoForPath('/compare/hims');

  expect(home.title).toMatch(/no membership/i);
  expect(home.description).toMatch(/pay the pharmacy directly/i);
  expect(pricing.canonical).toBe('https://medai-rho.vercel.app/memberships');
  expect(hims.title).toMatch(/Hims/);
  expect(hims.indexable).toBe(true);
});

test('unknown compare slugs are not treated as marketing pages', () => {
  const meta = seoForPath('/compare/not-a-real-competitor');
  expect(meta.indexable).toBe(false);
});

test('sitemap paths stay on public marketing routes', () => {
  expect(PUBLIC_SITEMAP_PATHS).toContain('/');
  expect(PUBLIC_SITEMAP_PATHS).toContain('/memberships');
  expect(PUBLIC_SITEMAP_PATHS.every((path) => !path.startsWith('/dashboard'))).toBe(true);
});

test('intake alias routes canonicalize to the preferred visit URL', () => {
  const hairAlias = seoForPath('/intake/hair_loss');
  const bundleAlias = seoForPath('/intake/multi_med');

  expect(hairAlias.canonical).toBe('https://medai-rho.vercel.app/intake/hair');
  expect(hairAlias.indexable).toBe(false);
  expect(bundleAlias.canonical).toBe('https://medai-rho.vercel.app/intake/multi-med');
  expect(bundleAlias.indexable).toBe(false);
  expect(seoForPath('/intake/hair').canonical).toBe('https://medai-rho.vercel.app/intake/hair');
});
