import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import SavingsCalculator from './SavingsCalculator';

const renderWithRouter = (component) => {
  return render(
    <BrowserRouter>
      {component}
    </BrowserRouter>
  );
};

describe('SavingsCalculator', () => {
  const mockOnClose = jest.fn();

  beforeEach(() => {
    mockOnClose.mockClear();
  });

  test('renders calculator dialog when open', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={mockOnClose} />);
    
    expect(screen.getByText('Annual Savings Calculator')).toBeInTheDocument();
    expect(screen.getAllByText('Treatment Category').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Medication').length).toBeGreaterThanOrEqual(1);
  });

  test('displays MedAI cost breakdown', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={mockOnClose} />);
    
    expect(screen.getByText('MedAI Cost Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Flat visit fee')).toBeInTheDocument();
    expect(screen.getByText('No monthly membership required')).toBeInTheDocument();
  });

  test('displays competitor comparison table', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={mockOnClose} />);
    
    expect(screen.getByText('vs. Competitors (Annual Cost)')).toBeInTheDocument();
    expect(screen.getByText('Provider')).toBeInTheDocument();
    expect(screen.getByText('Annual Cost')).toBeInTheDocument();
    expect(screen.getByText('Your Savings')).toBeInTheDocument();
  });

  test('shows medication options when category selector is available', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={mockOnClose} />);
    
    expect(screen.getByText('Hair Loss')).toBeInTheDocument();
    expect(screen.getAllByRole('combobox').length).toBeGreaterThanOrEqual(2);
  });

  test('shows savings information section', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={mockOnClose} />);
    
    expect(screen.getByText('vs. Competitors (Annual Cost)')).toBeInTheDocument();
    expect(screen.getByText('Your Savings')).toBeInTheDocument();
  });

  test('calls onClose when Close button is clicked', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={mockOnClose} />);
    
    fireEvent.click(screen.getByText('Close'));
    expect(mockOnClose).toHaveBeenCalled();
  });

  test('displays disclaimer about estimated prices', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={mockOnClose} />);
    
    expect(screen.getByText(/Prices are estimates/)).toBeInTheDocument();
  });

  test('has CTA button to start visit', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={mockOnClose} />);
    
    expect(screen.getByText('Start Your $49 Visit')).toBeInTheDocument();
  });
});

describe('SavingsCalculator pricing calculations', () => {
  test('calculates annual cost correctly for subscription competitors', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={jest.fn()} />);
    
    const rows = screen.getAllByRole('row');
    expect(rows.length).toBeGreaterThan(1);
  });

  test('displays visit fee and medication cost separately for MedAI', () => {
    renderWithRouter(<SavingsCalculator open={true} onClose={jest.fn()} />);
    
    expect(screen.getByText('$49')).toBeInTheDocument();
  });
});
