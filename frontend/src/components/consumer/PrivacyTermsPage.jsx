import React from 'react';
import { Alert, Box, Container, Divider, Typography } from '@mui/material';

export const PrivacyNoticePage = () => (
  <Container maxWidth="md" sx={{ py: 6 }}>
    <Typography variant="h2" sx={{ mb: 2 }}>
      MedAI Privacy Notice
    </Typography>
    <Typography color="text.secondary" sx={{ mb: 3 }}>
      Effective December 2026 · Florida Consumer Preview
    </Typography>

    <Typography variant="h5" sx={{ mt: 3, mb: 1 }}>
      1. Data We Collect
    </Typography>
    <Typography color="text.secondary" paragraph>
      When you create a MedAI account, we store your name, email address, and encrypted session credentials. If you choose to connect Apple Health (HealthKit) in the iOS app, MedAI reads only the categories you explicitly authorize (daily steps, heart rate, and sleep duration) to display wellness trends in your personal dashboard.
    </Typography>

    <Typography variant="h5" sx={{ mt: 3, mb: 1 }}>
      2. How Your Data Is Used
    </Typography>
    <Typography color="text.secondary" paragraph>
      We use your wellness and lab summary data strictly to provide your personal preventive-health dashboard and optional lab-ready push notifications. We never sell your personal or Apple Health data, and we never use HealthKit data for advertising or marketing.
    </Typography>

    <Typography variant="h5" sx={{ mt: 3, mb: 1 }}>
      3. Notifications & Security
    </Typography>
    <Typography color="text.secondary" paragraph>
      Lab result push alerts contain no diagnostic details or sensitive health values in notification banners. On iOS, Face ID login tokens are stored securely in the device Keychain.
    </Typography>

    <Typography variant="h5" sx={{ mt: 3, mb: 1 }}>
      4. Account Deletion
    </Typography>
    <Typography color="text.secondary" paragraph>
      You can permanently delete your account and all associated HealthKit snapshots, lab summaries, push tokens, and messages directly inside the app under Account & Privacy → Delete Account, or under Security & Privacy on the web.
    </Typography>

    <Typography variant="h5" sx={{ mt: 3, mb: 1 }}>
      5. Contact Us
    </Typography>
    <Typography color="text.secondary" paragraph>
      Questions about this notice or your data? Email us at{' '}
      <a href="mailto:cobbcristian17@gmail.com">cobbcristian17@gmail.com</a> or visit our <a href="/support">Support page</a>.
    </Typography>
    <Divider sx={{ my: 4 }} />
    <Alert severity="info">
      MedAI does not diagnose, treat, cure, or prevent any disease. In an emergency, call 911.
    </Alert>
  </Container>
);

export const TermsPage = () => (
  <Container maxWidth="md" sx={{ py: 6 }}>
    <Typography variant="h2" sx={{ mb: 2 }}>
      MedAI Terms & Educational Notice
    </Typography>
    <Typography color="text.secondary" sx={{ mb: 3 }}>
      Effective December 2026 · Launching First in Florida
    </Typography>

    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <Typography color="text.secondary">
        <strong>1. Informational Platform Only:</strong> MedAI is a consumer preventive-health technology platform. Content, biomarker visualizations, Apple Health summaries, and educational AI Q&A are provided solely for informational and visit-preparation purposes and do not constitute medical advice, diagnosis, or treatment.
      </Typography>
      <Typography color="text.secondary">
        <strong>2. Independent Licensed Clinicians:</strong> Any clinical lab ordering, interpretation, or medical consultation offered through MedAI memberships in Florida is performed by independent licensed clinicians and accredited partner laboratories.
      </Typography>
      <Typography color="text.secondary">
        <strong>3. Emergencies:</strong> Never disregard professional medical advice or delay seeking emergency care because of information shown in MedAI. If you think you may have a medical emergency, call 911 immediately.
      </Typography>
      <Typography color="text.secondary">
        <strong>4. Membership Availability:</strong> Initial consumer membership rollout is planned for Florida residents. Features and planned pricing are subject to clinical and laboratory partner availability.
      </Typography>
    </Box>
  </Container>
);
