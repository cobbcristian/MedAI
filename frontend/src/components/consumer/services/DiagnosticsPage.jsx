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
    primaryCta={{ label: 'Choose bloodwork', path: '/shop?kind=panel' }}
    secondaryCta={{ label: 'Open health hub', path: '/patient-dashboard' }}
    disclaimer="Laboratory services require CLIA/CAP partner labs and physician relationships for abnormal-result follow-up. MedAI does not operate clinical laboratories."
  />
);

export default DiagnosticsPage;
