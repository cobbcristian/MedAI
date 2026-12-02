import React from 'react';
import ServicePage from '../ServicePage';

const MenHealthPage = () => (
  <ServicePage
    eyebrow="MedAI Men · Hims-style care"
    title="Men’s health, clinically guided"
    lead="Hair loss, erectile dysfunction, testosterone evaluation, weight management, skin care, and metabolic health."
    image="https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&w=2000&q=80"
    sections={[
      {
        title: 'Treatment pathways',
        body: 'Structured questionnaires, licensed clinician review, and prescription fulfillment through pharmacy partners when appropriate.',
        items: [
          'Hair loss programs',
          'ED evaluation and treatment',
          'Testosterone & metabolic labs',
          'Weight management with clinical oversight',
        ],
      },
      {
        title: 'How care is delivered',
        body: 'MedAI provides the software and brand. Clinician networks (e.g. OpenLoop, Wheel) and pharmacies deliver medical services under their licenses.',
      },
      {
        title: 'Connected to diagnostics',
        body: 'Labs and wearable data inform treatment decisions — not siloed telemedicine visits.',
      },
      {
        title: 'Phase 2 roadmap',
        body: 'Months 3–6 focus: clinician-led weight, hair, hormonal health, and prescription services after Phase 1 diagnostics pilot.',
      },
    ]}
    primaryCta={{ label: 'Start with membership', path: '/memberships' }}
    secondaryCta={{ label: 'Book consultation', path: '/appointments' }}
    disclaimer="Prescriptions require licensed clinicians and compliant pharmacy fulfillment. MedAI is not a medical practice and does not independently prescribe medications."
  />
);

export default MenHealthPage;
