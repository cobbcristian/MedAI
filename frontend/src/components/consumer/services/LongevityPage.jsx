import React from 'react';
import ServicePage from '../ServicePage';

const LongevityPage = () => (
  <ServicePage
    eyebrow="MedAI Longevity · wearables & trends"
    title="Stay ahead of your healthspan"
    lead="Apple Health, Oura Ring, Garmin, Fitbit, sleep, exercise, nutrition trends, and clinician-reviewed wellness plans."
    image="https://images.unsplash.com/photo-1576678927484-cc907957088c?auto=format&fit=crop&w=2000&q=80"
    sections={[
      {
        title: 'Wearable integration',
        body: 'Connect everyday signals to your labs and clinical plan — Phase 4 expands native integrations via partners like Junction.',
        items: ['Sleep and recovery', 'Activity and heart rate', 'Nutrition habits', 'Long-term trend lines'],
      },
      {
        title: 'Clinician-reviewed plans',
        body: 'Personalized wellness plans reviewed by licensed clinicians — not generic chatbot diets.',
      },
      {
        title: 'Family & nationwide',
        body: 'Roadmap includes family memberships and multi-state telehealth expansion after Florida pilot readiness.',
      },
      {
        title: 'Why this differentiates MedAI',
        body: 'Competitors offer pieces. MedAI connects medical data, preventive care, and ongoing treatment into one affordable experience.',
      },
    ]}
    demo={{
      title: 'Demo longevity trends',
      intro:
        'Demo wearable trends so you can test this tab. They are not your Apple Health or Hume readings. Sync Hume on the welcome screen for those.',
      rows: [
        { label: 'Sleep last night', value: '7.4 hr', detail: 'Demo' },
        { label: 'Steps, 7-day average', value: '8,420', detail: 'Demo' },
        { label: 'Resting heart rate', value: '58 bpm', detail: 'Demo' },
        { label: 'HRV (SDNN)', value: '46 ms', detail: 'Demo' },
        { label: 'Weight', value: '174.2 lb', detail: 'Demo · not this morning’s Hume weigh-in' },
      ],
    }}
    primaryCta={{ label: 'Start Basic tracking', path: '/memberships' }}
    secondaryCta={{ label: 'Open health hub', path: '/patient-dashboard' }}
    disclaimer="Wellness plans are not a substitute for emergency care or specialist treatment. Wearable data is informational until reviewed in clinical context."
  />
);

export default LongevityPage;
