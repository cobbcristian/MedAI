import React from 'react';
import { Helmet } from 'react-helmet-async';
import BaseIntakeForm from '../BaseIntakeForm';

const HAIR_LOSS_QUESTIONS = [
  {
    id: 'hairLossPattern',
    text: 'How would you describe your hair loss pattern?',
    type: 'select',
    options: [
      { value: 'receding_hairline', label: 'Receding hairline' },
      { value: 'thinning_crown', label: 'Thinning at the crown (top of head)' },
      { value: 'both', label: 'Both receding hairline and crown thinning' },
      { value: 'diffuse', label: 'Overall thinning throughout' },
      { value: 'patchy', label: 'Patchy hair loss' },
      { value: 'other', label: 'Other' }
    ],
    required: true
  },
  {
    id: 'hairLossDuration',
    text: 'How long have you noticed hair loss?',
    type: 'select',
    options: [
      { value: 'less_6months', label: 'Less than 6 months' },
      { value: '6months_1year', label: '6 months to 1 year' },
      { value: '1_3years', label: '1-3 years' },
      { value: 'more_3years', label: 'More than 3 years' }
    ],
    required: true
  },
  {
    id: 'familyHistory',
    text: 'Do you have a family history of male pattern baldness (father, grandfather, uncles)?',
    type: 'yesno',
    required: true
  },
  {
    id: 'requestedMedication',
    text: 'Which medication(s) are you interested in?',
    type: 'checkbox',
    options: [
      { value: 'finasteride', label: 'Finasteride 1mg (oral DHT blocker)' },
      { value: 'minoxidil_oral', label: 'Oral Minoxidil 2.5mg (promotes growth)' },
      { value: 'both', label: 'Both - combination therapy' },
      { value: 'unsure', label: 'Let the clinician recommend' }
    ],
    required: true,
    helpText: 'Combination therapy is often more effective but not required.'
  },
  {
    id: 'previousTreatments',
    text: 'Have you previously tried any hair loss treatments?',
    type: 'checkbox',
    options: [
      { value: 'finasteride', label: 'Finasteride (Propecia)' },
      { value: 'minoxidil_topical', label: 'Topical Minoxidil (Rogaine)' },
      { value: 'minoxidil_oral', label: 'Oral Minoxidil' },
      { value: 'dutasteride', label: 'Dutasteride' },
      { value: 'prp', label: 'PRP (Platelet-Rich Plasma)' },
      { value: 'transplant', label: 'Hair transplant' },
      { value: 'none', label: 'None' }
    ],
    required: true
  },
  {
    id: 'previousTreatmentDetails',
    text: 'If you\'ve tried previous treatments, please describe your experience:',
    type: 'text',
    multiline: true,
    required: false,
    placeholder: 'e.g., Used topical minoxidil for 6 months with minimal results, no side effects'
  },
  {
    id: 'biologicalSex',
    text: 'What is your biological sex?',
    type: 'select',
    options: [
      { value: 'male', label: 'Male' },
      { value: 'female', label: 'Female' }
    ],
    required: true,
    helpText: 'Finasteride is typically prescribed for biological males. Alternative options exist for females.'
  },
  {
    id: 'prostateHistory',
    text: 'Do you have any history of prostate problems or prostate cancer?',
    type: 'yesno',
    required: true,
    helpText: 'Finasteride can affect PSA levels used in prostate cancer screening.'
  },
  {
    id: 'liverDisease',
    text: 'Do you have any history of liver disease?',
    type: 'yesno',
    required: true
  },
  {
    id: 'sexualSideEffects',
    text: 'Are you aware that finasteride can cause sexual side effects (decreased libido, erectile dysfunction) in a small percentage of patients?',
    type: 'yesno',
    required: true,
    helpText: 'These side effects are uncommon (1-2% of patients) and typically resolve upon discontinuation.'
  },
  {
    id: 'pregnancyExposure',
    text: 'Are you or could you be in contact with a woman who is pregnant or may become pregnant?',
    type: 'yesno',
    required: true,
    helpText: 'Finasteride can be absorbed through skin and may harm a developing male fetus. Tablets should not be handled by pregnant women.'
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
  }
];

const HairLossIntake = () => {
  return (
    <>
      <Helmet>
        <title>Hair Loss Treatment | Finasteride & Minoxidil | MedAI Florida</title>
        <meta name="description" content="Get a prescription for finasteride or oral minoxidil through MedAI's $49 async visit. FDA-approved hair loss treatments at ultra-low cash pharmacy prices." />
      </Helmet>
      <BaseIntakeForm
        category="hair-loss"
        title="Hair Loss Treatment"
        subtitle="Finasteride 1mg & Oral Minoxidil 2.5mg"
        questions={HAIR_LOSS_QUESTIONS}
        visitPrice={49}
      />
    </>
  );
};

export default HairLossIntake;
