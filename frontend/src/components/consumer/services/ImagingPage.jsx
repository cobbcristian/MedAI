import React from 'react';
import ServicePage from '../ServicePage';

const ImagingPage = () => (
  <ServicePage
    eyebrow="MedAI Imaging · Prenuvo model"
    title="Advanced body imaging"
    lead="MRI booking, radiologist-reviewed reports, body composition, targeted imaging, and historical scan comparisons."
    image="https://images.unsplash.com/photo-1516549655169-df83a0774514?auto=format&fit=crop&w=2000&q=80"
    sections={[
      {
        title: 'Responsible screening',
        body: 'Whole-body MRI is offered thoughtfully. The American College of Radiology notes insufficient evidence for routine whole-body MRI in asymptomatic people without relevant risk factors.',
      },
      {
        title: 'What MedAI coordinates',
        body: 'We own the patient experience — booking, reports, and longitudinal comparison — while partnering with independent imaging centers.',
        items: [
          'Scan scheduling and intake',
          'Radiologist-reviewed reports',
          'Body composition insights',
          'Historical comparison in your hub',
        ],
      },
      {
        title: 'Premier imaging benefit',
        body: 'MedAI Premier can include an imaging benefit where clinically appropriate and commercially feasible after partner contracts.',
      },
      {
        title: 'AI imaging tools',
        body: 'Existing MedAI scan analysis remains clinician-assistive and restricted pending regulatory and clinical validation for consumer use.',
      },
    ]}
    demo={{
      title: 'Demo imaging report',
      intro:
        'Demo scan summary so you can test this tab. MedAI does not have an imaging file for you. This is not a radiologist report.',
      rows: [
        { label: 'Study', value: 'Demo MRI', detail: 'Whole-body screening placeholder · 12 Nov 2026' },
        { label: 'Body fat from scan', value: '21.4%', detail: 'Demo composition, not a Hume reading' },
        { label: 'Visceral fat', value: '0.8 L', detail: 'Demo volume' },
        { label: 'Report status', value: 'Demo ready', detail: 'No radiologist reviewed this placeholder' },
      ],
    }}
    primaryCta={{ label: 'Explore Premier', path: '/memberships' }}
    secondaryCta={{ label: 'Open health hub', path: '/patient-dashboard' }}
    disclaimer="Imaging services require licensed radiologists and imaging-center partnerships. MedAI does not operate MRI facilities and does not promise that scans prevent or detect every disease."
  />
);

export default ImagingPage;
