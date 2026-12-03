import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { DeleteForever, Notifications, Security } from '@mui/icons-material';
import { useAuth } from '../../context/AuthContext';
import api, { getApiErrorMessage } from '../../services/api';

const SecurityPrivacyPage = () => {
  const { user, deleteAccount } = useAuth();
  const [labAlertsEnabled, setLabAlertsEnabled] = useState(true);
  const [prefsLoading, setPrefsLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    const loadPrefs = async () => {
      try {
        const { data } = await api.get('/api/notifications/preferences');
        if (active && data?.preferences) {
          setLabAlertsEnabled(Boolean(data.preferences.lab_alerts_enabled));
        }
      } catch (e) {
        // default true if offline
      }
    };
    loadPrefs();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleLabAlerts = async (checked) => {
    setLabAlertsEnabled(checked);
    setPrefsLoading(true);
    setStatusMsg(null);
    try {
      await api.put('/api/notifications/preferences', { lab_alerts_enabled: checked });
      setStatusMsg({
        type: 'success',
        text: checked ? 'Lab result alerts enabled.' : 'Lab result alerts paused.',
      });
    } catch (e) {
      setLabAlertsEnabled(!checked);
      setStatusMsg({ type: 'error', text: getApiErrorMessage(e) });
    } finally {
      setPrefsLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    setStatusMsg(null);
    const res = await deleteAccount();
    if (!res.success) {
      setStatusMsg({ type: 'error', text: res.error || 'Could not delete account.' });
      setDeleting(false);
      setDeleteDialogOpen(false);
    }
  };

  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom>
          Account, Security & Privacy
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Manage your notification preferences, privacy controls, and account deletion for{' '}
          <strong>{user?.email || 'your account'}</strong>.
        </Typography>
      </Box>

      {statusMsg && (
        <Alert severity={statusMsg.type} sx={{ mb: 3 }} onClose={() => setStatusMsg(null)}>
          {statusMsg.text}
        </Alert>
      )}

      <Grid container spacing={3}>
        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                <Notifications color="primary" />
                <Typography variant="h6">Lab Result Notifications</Typography>
              </Box>
              <FormControlLabel
                control={
                  <Switch
                    checked={labAlertsEnabled}
                    disabled={prefsLoading}
                    onChange={(e) => handleToggleLabAlerts(e.target.checked)}
                  />
                }
                label="Notify me when a preventive lab summary is ready"
              />
              <Typography variant="caption" color="text.secondary" display="block">
                Notifications never include sensitive biomarker values or diagnostic information in alert banners.
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                <Security color="primary" />
                <Typography variant="h6">Data Protection & Educational Notice</Typography>
              </Box>
              <Typography variant="body2" color="text.secondary" paragraph>
                Sessions use encrypted HTTPS and signed JWT authentication. On the MedAI iOS app, Face ID unlock stores
                session tokens in the Apple Keychain, and Apple Health permissions remain strictly under your control in iOS Settings.
              </Typography>
              <Alert severity="info">
                MedAI provides educational wellness tracking only and does not diagnose, treat, cure, or prevent any disease.
                In an emergency, call 911.
              </Alert>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12}>
          <Card sx={{ border: '1px solid', borderColor: 'error.light' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                <DeleteForever color="error" />
                <Typography variant="h6" color="error">
                  Delete Account
                </Typography>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Permanently remove your MedAI account, synced Apple Health metrics, saved lab summaries, notification tokens,
                and chat history. This action cannot be undone.
              </Typography>
              <Divider sx={{ my: 2 }} />
              <Button
                variant="outlined"
                color="error"
                startIcon={<DeleteForever />}
                onClick={() => {
                  setDeleteConfirmText('');
                  setDeleteDialogOpen(true);
                }}
              >
                Permanently Delete Account
              </Button>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Dialog open={deleteDialogOpen} onClose={() => !deleting && setDeleteDialogOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete your MedAI account?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            This will permanently delete your account ({user?.email}) and all synced wellness and lab records.
            Type <strong>DELETE</strong> below to confirm.
          </Typography>
          <TextField
            fullWidth
            size="small"
            label="Type DELETE to confirm"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            autoFocus
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteDialogOpen(false)} disabled={deleting}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={deleting || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
            onClick={handleDeleteAccount}
          >
            {deleting ? 'Deleting…' : 'Delete Account'}
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
};

export default SecurityPrivacyPage;
