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
      title: 'Sample longevity snapshot',
      intro:
        'Sample data for this tab, shown because a full longevity file is not on the account yet. These figures are not your Apple Health or Hume readings. Sync Hume on the Hub tab for those.',
      focus: [
        'Lift vitamin D from the sample 34 ng/mL toward 40–60 with a clinician.',
        'Keep two zone-2 sessions a week; the sample VO2 max already sits in a high percentile.',
        'Hold the sample protein target near 1.6 g/kg so lean mass stays flat-to-up.',
      ],
      groups: [
        {
          title: 'Biological age',
          date: 'Nov 2, 2026',
          facility: 'MedAI longevity model · sample',
          rows: [
            { label: 'Chronological age', value: '41 years', status: 'In range', note: 'Sample profile, not your birthday.' },
            { label: 'Biological age', value: '34 years', optimal: 'at or below chronological', status: 'Optimal', note: 'Sample estimate from labs, VO2, and sleep. Not a diagnosis.' },
            { label: 'Pace of aging', value: '0.86', optimal: '< 1.0', status: 'Optimal', note: 'Sample units where 1.0 matches chronological aging.' },
          ],
        },
        {
          title: 'Fitness and muscle',
          date: 'Nov 2, 2026',
          facility: 'Sample wearable + DEXA',
          rows: [
            { label: 'VO2 max', value: '48 mL/kg/min', optimal: '≥ 45', reference: '85th percentile, sample', status: 'Optimal', note: 'Sample treadmill estimate for a 41-year-old.' },
            { label: 'Grip strength', value: '48 kg', optimal: '≥ 40 kg', status: 'Optimal', note: 'Dominant hand. Sample trend is up 2 kg over 90 days.' },
            { label: 'Lean mass', value: '148.6 lb', status: 'In range', note: 'Sample DEXA lean mass, up 1.1 lb over six months. Not this morning’s Hume weigh-in.' },
          ],
        },
        {
          title: 'Recovery, sleep, and risk scores',
          date: 'Nov 2, 2026',
          facility: 'Sample wearable rollup',
          rows: [
            { label: 'Sleep and HRV recovery', value: '82 / 100', optimal: '≥ 75', status: 'Optimal', note: 'Sample score from 7.4 h sleep and 46 ms HRV (SDNN).' },
            { label: 'Resting heart rate', value: '54 bpm', optimal: '50–65 bpm', status: 'Optimal', note: 'Sample 7-day median.' },
            { label: 'Metabolic risk', value: 'Low', optimal: 'Low', status: 'Optimal', note: 'Sample score from HbA1c 5.3% and fasting insulin 6.2.' },
            { label: 'Cardiovascular risk', value: 'Low', optimal: 'Low', status: 'Optimal', note: 'Sample score from ApoB 72, Lp(a) 18, and CAC 0.' },
          ],
        },
      ],
    }}
    primaryCta={{ label: 'Start Basic tracking', path: '/memberships' }}
    secondaryCta={{ label: 'Open health hub', path: '/patient-dashboard' }}
    disclaimer="Wellness plans are not a substitute for emergency care or specialist treatment. Wearable data is informational until reviewed in clinical context."
  />
);

export default LongevityPage;
