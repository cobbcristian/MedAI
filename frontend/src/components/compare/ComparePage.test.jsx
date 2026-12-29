import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ComparePage from './ComparePage';

const renderCompare = (slug) =>
  render(
    <MemoryRouter initialEntries={[`/compare/${slug}`]}>
      <Routes>
        <Route path="/compare/:slug" element={<ComparePage />} />
      </Routes>
    </MemoryRouter>,
  );

test('Hims compare page no longer claims compound-only access', () => {
  renderCompare('hims');
  expect(screen.getAllByText(/Last reviewed Dec 2026/i).length).toBeGreaterThan(0);
  expect(screen.queryByText(/compound only/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/only compounded semaglutide/i)).not.toBeInTheDocument();
  expect(screen.getByText(/branded options including Wegovy and Glemway/i)).toBeInTheDocument();
  expect(screen.getByText(/Care\+ Weight Loss required/i)).toBeInTheDocument();
});
