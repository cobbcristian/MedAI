import React from 'react';
import ServicePage from '../ServicePage';

const DiagnosticsPage = () => (
  <ServicePage
    eyebrow="MedAI Diagnostics · Function Health model"
    title="Comprehensive bloodwork"
    lead="Cholesterol, thyroid, liver, kidney, hormones, vitamins, metabolic health, diabetes markers — tracked over time."
    image="https://images.unsplash.com/photo-1579154204601-01588f351e67?auto=format&fit=crop&w=2000&q=80"
    sections={[
      {
        title: 'What we measure',
        body: 'Deep panels designed for preventive insight, not just one-off sick visits.',
        items: [
          'Lipids and cardiovascular markers',
          'Thyroid and metabolic panels',
          'Liver and kidney function',
          'Hormones, vitamins, and inflammation markers',
        ],
      },
      {
        title: 'How it works',
        body: 'Order through MedAI, draw at a partner lab, review results with a clinician, and track trends in your health hub.',
        items: [
          'Lab ordering via partner APIs (e.g. Junction)',
          'Quest / Labcorp draw network',
          'Clinician-reviewed abnormal results',
          'Longitudinal biomarker history',
        ],
      },
      {
        title: 'Memberships',
        body: 'Plus and above include defined bloodwork packages. Basic keeps your uploads and AI insights available year-round.',
      },
      {
        title: 'AI that prepares you',
        body: 'MedAI helps you understand markers and draft questions for your clinician — never a replacement for licensed care.',
      },
    ]}
    demo={{
      title: 'Demo bloodwork',
      intro:
        'Demo results so you can test this tab. They were not pulled from Quest or any laboratory and they are not your chart.',
      rows: [
        { label: 'ApoB', value: '84 mg/dL', detail: 'Demo · reference < 90' },
        { label: 'LDL cholesterol', value: '104 mg/dL', detail: 'Demo · reference < 100' },
        { label: 'Hemoglobin A1c', value: '5.4%', detail: 'Demo · reference < 5.7' },
        { label: 'TSH', value: '1.8 mIU/L', detail: 'Demo · reference 0.4–4.5' },
        { label: 'Vitamin D, 25-OH', value: '34 ng/mL', detail: 'Demo · reference 30–100' },
        { label: 'ALT', value: '22 U/L', detail: 'Demo · reference 7–56' },
      ],
    }}
    primaryCta={{ label: 'See Plus membership', path: '/memberships' }}
    secondaryCta={{ label: 'Open health hub', path: '/patient-dashboard' }}
    disclaimer="Laboratory services require CLIA/CAP partner labs and physician relationships for abnormal-result follow-up. MedAI does not operate clinical laboratories."
  />
);

export default DiagnosticsPage;
