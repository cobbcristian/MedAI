import React from 'react';
import { Helmet } from 'react-helmet-async';
import BaseIntakeForm from '../BaseIntakeForm';

const GLP1_QUESTIONS = [
  {
    id: 'currentWeight',
    text: 'What is your current weight (in pounds)?',
    type: 'text',
    placeholder: 'e.g., 220',
    required: true
  },
  {
    id: 'height',
    text: 'What is your height?',
    type: 'text',
    placeholder: 'e.g., 5\'10" or 5 feet 10 inches',
    required: true
  },
  {
    id: 'bmiAware',
    text: 'Are you aware that GLP-1 medications are typically prescribed for patients with BMI ≥30 or BMI ≥27 with weight-related health conditions?',
    type: 'yesno',
    required: true,
    helpText: 'The prescribing clinician will calculate your BMI to determine eligibility.'
  },
  {
    id: 'weightRelatedConditions',
    text: 'Do you have any of the following weight-related health conditions?',
    type: 'checkbox',
    options: [
      { value: 'type2diabetes', label: 'Type 2 Diabetes' },
      { value: 'hypertension', label: 'High Blood Pressure' },
      { value: 'highCholesterol', label: 'High Cholesterol' },
      { value: 'sleepApnea', label: 'Sleep Apnea' },
      { value: 'pcos', label: 'PCOS (Polycystic Ovary Syndrome)' },
      { value: 'nafld', label: 'Non-Alcoholic Fatty Liver Disease' },
      { value: 'none', label: 'None of the above' }
    ],
    required: true
  },
  {
    id: 'preferredMedication',
    text: 'Which GLP-1 medication are you interested in?',
    type: 'select',
    options: [
      { value: 'zepbound', label: 'Zepbound (tirzepatide) - via LillyDirect' },
      { value: 'wegovy', label: 'Wegovy (semaglutide) - via NovoCare' },
      { value: 'unsure', label: 'Not sure - let the clinician recommend' }
    ],
    required: true,
    helpText: 'Both are FDA-approved branded GLP-1 medications. We route to manufacturer programs for best pricing.'
  },
  {
    id: 'previousGlp1',
    text: 'Have you previously taken any GLP-1 medications (Ozempic, Wegovy, Mounjaro, Zepbound, etc.)?',
    type: 'yesno',
    required: true
  },
  {
    id: 'previousGlp1Details',
    text: 'If yes, please describe your experience (medication name, dose, duration, any side effects):',
    type: 'text',
    multiline: true,
    required: false
  },
  {
    id: 'thyroidHistory',
    text: 'Do you have a personal or family history of medullary thyroid carcinoma (MTC) or Multiple Endocrine Neoplasia syndrome type 2 (MEN 2)?',
    type: 'yesno',
    required: true,
    helpText: 'GLP-1 medications are contraindicated in patients with these conditions.'
  },
  {
    id: 'pancreatitisHistory',
    text: 'Do you have a history of pancreatitis?',
    type: 'yesno',
    required: true
  },
  {
    id: 'pregnancyStatus',
    text: 'Are you currently pregnant, breastfeeding, or planning to become pregnant in the next 2 months?',
    type: 'yesno',
    required: true
  },
  {
    id: 'currentMedications',
    text: 'Please list all medications you currently take (prescription and over-the-counter):',
    type: 'text',
    multiline: true,
    placeholder: 'e.g., Metformin 500mg twice daily, Lisinopril 10mg daily, Vitamin D 2000 IU',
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
    id: 'primaryCareAware',
    text: 'Is your primary care provider aware that you are seeking GLP-1 medication?',
    type: 'yesno',
    required: false,
    helpText: 'While not required, we recommend coordinating with your primary care team.'
  }
];

const GLP1Intake = () => {
  return (
    <>
      <Helmet>
        <title>GLP-1 Weight Loss Rx | Zepbound & Wegovy | MedAI Florida</title>
        <meta name="description" content="Get a prescription for Zepbound or Wegovy through MedAI's $49 async visit. Brand GLP-1 medications routed to LillyDirect and NovoCare savings programs." />
      </Helmet>
      <BaseIntakeForm
        category="glp1"
        title="GLP-1 Weight Loss Medication"
        subtitle="Zepbound (LillyDirect) & Wegovy (NovoCare) - Brand medications only"
        questions={GLP1_QUESTIONS}
        visitPrice={49}
      />
    </>
  );
};

export default GLP1Intake;
