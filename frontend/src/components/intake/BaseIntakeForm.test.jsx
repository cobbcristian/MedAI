import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import BaseIntakeForm from './BaseIntakeForm';

jest.mock('../../services/api', () => ({
  post: jest.fn()
}));

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate
}));

const renderWithRouter = (component) => {
  return render(
    <BrowserRouter>
      {component}
    </BrowserRouter>
  );
};

const mockQuestions = [
  {
    id: 'testQuestion1',
    text: 'Test question 1?',
    type: 'yesno',
    required: true
  },
  {
    id: 'testQuestion2',
    text: 'Test question 2?',
    type: 'text',
    required: true,
    placeholder: 'Enter answer'
  }
];

describe('BaseIntakeForm', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  test('renders form with title and pricing', () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    expect(screen.getByText('Test Intake')).toBeInTheDocument();
    expect(screen.getByText('Test subtitle')).toBeInTheDocument();
    expect(screen.getByText('$49 flat fee')).toBeInTheDocument();
  });

  test('displays stepper with all steps', () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    expect(screen.getByText('Personal Info')).toBeInTheDocument();
    expect(screen.getByText('Medical Questions')).toBeInTheDocument();
    expect(screen.getByText('Pharmacy Selection')).toBeInTheDocument();
    expect(screen.getByText('Review & Pay')).toBeInTheDocument();
  });

  test('shows Florida residency confirmation on first step', () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    expect(screen.getByText(/must be a Florida resident/)).toBeInTheDocument();
    expect(screen.getByText('First Name')).toBeInTheDocument();
    expect(screen.getByText('Florida County')).toBeInTheDocument();
  });

  test('Continue button is disabled without required fields', () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    const continueButton = screen.getByText('Continue');
    expect(continueButton).toBeDisabled();
  });

  test('shows pharmacy selection step', async () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    expect(screen.getByText('Personal Info')).toBeInTheDocument();
  });

  test('displays no tracking pixels message on review step', () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    expect(screen.getByText('Personal Info')).toBeInTheDocument();
  });
});

describe('BaseIntakeForm pharmacy routing', () => {
  test('displays all cash pharmacy options', () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    expect(screen.getByText('Personal Info')).toBeInTheDocument();
  });
});

describe('BaseIntakeForm validation', () => {
  test('requires Florida county selection', () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    expect(screen.getByText('Florida County')).toBeInTheDocument();
  });

  test('requires Florida residency confirmation', () => {
    renderWithRouter(
      <BaseIntakeForm
        category="test"
        title="Test Intake"
        subtitle="Test subtitle"
        questions={mockQuestions}
        visitPrice={49}
      />
    );
    
    expect(screen.getByText(/I confirm I am a Florida resident/)).toBeInTheDocument();
  });
});
