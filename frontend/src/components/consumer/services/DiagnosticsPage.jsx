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
      title: 'Sample preventive labs',
      intro:
        'Sample data for this tab, shown because no lab file is on the account yet. These values were not drawn at Quest or Labcorp and they are not your chart.',
      groups: [
        {
          title: 'Lipids, Lp(a), and inflammation',
          date: 'Oct 28, 2026',
          facility: 'Quest Diagnostics · Tampa, FL',
          note: 'Fasting draw. A clinician would review anything outside the reference range before changing care.',
          rows: [
            { label: 'ApoB', value: '72 mg/dL', optimal: '< 90 mg/dL', reference: '< 130 mg/dL', status: 'Optimal', note: 'Particle count looks favorable in this sample.' },
            { label: 'Lp(a)', value: '18 nmol/L', optimal: '< 75 nmol/L', reference: '< 125 nmol/L', status: 'Optimal', note: 'Genetically set. This sample is in the lower band.' },
            { label: 'hs-CRP', value: '0.6 mg/L', optimal: '< 1.0 mg/L', reference: '< 3.0 mg/L', status: 'Optimal', note: 'Low systemic inflammation in this sample.' },
            { label: 'Omega-3 index', value: '8.1%', optimal: '≥ 8%', reference: '> 4%', status: 'Optimal', note: 'EPA + DHA share of red-cell fatty acids.' },
          ],
        },
        {
          title: 'Glucose, hormones, and nutrients',
          date: 'Oct 28, 2026',
          facility: 'Quest Diagnostics · Tampa, FL',
          rows: [
            { label: 'HbA1c', value: '5.3%', optimal: '< 5.7%', reference: '< 5.7%', status: 'Optimal', note: 'About three months of average glucose.' },
            { label: 'Fasting insulin', value: '6.2 µIU/mL', optimal: '2–8 µIU/mL', reference: '2–25 µIU/mL', status: 'Optimal', note: 'Paired with a fasting glucose of 88 mg/dL in this sample.' },
            { label: 'Vitamin D, 25-OH', value: '34 ng/mL', optimal: '40–60 ng/mL', reference: '30–100 ng/mL', status: 'Watch', note: 'Inside the lab range, short of the sample optimal band.' },
            { label: 'TSH', value: '1.6 mIU/L', optimal: '0.5–2.5 mIU/L', reference: '0.4–4.5 mIU/L', status: 'Optimal', note: 'Free T4 in this sample was 1.2 ng/dL.' },
            { label: 'Total testosterone', value: '612 ng/dL', optimal: '500–900 ng/dL', reference: '264–916 ng/dL', status: 'In range', note: 'Morning draw in this sample panel.' },
            { label: 'Free testosterone', value: '14.8 ng/dL', optimal: '10–25 ng/dL', reference: '8.7–25.1 ng/dL', status: 'In range', note: 'Calculated free testosterone for this sample.' },
          ],
        },
        {
          title: 'CMP and CBC highlights',
          date: 'Oct 28, 2026',
          facility: 'Quest Diagnostics · Tampa, FL',
          rows: [
            { label: 'ALT', value: '21 U/L', optimal: '< 30 U/L', reference: '7–56 U/L', status: 'Optimal', note: 'Liver enzyme within the sample optimal band.' },
            { label: 'Creatinine', value: '0.92 mg/dL', optimal: '0.7–1.2 mg/dL', reference: '0.7–1.3 mg/dL', status: 'In range', note: 'eGFR in this sample was 98 mL/min/1.73 m².' },
            { label: 'Hemoglobin', value: '15.1 g/dL', optimal: '13.5–17.5 g/dL', reference: '13.2–17.1 g/dL', status: 'In range', note: 'CBC was otherwise unremarkable in this sample.' },
          ],
        },
      ],
    }}
    primaryCta={{ label: 'See Plus membership', path: '/memberships' }}
    secondaryCta={{ label: 'Open health hub', path: '/patient-dashboard' }}
    disclaimer="Laboratory services require CLIA/CAP partner labs and physician relationships for abnormal-result follow-up. MedAI does not operate clinical laboratories."
  />
);

export default DiagnosticsPage;
