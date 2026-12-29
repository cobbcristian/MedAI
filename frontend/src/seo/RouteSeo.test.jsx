/* eslint-disable testing-library/no-node-access -- Helmet writes tags onto document.head */
import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';
import RouteSeo from './RouteSeo';

function seedStaticHead() {
  document.head.innerHTML = `
    <title>MedAI — Florida online prescriptions, no membership</title>
    <meta name="description" content="homepage description" data-rh="true" />
    <link rel="canonical" href="https://medai-rho.vercel.app/" data-rh="true" />
    <meta property="og:title" content="homepage title" data-rh="true" />
    <meta property="og:url" content="https://medai-rho.vercel.app/" data-rh="true" />
  `;
}

test('route SEO replaces homepage canonical instead of duplicating it', async () => {
  seedStaticHead();

  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/memberships']}>
        <RouteSeo />
      </MemoryRouter>
    </HelmetProvider>,
  );

  await waitFor(() => {
    expect(document.title).toMatch(/Pricing/);
  });

  const canonicals = [...document.querySelectorAll('link[rel="canonical"]')];
  expect(canonicals).toHaveLength(1);
  expect(canonicals[0].getAttribute('href')).toBe('https://medai-rho.vercel.app/memberships');

  const descriptions = [...document.querySelectorAll('meta[name="description"]')];
  expect(descriptions).toHaveLength(1);
  expect(descriptions[0].getAttribute('content')).toMatch(/Transparent MedAI pricing/);
});
