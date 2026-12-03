import React from 'react';
import ServicePage from '../ServicePage';

const WomenHealthPage = () => (
  <ServicePage
    eyebrow="MedAI Women · Hims & Hers-style care"
    title="Women’s health, personalized"
    lead="Hormonal health, menopause, hair loss, skin care, weight management, and sexual health — with clinician oversight."
    image="https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=2000&q=80"
    sections={[
      {
        title: 'Care areas',
        body: 'Programs built around real clinical workflows, not one-size marketing quizzes alone.',
        items: [
          'Hormonal health & menopause support',
          'Hair and skin care pathways',
          'Weight management',
          'Sexual health with licensed clinicians',
        ],
      },
      {
        title: 'Labs + treatments together',
        body: 'Bloodwork and longitudinal tracking inform treatment adjustments over time.',
      },
      {
        title: 'Privacy-first experience',
        body: 'HIPAA-minded architecture, discreet messaging, and clear consent for telehealth visits.',
      },
      {
        title: 'Phase 2 launch',
        body: 'Aligned with MedAI Men: clinician network contracts, treatment questionnaires, and pharmacy integration.',
      },
    ]}
    primaryCta={{ label: 'View memberships', path: '/memberships' }}
    secondaryCta={{ label: 'Talk to care team', path: '/chat' }}
    disclaimer="Clinical services are provided by licensed healthcare professionals. MedAI provides the technology platform and care coordination experience."
  />
);

export default WomenHealthPage;
