import React from 'react';
import { Alert, Box, Container, Divider, Link, Typography } from '@mui/material';

const SUPPORT_EMAIL = 'cobbcristian17@gmail.com';

const faqs = [
  {
    q: 'How do I delete my account?',
    a: 'In the iOS app, open the Account tab (Account & Privacy) and tap Delete Account Permanently. On the web, go to Security & Privacy. Deleting your account removes your profile, Apple Health snapshots, lab summaries, push tokens, and messages from our servers.',
  },
  {
    q: 'How does MedAI Health use my Apple Health data?',
    a: 'Connecting Apple Health is optional. MedAI Health reads only the categories you allow (such as steps, heart rate, and sleep) to show wellness trends in your dashboard. We never sell your Apple Health data or use it for advertising. You can turn off access at any time in the iPhone Settings app under Health > Data Access & Devices.',
  },
  {
    q: 'Is MedAI Health for emergencies?',
    a: 'No. If you think you may have a medical emergency, call 911 immediately. MedAI Health provides general health information and does not replace a licensed clinician.',
  },
  {
    q: 'How quickly will I hear back?',
    a: 'We usually reply to support emails within 2 business days.',
  },
];

const SupportPage = () => (
  <Container maxWidth="md" sx={{ py: 6 }}>
    <Typography variant="h2" sx={{ mb: 2 }}>
      MedAI Health Support
    </Typography>
    <Typography color="text.secondary" paragraph>
      Questions about your account, the app, or your data? Email us at{' '}
      <Link href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</Link> and include the email address on your MedAI account.
    </Typography>

    <Divider sx={{ my: 4 }} />
    <Typography variant="h4" sx={{ mb: 2 }}>
      Frequently Asked Questions
    </Typography>
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {faqs.map((f) => (
        <Box key={f.q}>
          <Typography variant="h6" sx={{ mb: 0.5 }}>
            {f.q}
          </Typography>
          <Typography color="text.secondary">{f.a}</Typography>
        </Box>
      ))}
    </Box>

    <Divider sx={{ my: 4 }} />
    <Alert severity="warning">In an emergency, call 911.</Alert>
  </Container>
);

export default SupportPage;
