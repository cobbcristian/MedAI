import React from 'react';
import { Helmet } from 'react-helmet-async';
import BaseIntakeForm from '../BaseIntakeForm';

const ED_QUESTIONS = [
  {
    id: 'edDuration',
    text: 'How long have you been experiencing erectile difficulties?',
    type: 'select',
    options: [
      { value: 'less_3months', label: 'Less than 3 months' },
      { value: '3_6months', label: '3-6 months' },
      { value: '6months_1year', label: '6 months to 1 year' },
      { value: 'more_1year', label: 'More than 1 year' }
    ],
    required: true
  },
  {
    id: 'edSeverity',
    text: 'How would you describe the severity of your erectile difficulties?',
    type: 'select',
    options: [
      { value: 'mild', label: 'Mild - occasional difficulty' },
      { value: 'moderate', label: 'Moderate - frequent difficulty' },
      { value: 'severe', label: 'Severe - almost always have difficulty' },
      { value: 'complete', label: 'Complete - unable to achieve erection' }
    ],
    required: true
  },
  {
    id: 'requestedMedication',
    text: 'Which medication are you interested in?',
    type: 'select',
    options: [
      { value: 'tadalafil_daily', label: 'Tadalafil 5mg daily (Cialis generic) - take every day' },
      { value: 'tadalafil_prn', label: 'Tadalafil 10-20mg as needed (Cialis generic) - take before activity' },
      { value: 'sildenafil', label: 'Sildenafil 50-100mg as needed (Viagra generic)' },
      { value: 'unsure', label: 'Let the clinician recommend based on my needs' }
    ],
    required: true,
    helpText: 'Daily tadalafil offers spontaneity; as-needed options work for 4-36 hours depending on medication.'
  },
  {
    id: 'previousEdTreatment',
    text: 'Have you previously taken any ED medications?',
    type: 'checkbox',
    options: [
      { value: 'sildenafil', label: 'Sildenafil (Viagra)' },
      { value: 'tadalafil', label: 'Tadalafil (Cialis)' },
      { value: 'vardenafil', label: 'Vardenafil (Levitra)' },
      { value: 'avanafil', label: 'Avanafil (Stendra)' },
      { value: 'none', label: 'None' }
    ],
    required: true
  },
  {
    id: 'previousTreatmentDetails',
    text: 'If you\'ve taken ED medications before, please describe your experience:',
    type: 'text',
    multiline: true,
    required: false,
    placeholder: 'e.g., Sildenafil 50mg worked well, but gave me headaches'
  },
  {
    id: 'heartConditions',
    text: 'Do you have any of the following heart conditions?',
    type: 'checkbox',
    options: [
      { value: 'heartAttack', label: 'Heart attack (within last 6 months)' },
      { value: 'stroke', label: 'Stroke (within last 6 months)' },
      { value: 'unstableAngina', label: 'Unstable angina (chest pain)' },
      { value: 'heartFailure', label: 'Heart failure' },
      { value: 'arrhythmia', label: 'Irregular heartbeat / arrhythmia' },
      { value: 'lowBloodPressure', label: 'Very low blood pressure' },
      { value: 'highBloodPressure', label: 'Uncontrolled high blood pressure' },
      { value: 'none', label: 'None of the above' }
    ],
    required: true,
    helpText: 'ED medications may be contraindicated with certain heart conditions.'
  },
  {
    id: 'nitrateUse',
    text: 'Do you take nitrates for chest pain (nitroglycerin, isosorbide) or recreational "poppers" (amyl nitrite)?',
    type: 'yesno',
    required: true,
    helpText: 'CRITICAL: ED medications CANNOT be taken with nitrates. The combination can cause dangerous drops in blood pressure.'
  },
  {
    id: 'alphaBlockers',
    text: 'Do you take alpha-blockers for prostate problems or high blood pressure (tamsulosin/Flomax, doxazosin, prazosin)?',
    type: 'yesno',
    required: true,
    helpText: 'If you take alpha-blockers, dose adjustment may be needed.'
  },
  {
    id: 'visionHearing',
    text: 'Have you ever experienced sudden vision loss, hearing loss, or ringing in your ears?',
    type: 'yesno',
    required: true
  },
  {
    id: 'priapism',
    text: 'Have you ever had an erection lasting more than 4 hours (priapism)?',
    type: 'yesno',
    required: true
  },
  {
    id: 'penileConditions',
    text: 'Do you have any anatomical conditions of the penis (Peyronie\'s disease, penile fibrosis)?',
    type: 'yesno',
    required: true
  },
  {
    id: 'currentMedications',
    text: 'Please list all medications you currently take:',
    type: 'text',
    multiline: true,
    placeholder: 'List all prescription and over-the-counter medications',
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
    id: 'underlyingCauses',
    text: 'Are you aware that ED can be a sign of underlying health conditions (diabetes, heart disease, low testosterone) and that addressing these may improve ED?',
    type: 'yesno',
    required: true,
    helpText: 'We recommend discussing ED with your primary care provider for comprehensive evaluation.'
  }
];

const EDIntake = () => {
  return (
    <>
      <Helmet>
        <title>ED Treatment | Tadalafil & Sildenafil | MedAI Florida</title>
        <meta name="description" content="Get a prescription for tadalafil (generic Cialis) or sildenafil (generic Viagra) through MedAI's $49 async visit. Cash pharmacy pricing saves you hundreds." />
      </Helmet>
      <BaseIntakeForm
        category="ed"
        title="ED Treatment"
        subtitle="Tadalafil (generic Cialis) & Sildenafil (generic Viagra)"
        questions={ED_QUESTIONS}
        visitPrice={49}
      />
    </>
  );
};

export default EDIntake;
