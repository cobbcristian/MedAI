import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import { caregiver } from '../../services/caregiverApi';
import { useAuth } from '../../context/AuthContext';
import { getApiErrorMessage } from '../../services/api';

const PROFILE_KEY = 'medai.activeCareProfileId';

function prettyLabel(value) {
  if (!value) {
    return '';
  }
  return String(value)
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

function prettyWhen(value) {
  if (!value) {
    return 'Time not listed';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

const CaregiverCoordinationPage = () => {
  const { user } = useAuth();
  const [profiles, setProfiles] = useState([]);
  const [activeProfileId, setActiveProfileId] = useState(localStorage.getItem(PROFILE_KEY) || '');
  const [invites, setInvites] = useState([]);
  const [members, setMembers] = useState([]);
  const [board, setBoard] = useState({ medications: [], flags: [], documents: [], disclaimer: '' });
  const [visits, setVisits] = useState([]);
  const [updates, setUpdates] = useState([]);
  const [shares, setShares] = useState([]);
  const [tab, setTab] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [profileForm, setProfileForm] = useState({ displayName: '', relationship: 'Parent', dateOfBirth: '' });
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'HELPER' });
  const [medForm, setMedForm] = useState({ name: '', dosage: '', timing: '', prescriber: '' });
  const [uploadText, setUploadText] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [visitForm, setVisitForm] = useState({
    title: '',
    providerName: '',
    location: '',
    scheduledAt: '',
    reason: '',
    questionsToAsk: '',
  });
  const [selectedVisitId, setSelectedVisitId] = useState('');
  const [selectedUpdateId, setSelectedUpdateId] = useState(null);
  const loadSeq = useRef(0);
  const profilesSeq = useRef(0);
  const activeProfileIdRef = useRef(activeProfileId);

  const activeProfile = useMemo(
    () => profiles.find((profile) => String(profile.id) === String(activeProfileId)),
    [profiles, activeProfileId]
  );
  const canManageHelpers = activeProfile && (activeProfile.role === 'OWNER' || activeProfile.role === 'CAREGIVER');
  const emailVerified = user?.emailVerified !== false;

  const resetProfileScopedState = () => {
    setSelectedVisitId('');
    setSelectedUpdateId(null);
    setShares([]);
    setMembers([]);
    setBoard({ medications: [], flags: [], documents: [], disclaimer: '' });
    setVisits([]);
    setUpdates([]);
    setInviteForm({ email: '', role: 'HELPER' });
    setMedForm({ name: '', dosage: '', timing: '', prescriber: '' });
    setUploadText('');
    setUploadFile(null);
    setVisitForm({
      title: '',
      providerName: '',
      location: '',
      scheduledAt: '',
      reason: '',
      questionsToAsk: '',
    });
  };

  const loadProfiles = useCallback(async () => {
    const seq = profilesSeq.current + 1;
    profilesSeq.current = seq;
    const profileList = await caregiver.listProfiles();
    let inviteList = [];
    try {
      inviteList = await caregiver.listInvites();
    } catch (err) {
      inviteList = [];
    }
    if (seq !== profilesSeq.current) {
      return;
    }
    setProfiles(profileList);
    setInvites(inviteList);
    const stored = localStorage.getItem(PROFILE_KEY);
    const current = activeProfileIdRef.current;
    const preferred = [current, stored].find((id) =>
      id && profileList.some((profile) => String(profile.id) === String(id))
    );
    const nextId = preferred
      ? String(preferred)
      : profileList[0]
        ? String(profileList[0].id)
        : '';
    activeProfileIdRef.current = nextId;
    setActiveProfileId(nextId);
    if (nextId) {
      localStorage.setItem(PROFILE_KEY, nextId);
    }
  }, []);

  const loadProfileData = useCallback(async (profileId) => {
    if (!profileId) {
      return;
    }
    const seq = loadSeq.current + 1;
    loadSeq.current = seq;
    let memberList;
    let medicationBoard;
    let visitList;
    let updateList;
    try {
      [memberList, medicationBoard, visitList, updateList] = await Promise.all([
        caregiver.listMembers(profileId),
        caregiver.medicationBoard(profileId),
        caregiver.listVisits(profileId),
        caregiver.listUpdates(profileId),
      ]);
    } catch (err) {
      if (seq !== loadSeq.current) {
        return;
      }
      throw err;
    }
    if (seq !== loadSeq.current) {
      return;
    }
    if (String(profileId) !== String(activeProfileIdRef.current)) {
      return;
    }
    setMembers(memberList);
    setBoard(medicationBoard);
    setVisits(visitList);
    setUpdates(updateList);
    setSelectedVisitId((current) => {
      if (current && visitList.some((visit) => String(visit.id) === String(current))) {
        return current;
      }
      return visitList[0] ? String(visitList[0].id) : '';
    });
  }, []);

  useEffect(() => {
    loadProfiles().catch((err) => setError(getApiErrorMessage(err)));
  }, [loadProfiles]);

  useEffect(() => {
    if (!activeProfileId) {
      return;
    }
    loadProfileData(activeProfileId).catch((err) => setError(getApiErrorMessage(err)));
  }, [activeProfileId, loadProfileData]);

  const switchProfile = (profileId) => {
    resetProfileScopedState();
    activeProfileIdRef.current = String(profileId);
    setActiveProfileId(String(profileId));
    localStorage.setItem(PROFILE_KEY, String(profileId));
    setNotice(`Switched to ${profiles.find((profile) => String(profile.id) === String(profileId))?.displayName || 'profile'}.`);
  };

  useEffect(() => {
    activeProfileIdRef.current = activeProfileId;
  }, [activeProfileId]);

  const run = async (work, success) => {
    setError('');
    try {
      const result = await work();
      if (success) {
        setNotice(success);
      }
      await loadProfiles();
      const createdId = result?.id && result?.kind ? String(result.id) : '';
      const profileId = createdId || activeProfileIdRef.current;
      if (createdId) {
        activeProfileIdRef.current = createdId;
        setActiveProfileId(createdId);
        localStorage.setItem(PROFILE_KEY, createdId);
      }
      if (profileId) {
        await loadProfileData(profileId);
      }
    } catch (err) {
      setError(getApiErrorMessage(err));
    }
  };

  return (
    <Container maxWidth="lg" sx={{ py: { xs: 1, md: 2 }, px: { xs: 0, md: 2 } }}>
      <Typography variant="h4" gutterBottom sx={{ fontSize: { xs: '1.6rem', md: '2.125rem' } }}>
        Caregiver coordination
      </Typography>
      <Typography color="text.secondary" paragraph>
        Switch between your profile and cared-for family members, keep one medication list, and share a plain-English visit update.
        This area is organizational only and does not give medical advice.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{String(error)}</Alert>}
      {notice && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}
      {!emailVerified && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Verify {user?.email || 'your email'} before viewing or accepting a family invite.
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 1 }}>
            <TextField
              size="small"
              label="Verification token"
              value={verifyToken}
              onChange={(e) => setVerifyToken(e.target.value)}
            />
            <Button
              variant="outlined"
              onClick={() => run(async () => {
                await caregiver.verifyEmail(verifyToken);
                window.location.reload();
              }, 'Email verified.')}
            >
              Verify email
            </Button>
            <Button
              variant="outlined"
              onClick={() => run(async () => {
                const result = await caregiver.resendVerification();
                if (result?.verificationToken) {
                  setVerifyToken(result.verificationToken);
                }
                if (result?.message) {
                  setNotice(result.message);
                }
              })}>
            >
              Resend verification email
            </Button>
          </Stack>
        </Alert>
      )}

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
            <FormControl sx={{ minWidth: { xs: '100%', md: 260 } }}>
              <InputLabel id="profile-switch-label">Active profile</InputLabel>
              <Select
                labelId="profile-switch-label"
                label="Active profile"
                value={activeProfileId}
                onChange={(e) => switchProfile(e.target.value)}
              >
                {profiles.map((profile) => (
                  <MenuItem key={profile.id} value={String(profile.id)}>
                    {profile.displayName} · {profile.kind === 'SELF' ? 'You' : profile.relationship || 'Family'}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {activeProfile && (
              <Chip label={`${activeProfile.role} access`} color="primary" variant="outlined" />
            )}
          </Stack>
          <Divider sx={{ my: 2 }} />
          <Grid container spacing={2}>
            <Grid item xs={12} md={4}>
              <TextField fullWidth label="Cared-for name" value={profileForm.displayName} onChange={(e) => setProfileForm({ ...profileForm, displayName: e.target.value })} />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField fullWidth label="Relationship" value={profileForm.relationship} onChange={(e) => setProfileForm({ ...profileForm, relationship: e.target.value })} />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField fullWidth label="Date of birth" value={profileForm.dateOfBirth} onChange={(e) => setProfileForm({ ...profileForm, dateOfBirth: e.target.value })} />
            </Grid>
            <Grid item xs={12} md={2}>
              <Button
                fullWidth
                variant="contained"
                sx={{ height: { md: '100%' } }}
                onClick={() => run(async () => {
                  const created = await caregiver.createProfile(profileForm);
                  setProfileForm({ displayName: '', relationship: 'Parent', dateOfBirth: '' });
                  return created;
                }, 'Cared-for profile added.')}
              >
                Add profile
              </Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {invites.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {invites.map((invite) => (
            <Box key={invite.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 1, flexWrap: 'wrap' }}>
              <span>Invite to help with {invite.profileName}</span>
              <Button size="small" onClick={() => run(() => caregiver.acceptInvite(invite.inviteToken), 'Invite accepted.')}>
                Accept
              </Button>
            </Box>
          ))}
        </Alert>
      )}

      <Tabs
        value={tab}
        onChange={(_, value) => setTab(value)}
        sx={{ mb: 2 }}
        variant="scrollable"
        allowScrollButtonsMobile
      >
        <Tab label="Family helpers" />
        <Tab label="Medication list" />
        <Tab label="Visits and updates" />
      </Tabs>

      {tab === 0 && (
        <Card>
          <CardContent>
            <Typography variant="h6" gutterBottom>Shared visibility for {activeProfile?.displayName}</Typography>
            <Typography color="text.secondary" paragraph>
              {canManageHelpers
                ? 'Invite a sibling or helper. They sign in with the invited email and accept the pending invite. Access can be revoked later.'
                : 'You can view this cared-for profile with the rest of the family. An owner or caregiver manages invites and access.'}
            </Typography>
            {canManageHelpers && (
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
                <TextField fullWidth label="Helper email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} />
                <FormControl sx={{ minWidth: 160 }}>
                  <InputLabel id="role-label">Role</InputLabel>
                  <Select labelId="role-label" label="Role" value={inviteForm.role} onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}>
                    <MenuItem value="HELPER">Helper</MenuItem>
                    <MenuItem value="CAREGIVER">Caregiver</MenuItem>
                  </Select>
                </FormControl>
                <Button
                  variant="contained"
                  onClick={() => run(() => caregiver.invite(activeProfileId, inviteForm), 'Invite created. Share the invite with that email.')}
                >
                  Invite
                </Button>
              </Stack>
            )}
            {members.map((member) => (
              <Box key={member.id} sx={{ display: 'flex', justifyContent: 'space-between', py: 1, borderBottom: '1px solid #eee', gap: 1, flexWrap: 'wrap' }}>
                <Typography>{member.email} · {prettyLabel(member.role)} · {prettyLabel(member.status)}</Typography>
                {canManageHelpers && member.role !== 'OWNER' && member.status !== 'REVOKED' && (
                  <Button color="error" onClick={() => run(() => caregiver.revokeMember(activeProfileId, member.id), 'Access revoked.')}>
                    Revoke
                  </Button>
                )}
              </Box>
            ))}
          </CardContent>
        </Card>
      )}

      {tab === 1 && (
        <Stack spacing={2}>
          <Alert severity="info">{board.disclaimer || 'This list is organizational. It is not medical advice.'}</Alert>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Add a medication by hand</Typography>
              <Grid container spacing={2}>
                {['name', 'dosage', 'timing', 'prescriber'].map((field) => (
                  <Grid item xs={12} md={3} key={field}>
                    <TextField
                      fullWidth
                      label={field === 'prescriber' ? 'Prescribing doctor or source' : field[0].toUpperCase() + field.slice(1)}
                      value={medForm[field]}
                      onChange={(e) => setMedForm({ ...medForm, [field]: e.target.value })}
                    />
                  </Grid>
                ))}
              </Grid>
              <Button sx={{ mt: 2 }} variant="contained" onClick={() => run(async () => {
                await caregiver.addMedication(activeProfileId, medForm);
                setMedForm({ name: '', dosage: '', timing: '', prescriber: '' });
              }, 'Medication added to the list.')}>
                Add to list
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Upload a document or photo</Typography>
              <Typography color="text.secondary" paragraph>
                Discharge summaries, pharmacy lists, and photos can be stored with this profile. Paste the medication lines from a photo so they can be added for review. No lab or EHR sync is required.
              </Typography>
              <Button variant="outlined" component="label" sx={{ mr: 2 }}>
                Choose file
                <input hidden type="file" accept=".pdf,.txt,.csv,image/*" onChange={(e) => setUploadFile(e.target.files?.[0] || null)} />
              </Button>
              <Typography component="span" variant="body2">{uploadFile?.name || 'No file selected'}</Typography>
              <TextField
                fullWidth
                multiline
                minRows={3}
                sx={{ mt: 2 }}
                label="Lines from the document or photo"
                value={uploadText}
                onChange={(e) => setUploadText(e.target.value)}
              />
              <Button
                sx={{ mt: 2 }}
                variant="contained"
                disabled={!uploadFile}
                onClick={() => run(async () => {
                  await caregiver.uploadDocument(activeProfileId, uploadFile, uploadText);
                  setUploadFile(null);
                  setUploadText('');
                }, 'Document stored and list entries queued for review.')}
              >
                Upload and reconcile
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Review flags</Typography>
              {board.flags.length === 0 && <Typography color="text.secondary">No open duplicates, dose changes, or replacements.</Typography>}
              {board.flags.map((flag) => {
                const left = board.medications.find((medication) => medication.id === flag.leftMedicationId);
                const right = board.medications.find((medication) => medication.id === flag.rightMedicationId);
                const keepAction = flag.kind === 'POSSIBLE_DUPLICATE'
                  ? 'CONFIRM_SAME'
                  : flag.kind === 'DOSE_CHANGE'
                    ? 'CONFIRM_DOSE_CHANGE'
                    : 'CONFIRM_REPLACEMENT';
                const keepLabel = (medication) => {
                  if (!medication) {
                    return 'Keep this entry';
                  }
                  const source = medication.source ? ` · ${prettyLabel(medication.source)}` : '';
                  return `Keep ${medication.name}${medication.dosage ? ` ${medication.dosage}` : ''}${source}`;
                };
                return (
                <Box key={flag.id} sx={{ mb: 2 }}>
                  <Chip size="small" label={prettyLabel(flag.kind)} sx={{ mb: 1 }} />
                  <Typography>{String(flag.summary || '').replace(/\s*This check only compares names and dosages on the list\. It is not medical advice\./, '')}</Typography>
                  <Stack direction="row" spacing={1} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                    {flag.kind === 'POSSIBLE_DUPLICATE' && (
                      <Button size="small" onClick={() => run(() => caregiver.resolveFlag(activeProfileId, flag.id, { action: 'CONFIRM_SAME', keepMedicationId: String(flag.leftMedicationId) }), 'Marked as the same entry.')}>
                        Same medication
                      </Button>
                    )}
                    <Button size="small" onClick={() => run(() => caregiver.resolveFlag(activeProfileId, flag.id, { action: keepAction, keepMedicationId: String(flag.leftMedicationId) }), 'Kept the selected entry.')}>
                      {keepLabel(left)}
                    </Button>
                    <Button size="small" onClick={() => run(() => caregiver.resolveFlag(activeProfileId, flag.id, { action: keepAction, keepMedicationId: String(flag.rightMedicationId) }), 'Kept the selected entry.')}>
                      {keepLabel(right)}
                    </Button>
                    <Button size="small" onClick={() => run(() => caregiver.resolveFlag(activeProfileId, flag.id, { action: 'DISMISS' }), 'Flag dismissed.')}>
                      Dismiss
                    </Button>
                  </Stack>
                </Box>
                );
              })}
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Reconciled list</Typography>
              {board.medications.map((medication) => (
                <Box key={medication.id} sx={{ py: 1, borderBottom: '1px solid #eee' }}>
                  <Typography fontWeight={600}>{medication.name} {medication.dosage ? `· ${medication.dosage}` : ''}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {medication.timing || 'Timing not listed'} · {medication.prescriber || 'Source not listed'} · {prettyLabel(medication.source)} · {prettyLabel(medication.status)} · {prettyLabel(medication.reviewStatus)}
                  </Typography>
                  {medication.reviewStatus === 'NEEDS_REVIEW' && medication.status === 'ACTIVE' && (
                    <Button size="small" onClick={() => run(() => caregiver.confirmMedication(activeProfileId, medication.id), 'Entry confirmed.')}>
                      Confirm entry
                    </Button>
                  )}
                </Box>
              ))}
            </CardContent>
          </Card>
        </Stack>
      )}

      {tab === 2 && (
        <Stack spacing={2}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Shared appointment calendar</Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} md={4}><TextField fullWidth label="Visit title" value={visitForm.title} onChange={(e) => setVisitForm({ ...visitForm, title: e.target.value })} /></Grid>
                <Grid item xs={12} md={4}><TextField fullWidth label="Clinician or clinic" value={visitForm.providerName} onChange={(e) => setVisitForm({ ...visitForm, providerName: e.target.value })} /></Grid>
                <Grid item xs={12} md={4}><TextField fullWidth label="Location" value={visitForm.location} onChange={(e) => setVisitForm({ ...visitForm, location: e.target.value })} /></Grid>
                <Grid item xs={12} md={4}>
                  <TextField
                    fullWidth
                    type="datetime-local"
                    label="When"
                    InputLabelProps={{ shrink: true }}
                    value={visitForm.scheduledAt}
                    onChange={(e) => setVisitForm({ ...visitForm, scheduledAt: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12} md={8}><TextField fullWidth label="Reason noted by the family" value={visitForm.reason} onChange={(e) => setVisitForm({ ...visitForm, reason: e.target.value })} /></Grid>
                <Grid item xs={12}>
                  <TextField fullWidth multiline minRows={2} label="Questions to ask" value={visitForm.questionsToAsk} onChange={(e) => setVisitForm({ ...visitForm, questionsToAsk: e.target.value })} />
                </Grid>
              </Grid>
              <Button sx={{ mt: 2 }} variant="contained" onClick={() => run(async () => {
                const scheduledAt = visitForm.scheduledAt.length === 16 ? `${visitForm.scheduledAt}:00` : visitForm.scheduledAt;
                await caregiver.createVisit(activeProfileId, { ...visitForm, scheduledAt });
                setVisitForm({ title: '', providerName: '', location: '', scheduledAt: '', reason: '', questionsToAsk: '' });
              }, 'Visit added to the shared calendar.')}>
                Add visit
              </Button>
              <Box sx={{ mt: 2 }}>
                {visits.map((visit) => (
                  <Box key={visit.id} sx={{ py: 1, borderBottom: '1px solid #eee' }}>
                    <Typography fontWeight={600}>{visit.title}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {prettyWhen(visit.scheduledAt)} · {visit.providerName || 'Provider not listed'} · {visit.location || 'Location not listed'}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </CardContent>
          </Card>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Plain-English family update</Typography>
              <Typography color="text.secondary" paragraph>
                The update uses the shared calendar and the confirmed medication list. It is not medical advice and has no ads or donation prompts.
              </Typography>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
                <FormControl sx={{ minWidth: { xs: '100%', md: 280 } }}>
                  <InputLabel id="visit-label">Visit</InputLabel>
                  <Select labelId="visit-label" label="Visit" value={selectedVisitId} onChange={(e) => setSelectedVisitId(e.target.value)}>
                    {visits.map((visit) => (
                      <MenuItem key={visit.id} value={String(visit.id)}>{visit.title}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Button
                  variant="contained"
                  onClick={() => run(async () => {
                    const update = await caregiver.generateVisitPrep(activeProfileId, selectedVisitId || undefined);
                    setSelectedUpdateId(update.id);
                  }, 'Family update created.')}
                >
                  Generate update
                </Button>
              </Stack>
              {updates.map((update) => (
                <Box key={update.id} sx={{ mt: 2, p: 2, bgcolor: '#fafafa', borderRadius: 1 }}>
                  <Typography fontWeight={600}>{update.title}</Typography>
                  <Typography component="pre" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>
                    {String(update.body || '').startsWith(update.title) ? String(update.body).slice(update.title.length).replace(/^\n+/, '') : update.body}
                  </Typography>
                  {canManageHelpers && (
                    <Button size="small" onClick={() => run(async () => {
                      const profileId = activeProfileIdRef.current;
                      const link = await caregiver.shareUpdate(profileId, update.id);
                      const listed = await caregiver.listShares(profileId, update.id);
                      if (String(profileId) !== String(activeProfileIdRef.current)) {
                        return;
                      }
                      setSelectedUpdateId(update.id);
                      setShares(listed);
                      setNotice(`Private link ready: ${window.location.origin}${link.path}`);
                    })}>
                      Create private link
                    </Button>
                  )}
                </Box>
              ))}
              {selectedUpdateId && shares.map((share) => (
                <Box key={share.id} sx={{ mt: 1 }}>
                  <Typography variant="body2">
                    {share.active ? 'Active' : 'Revoked'} link: {window.location.origin}{share.path}
                  </Typography>
                  {share.active && canManageHelpers && (
                    <Button size="small" color="error" onClick={() => run(async () => {
                      const profileId = activeProfileIdRef.current;
                      await caregiver.revokeShare(profileId, share.id);
                      const listed = await caregiver.listShares(profileId, selectedUpdateId);
                      if (String(profileId) === String(activeProfileIdRef.current)) {
                        setShares(listed);
                      }
                    }, 'Share link revoked.')}>
                      Revoke link
                    </Button>
                  )}
                </Box>
              ))}
            </CardContent>
          </Card>
        </Stack>
      )}
    </Container>
  );
};

export default CaregiverCoordinationPage;
