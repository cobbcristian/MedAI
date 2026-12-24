import React from 'react';
import { Helmet } from 'react-helmet-async';
import BaseIntakeForm from '../BaseIntakeForm';

const SKINCARE_QUESTIONS = [
  {
    id: 'skinConcern',
    text: 'What is your primary skin concern?',
    type: 'select',
    options: [
      { value: 'acne', label: 'Acne (active breakouts)' },
      { value: 'acne_scars', label: 'Acne scars / post-inflammatory hyperpigmentation' },
      { value: 'anti_aging', label: 'Anti-aging (fine lines, wrinkles)' },
      { value: 'hyperpigmentation', label: 'Dark spots / hyperpigmentation' },
      { value: 'texture', label: 'Rough skin texture' },
      { value: 'combination', label: 'Multiple concerns' }
    ],
    required: true
  },
  {
    id: 'acneSeverity',
    text: 'If you have acne, how would you describe its severity?',
    type: 'select',
    options: [
      { value: 'mild', label: 'Mild - occasional pimples, mostly blackheads/whiteheads' },
      { value: 'moderate', label: 'Moderate - regular breakouts, some inflammatory pimples' },
      { value: 'severe', label: 'Severe - many inflammatory pimples, cysts, or nodules' },
      { value: 'not_applicable', label: 'Not applicable - no acne' }
    ],
    required: true
  },
  {
    id: 'requestedMedication',
    text: 'Which medication are you interested in?',
    type: 'select',
    options: [
      { value: 'tretinoin_025', label: 'Tretinoin 0.025% cream (starting strength)' },
      { value: 'tretinoin_05', label: 'Tretinoin 0.05% cream (medium strength)' },
      { value: 'tretinoin_1', label: 'Tretinoin 0.1% cream (high strength)' },
      { value: 'tretinoin_gel', label: 'Tretinoin 0.025% gel (better for oily skin)' },
      { value: 'unsure', label: 'Let the clinician recommend based on my skin' }
    ],
    required: true,
    helpText: 'Starting with lower strength minimizes irritation. Your clinician may recommend a specific formulation.'
  },
  {
    id: 'previousRetinoid',
    text: 'Have you used prescription retinoids (tretinoin, adapalene, tazarotene) before?',
    type: 'yesno',
    required: true
  },
  {
    id: 'previousRetinoidDetails',
    text: 'If yes, please describe your experience with retinoids:',
    type: 'text',
    multiline: true,
    required: false,
    placeholder: 'e.g., Used Differin for 3 months, tolerated well, good results for acne'
  },
  {
    id: 'currentSkincare',
    text: 'What is your current skincare routine?',
    type: 'checkbox',
    options: [
      { value: 'cleanser', label: 'Daily cleanser' },
      { value: 'moisturizer', label: 'Daily moisturizer' },
      { value: 'sunscreen', label: 'Daily sunscreen' },
      { value: 'otc_retinol', label: 'OTC retinol products' },
      { value: 'benzoyl_peroxide', label: 'Benzoyl peroxide' },
      { value: 'salicylic_acid', label: 'Salicylic acid' },
      { value: 'aha_bha', label: 'AHA/BHA exfoliants' },
      { value: 'vitamin_c', label: 'Vitamin C serum' },
      { value: 'minimal', label: 'Minimal / just water' }
    ],
    required: true
  },
  {
    id: 'skinType',
    text: 'How would you describe your skin type?',
    type: 'select',
    options: [
      { value: 'oily', label: 'Oily' },
      { value: 'dry', label: 'Dry' },
      { value: 'combination', label: 'Combination (oily T-zone, dry cheeks)' },
      { value: 'normal', label: 'Normal' },
      { value: 'sensitive', label: 'Sensitive / easily irritated' }
    ],
    required: true
  },
  {
    id: 'pregnancyStatus',
    text: 'Are you pregnant, breastfeeding, or planning to become pregnant?',
    type: 'yesno',
    required: true,
    helpText: 'IMPORTANT: Tretinoin is contraindicated during pregnancy due to risk of birth defects.'
  },
  {
    id: 'contraceptionUse',
    text: 'If you are of childbearing potential, are you using reliable contraception?',
    type: 'select',
    options: [
      { value: 'yes', label: 'Yes, I use reliable contraception' },
      { value: 'not_needed', label: 'Not needed (not sexually active / same-sex partner / surgically sterile / post-menopausal)' },
      { value: 'male', label: 'Not applicable (I am male)' },
      { value: 'no', label: 'No' }
    ],
    required: true
  },
  {
    id: 'skinConditions',
    text: 'Do you have any of the following skin conditions?',
    type: 'checkbox',
    options: [
      { value: 'eczema', label: 'Eczema' },
      { value: 'psoriasis', label: 'Psoriasis' },
      { value: 'rosacea', label: 'Rosacea' },
      { value: 'perioral_dermatitis', label: 'Perioral dermatitis' },
      { value: 'contact_dermatitis', label: 'Contact dermatitis / allergic reactions' },
      { value: 'none', label: 'None of the above' }
    ],
    required: true,
    helpText: 'Some skin conditions may be aggravated by tretinoin.'
  },
  {
    id: 'sunExposure',
    text: 'Do you have significant sun exposure (outdoor work, frequent beach/pool, tanning)?',
    type: 'yesno',
    required: true,
    helpText: 'Tretinoin increases sun sensitivity. Daily sunscreen SPF 30+ is essential.'
  },
  {
    id: 'facialWaxing',
    text: 'Do you plan to have facial waxing, chemical peels, or laser treatments?',
    type: 'yesno',
    required: true,
    helpText: 'These procedures should be avoided while using tretinoin due to increased skin sensitivity.'
  },
  {
    id: 'allergies',
    text: 'Do you have any known drug allergies?',
    type: 'text',
    placeholder: 'List any drug allergies or type "None"',
    required: true
  },
  {
    id: 'currentMedications',
    text: 'Please list all medications you currently take:',
    type: 'text',
    multiline: true,
    placeholder: 'Include any topical medications or supplements',
    required: true
  }
];

const SkincareIntake = () => {
  return (
    <>
      <Helmet>
        <title>Tretinoin & Acne Treatment | MedAI Florida</title>
        <meta name="description" content="Get a prescription for tretinoin (Retin-A generic) through MedAI's $49 async visit. Skip expensive subscriptions - get cash pharmacy pricing." />
      </Helmet>
      <BaseIntakeForm
        category="skincare"
        title="Acne & Skincare Treatment"
        subtitle="Tretinoin (Retin-A generic) for acne, anti-aging, and skin texture"
        questions={SKINCARE_QUESTIONS}
        visitPrice={49}
      />
    </>
  );
};

export default SkincareIntake;
