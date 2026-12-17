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
      title: 'Sample imaging studies',
      intro:
        'Sample data for this tab, shown because no imaging file is on the account yet. These are not radiologist reports and no imaging center performed them for you.',
      groups: [
        {
          title: 'Coronary artery calcium (CAC)',
          date: 'Aug 3, 2026',
          facility: 'MedAI Imaging Partner · Orlando, FL',
          note: 'Non-contrast cardiac CT. A score of 0 in this sample means no calcified plaque was described.',
          rows: [
            { label: 'CAC score', value: '0', optimal: '0', reference: '0 = none detected', status: 'Optimal', note: 'Agatston score in this sample.' },
            { label: 'Follow-up cadence', value: '5 years', status: 'In range', note: 'Sample reminder only. A clinician sets the real interval.' },
          ],
        },
        {
          title: 'DEXA body composition and bone density',
          date: 'Sep 14, 2026',
          facility: 'MedAI Imaging Partner · Tampa, FL',
          rows: [
            { label: 'Total body fat', value: '18.4%', optimal: 'context-specific', reference: 'report range', status: 'In range', note: 'From the sample DEXA, not a Hume scale reading.' },
            { label: 'Visceral adipose tissue', value: '0.62 lb', status: 'Optimal', note: 'Sample region estimate from the same scan.' },
            { label: 'Lumbar spine T-score', value: '−0.4', optimal: '> −1.0', reference: '> −1.0 normal', status: 'Optimal', note: 'Sample bone-density classification: within normal.' },
            { label: 'Follow-up cadence', value: '2 years', status: 'In range', note: 'Typical sample interval when the T-score is in this band.' },
          ],
        },
        {
          title: 'Whole-body preventive MRI',
          date: 'Jun 2, 2026',
          facility: 'MedAI Imaging Partner · Miami, FL',
          note: 'Sample narrative only. The American College of Radiology has not endorsed routine whole-body MRI for people without a specific indication.',
          rows: [
            { label: 'Key finding', value: 'No acute finding', status: 'Optimal', note: 'Sample summary: no mass, aneurysm, or urgent finding described.' },
            { label: 'Report status', value: 'Sample ready', status: 'In range', note: 'No radiologist reviewed this placeholder.' },
            { label: 'Follow-up cadence', value: 'As indicated', status: 'In range', note: 'Repeat only when a clinician recommends it.' },
          ],
        },
        {
          title: 'Carotid ultrasound / CIMT',
          date: 'May 19, 2026',
          facility: 'MedAI Imaging Partner · Jacksonville, FL',
          rows: [
            { label: 'Mean CIMT', value: '0.62 mm', optimal: '< 0.8 mm', reference: 'age-adjusted', status: 'Optimal', note: 'Far-wall common carotid measurement in this sample.' },
            { label: 'Stenosis', value: 'None described', status: 'Optimal', note: 'No hemodynamically significant plaque in this sample.' },
            { label: 'Follow-up cadence', value: '3 years', status: 'In range', note: 'Sample interval if the next clinician visit agrees.' },
          ],
        },
      ],
    }}
    primaryCta={{ label: 'Explore Premier', path: '/memberships' }}
    secondaryCta={{ label: 'Open health hub', path: '/patient-dashboard' }}
    disclaimer="Imaging services require licensed radiologists and imaging-center partnerships. MedAI does not operate MRI facilities and does not promise that scans prevent or detect every disease."
  />
);

export default ImagingPage;
