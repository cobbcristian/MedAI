import React from 'react';
import { Helmet } from 'react-helmet-async';
import BaseIntakeForm from '../BaseIntakeForm';

const REFILL_QUESTIONS = [
  {
    id: 'medicationName',
    text: 'What medication(s) do you need refilled?',
    type: 'text',
    multiline: true,
    placeholder: 'e.g., Lisinopril 10mg, Metformin 500mg',
    required: true
  },
  {
    id: 'currentDosage',
    text: 'What is the current dosage and frequency for each medication?',
    type: 'text',
    multiline: true,
    placeholder: 'e.g., Lisinopril 10mg once daily in the morning',
    required: true
  },
  {
    id: 'prescribingProvider',
    text: 'Who originally prescribed this medication?',
    type: 'text',
    placeholder: 'e.g., Dr. Jane Smith, Miami Family Medicine',
    required: true
  },
  {
    id: 'lastPrescribed',
    text: 'When was this medication last prescribed/refilled?',
    type: 'select',
    options: [
      { value: 'less_30days', label: 'Less than 30 days ago' },
      { value: '1_3months', label: '1-3 months ago' },
      { value: '3_6months', label: '3-6 months ago' },
      { value: '6_12months', label: '6-12 months ago' },
      { value: 'more_12months', label: 'More than 12 months ago' }
    ],
    required: true,
    helpText: 'If more than 6 months, the clinician may require additional evaluation.'
  },
  {
    id: 'conditionStable',
    text: 'Is your condition stable and well-controlled on this medication?',
    type: 'yesno',
    required: true
  },
  {
    id: 'conditionDetails',
    text: 'Please describe your condition and why you take this medication:',
    type: 'text',
    multiline: true,
    placeholder: 'e.g., High blood pressure diagnosed 3 years ago, well controlled on current medication',
    required: true
  },
  {
    id: 'recentChanges',
    text: 'Have there been any recent changes to your health or new symptoms since starting this medication?',
    type: 'yesno',
    required: true
  },
  {
    id: 'recentChangesDetails',
    text: 'If yes, please describe the changes:',
    type: 'text',
    multiline: true,
    required: false
  },
  {
    id: 'sideEffects',
    text: 'Are you experiencing any side effects from this medication?',
    type: 'yesno',
    required: true
  },
  {
    id: 'sideEffectsDetails',
    text: 'If yes, please describe the side effects:',
    type: 'text',
    multiline: true,
    required: false
  },
  {
    id: 'supplyRequested',
    text: 'How many days\' supply would you like?',
    type: 'select',
    options: [
      { value: '30', label: '30-day supply' },
      { value: '60', label: '60-day supply' },
      { value: '90', label: '90-day supply (recommended for maintenance)' }
    ],
    required: true,
    helpText: '90-day supplies often offer better value at cash pharmacies.'
  },
  {
    id: 'refillEligibility',
    text: 'Please confirm: This is NOT a controlled substance (no opioids, benzodiazepines, stimulants, etc.)',
    type: 'yesno',
    required: true,
    helpText: 'MedAI cannot prescribe controlled substances through async visits.'
  },
  {
    id: 'otherMedications',
    text: 'Please list ALL other medications you currently take:',
    type: 'text',
    multiline: true,
    placeholder: 'Include all prescription and over-the-counter medications',
    required: true
  },
  {
    id: 'allergies',
    text: 'Do you have any known drug allergies?',
    type: 'text',
    placeholder: 'List any drug allergies or type "None"',
    required: true
  },
  {
    id: 'primaryCareFollowUp',
    text: 'When did you last see your primary care provider for a check-up related to this condition?',
    type: 'select',
    options: [
      { value: 'less_3months', label: 'Less than 3 months ago' },
      { value: '3_6months', label: '3-6 months ago' },
      { value: '6_12months', label: '6-12 months ago' },
      { value: 'more_12months', label: 'More than 12 months ago' },
      { value: 'no_pcp', label: 'I don\'t have a primary care provider' }
    ],
    required: true,
    helpText: 'Regular follow-up with a primary care provider is recommended for ongoing conditions.'
  }
];

const RefillIntake = () => {
  return (
    <>
      <Helmet>
        <title>90-Day Maintenance Refill | $39 | MedAI Florida</title>
        <meta name="description" content="Get maintenance medication refills through MedAI's $39 simple refill visit. Fast async review for stable, ongoing prescriptions." />
      </Helmet>
      <BaseIntakeForm
        category="refill"
        title="90-Day Maintenance Refill"
        subtitle="Simple refills for stable maintenance medications"
        questions={REFILL_QUESTIONS}
        visitPrice={39}
      />
    </>
  );
};

export default RefillIntake;
