package com.aitelemedicine.telemedicine.caregiver;

import com.aitelemedicine.telemedicine.model.User;
import com.aitelemedicine.telemedicine.repository.UserRepository;
import com.aitelemedicine.telemedicine.service.EmailService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.UUID;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

@Service
public class CaregiverCoordinationService {

    private static final Logger log = LoggerFactory.getLogger(CaregiverCoordinationService.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final CareProfileRepository profileRepository;
    private final ProfileMembershipRepository membershipRepository;
    private final ProfileMedicationRepository medicationRepository;
    private final MedicationSourceDocumentRepository documentRepository;
    private final MedicationReviewFlagRepository flagRepository;
    private final CareVisitRepository visitRepository;
    private final FamilyUpdateRepository updateRepository;
    private final FamilyUpdateShareLinkRepository shareLinkRepository;
    private final UserRepository userRepository;
    private final EmailService emailService;
    private final PasswordEncoder passwordEncoder;
    private final SelfCareProfileWriter selfCareProfileWriter;
    private final String uploadDir;

    public CaregiverCoordinationService(
            CareProfileRepository profileRepository,
            ProfileMembershipRepository membershipRepository,
            ProfileMedicationRepository medicationRepository,
            MedicationSourceDocumentRepository documentRepository,
            MedicationReviewFlagRepository flagRepository,
            CareVisitRepository visitRepository,
            FamilyUpdateRepository updateRepository,
            FamilyUpdateShareLinkRepository shareLinkRepository,
            UserRepository userRepository,
            EmailService emailService,
            PasswordEncoder passwordEncoder,
            SelfCareProfileWriter selfCareProfileWriter,
            @Value("${app.file.upload-dir:./uploads}") String uploadDir
    ) {
        this.profileRepository = profileRepository;
        this.membershipRepository = membershipRepository;
        this.medicationRepository = medicationRepository;
        this.documentRepository = documentRepository;
        this.flagRepository = flagRepository;
        this.visitRepository = visitRepository;
        this.updateRepository = updateRepository;
        this.shareLinkRepository = shareLinkRepository;
        this.userRepository = userRepository;
        this.emailService = emailService;
        this.passwordEncoder = passwordEncoder;
        this.selfCareProfileWriter = selfCareProfileWriter;
        this.uploadDir = uploadDir;
    }

    @Transactional
    public Map<String, Object> registerHelperAccount(Map<String, String> request) {
        String username = required(request.get("username"), "username");
        String email = required(request.get("email"), "email").toLowerCase(Locale.ROOT);
        String password = required(request.get("password"), "password");
        String firstName = required(request.get("firstName"), "firstName");
        String lastName = required(request.get("lastName"), "lastName");
        if (userRepository.existsByUsername(username)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Username already exists");
        }
        if (userRepository.existsByEmail(email)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Email already exists");
        }

        User user = new User();
        user.setUsername(username);
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode(password));
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setRole(User.UserRole.PATIENT);
        user.setStatus(User.UserStatus.PENDING_VERIFICATION);
        user.setEmailVerified(false);
        user.setEmailVerificationToken(UUID.randomUUID().toString());
        user.setEmailVerificationExpiry(LocalDateTime.now().plusHours(24));
        user = userRepository.save(user);
        try {
            emailService.sendVerificationEmail(user);
        } catch (RuntimeException ex) {
            log.warn("Helper account {} was created, but the verification email could not be sent: {}", user.getUsername(), ex.getMessage());
        }

        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", user.getId());
        view.put("username", user.getUsername());
        view.put("email", user.getEmail());
        view.put("emailVerified", user.isEmailVerified());
        view.put("message", "Account created. Verify the email address before signing in to accept a family invite.");
        return view;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public List<Map<String, Object>> listProfiles(User user) {
        ensureSelfProfile(user);
        Map<Long, Map<String, Object>> profiles = new LinkedHashMap<>();
        Map<Long, String> roles = new LinkedHashMap<>();
        for (ProfileMembership membership : membershipRepository.findByUserIdAndStatus(user.getId(), "ACTIVE")) {
            roles.merge(membership.getProfileId(), membership.getRole(), CaregiverCoordinationService::strongerRole);
        }
        for (Map.Entry<Long, String> entry : roles.entrySet()) {
            profileRepository.findById(entry.getKey()).ifPresent(profile ->
                    profiles.put(profile.getId(), profileView(profile, entry.getValue())));
        }
        for (CareProfile owned : profileRepository.findByOwnerUserId(user.getId())) {
            profiles.putIfAbsent(owned.getId(), profileView(owned, "OWNER"));
        }
        return new ArrayList<>(profiles.values());
    }

    @Transactional
    public Map<String, Object> createCaredForProfile(User user, Map<String, String> request) {
        String displayName = required(request.get("displayName"), "displayName");
        CareProfile profile = new CareProfile();
        profile.setOwnerUserId(user.getId());
        profile.setKind("CARED_FOR");
        profile.setDisplayName(displayName);
        profile.setRelationship(blankToNull(request.get("relationship")));
        profile.setDateOfBirth(blankToNull(request.get("dateOfBirth")));
        profile.setNotes(blankToNull(request.get("notes")));
        profile = profileRepository.save(profile);

        ProfileMembership membership = new ProfileMembership();
        membership.setProfileId(profile.getId());
        membership.setUserId(user.getId());
        membership.setInviteEmail(user.getEmail());
        membership.setRole("OWNER");
        membership.setStatus("ACTIVE");
        membership.setAcceptedAt(LocalDateTime.now());
        membershipRepository.save(membership);
        return profileView(profile, "OWNER");
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listMembers(User user, Long profileId) {
        requireAccess(user, profileId);
        List<Map<String, Object>> members = new ArrayList<>();
        for (ProfileMembership membership : membershipRepository.findByProfileIdOrderByCreatedAtAsc(profileId)) {
            if ("REVOKED".equals(membership.getStatus())) {
                continue;
            }
            members.add(membershipView(membership));
        }
        return members;
    }

    @Transactional
    public Map<String, Object> inviteHelper(User user, Long profileId, Map<String, String> request) {
        requireManager(user, profileId);
        String email = required(request.get("email"), "email").toLowerCase(Locale.ROOT);
        String role = request.getOrDefault("role", "HELPER").toUpperCase(Locale.ROOT);
        if (!role.equals("CAREGIVER") && !role.equals("HELPER")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Role must be CAREGIVER or HELPER");
        }
        if (email.equalsIgnoreCase(user.getEmail())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You already have access to this profile");
        }
        if (!membershipRepository.findByProfileIdAndInviteEmailIgnoreCaseAndStatusIn(
                profileId, email, List.of("PENDING", "ACTIVE")).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That email already has a pending or active invite");
        }

        ProfileMembership membership = new ProfileMembership();
        membership.setProfileId(profileId);
        membership.setInviteEmail(email);
        membership.setRole(role);
        membership.setStatus("PENDING");
        membership.setInviteToken(newToken());
        membership.setInvitedByUserId(user.getId());
        userRepository.findByEmail(email).ifPresent(existing -> membership.setUserId(existing.getId()));
        membershipRepository.save(membership);
        return membershipView(membership);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> pendingInvites(User user) {
        if (user == null || !user.isEmailVerified()) {
            return List.of();
        }
        List<Map<String, Object>> invites = new ArrayList<>();
        for (ProfileMembership membership : membershipRepository.findByInviteEmailIgnoreCaseAndStatus(user.getEmail(), "PENDING")) {
            Map<String, Object> view = membershipView(membership);
            profileRepository.findById(membership.getProfileId()).ifPresent(profile -> {
                view.put("profileName", profile.getDisplayName());
                view.put("relationship", profile.getRelationship());
            });
            invites.add(view);
        }
        return invites;
    }

    @Transactional
    public Map<String, Object> acceptInvite(User user, String token) {
        requireVerifiedEmail(user);
        ProfileMembership membership = membershipRepository.findByInviteToken(required(token, "token"))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Invite not found"));
        if (!"PENDING".equals(membership.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invite is no longer pending");
        }
        if (!user.getEmail().equalsIgnoreCase(membership.getInviteEmail())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This invite was sent to a different email");
        }
        if (!membershipRepository.findAllByProfileIdAndUserIdAndStatus(membership.getProfileId(), user.getId(), "ACTIVE").isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "You already have access to this profile");
        }
        membership.setUserId(user.getId());
        membership.setStatus("ACTIVE");
        membership.setAcceptedAt(LocalDateTime.now());
        membershipRepository.save(membership);
        CareProfile profile = profileRepository.findById(membership.getProfileId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Profile not found"));
        return profileView(profile, membership.getRole());
    }

    @Transactional
    public void revokeMember(User user, Long profileId, Long membershipId) {
        requireManager(user, profileId);
        ProfileMembership membership = membershipRepository.findById(membershipId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Member not found"));
        if (!Objects.equals(membership.getProfileId(), profileId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Member not found");
        }
        if ("OWNER".equals(membership.getRole())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The profile owner cannot be removed");
        }
        if (!"PENDING".equals(membership.getStatus()) && !"ACTIVE".equals(membership.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "That membership is already revoked");
        }
        membership.setStatus("REVOKED");
        membership.setRevokedAt(LocalDateTime.now());
        membershipRepository.save(membership);
        if (membership.getUserId() != null
                && membershipRepository.findAllByProfileIdAndUserIdAndStatus(profileId, membership.getUserId(), "ACTIVE").isEmpty()) {
            LocalDateTime revokedAt = LocalDateTime.now();
            for (FamilyUpdateShareLink link : shareLinkRepository.findByProfileIdAndCreatedByUserIdAndRevokedAtIsNull(
                    profileId, membership.getUserId())) {
                link.setRevokedAt(revokedAt);
                shareLinkRepository.save(link);
            }
        }
    }

    @Transactional(readOnly = true)
    public Map<String, Object> medicationBoard(User user, Long profileId) {
        requireAccess(user, profileId);
        Map<String, Object> board = new LinkedHashMap<>();
        board.put("medications", medicationRepository.findByProfileIdOrderByNameAsc(profileId).stream().map(this::medicationView).toList());
        board.put("flags", flagRepository.findByProfileIdAndStatusOrderByCreatedAtDesc(profileId, "OPEN").stream().map(this::flagView).toList());
        board.put("documents", documentRepository.findByProfileIdOrderByCreatedAtDesc(profileId).stream().map(this::documentView).toList());
        board.put("disclaimer", MedicationReconciler.DISCLAIMER);
        return board;
    }

    @Transactional
    public Map<String, Object> addMedication(User user, Long profileId, Map<String, String> request) {
        requireAccess(user, profileId);
        ProfileMedication medication = newMedication(
                profileId,
                required(request.get("name"), "name"),
                request.get("dosage"),
                request.get("timing"),
                request.get("prescriber"),
                "MANUAL",
                null,
                "CONFIRMED",
                user.getId()
        );
        medication.setNotes(blankToNull(request.get("notes")));
        medicationRepository.save(medication);
        refreshFlags(profileId);
        return medicationView(medication);
    }

    @Transactional
    public Map<String, Object> updateMedication(User user, Long profileId, Long medicationId, Map<String, String> request) {
        requireAccess(user, profileId);
        ProfileMedication medication = requireMedication(profileId, medicationId);
        if (request.get("name") != null) {
            medication.setName(required(request.get("name"), "name"));
            medication.setNormalizedName(MedicationNameNormalizer.normalize(medication.getName()));
        }
        if (request.containsKey("dosage")) {
            medication.setDosage(blankToNull(request.get("dosage")));
        }
        if (request.containsKey("timing")) {
            medication.setTiming(blankToNull(request.get("timing")));
        }
        if (request.containsKey("prescriber")) {
            medication.setPrescriber(blankToNull(request.get("prescriber")));
        }
        if (request.containsKey("notes")) {
            medication.setNotes(blankToNull(request.get("notes")));
        }
        if (request.get("status") != null) {
            medication.setStatus(request.get("status").toUpperCase(Locale.ROOT));
        }
        medicationRepository.save(medication);
        refreshFlags(profileId);
        return medicationView(medication);
    }

    @Transactional
    public Map<String, Object> confirmMedication(User user, Long profileId, Long medicationId) {
        requireAccess(user, profileId);
        ProfileMedication medication = requireMedication(profileId, medicationId);
        medication.setReviewStatus("CONFIRMED");
        medicationRepository.save(medication);
        return medicationView(medication);
    }

    @Transactional
    public Map<String, Object> uploadDocument(User user, Long profileId, MultipartFile file, String suppliedText) {
        requireAccess(user, profileId);
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A document or photo is required");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Could not read the uploaded file");
        }

        String extracted = suppliedText == null ? "" : suppliedText.trim();
        if (extracted.isEmpty()) {
            extracted = DocumentMedicationParser.extractText(bytes, file.getContentType(), file.getOriginalFilename());
        }

        Path stored = storeFile(profileId, file.getOriginalFilename(), bytes);
        MedicationSourceDocument document = new MedicationSourceDocument();
        document.setProfileId(profileId);
        document.setUploadedByUserId(user.getId());
        document.setOriginalFilename(file.getOriginalFilename() == null ? "upload" : file.getOriginalFilename());
        document.setContentType(file.getContentType());
        document.setStoragePath(stored.toString());
        document.setExtractedText(extracted);

        List<DocumentMedicationParser.ParsedMedication> parsed = DocumentMedicationParser.parse(extracted);
        if (parsed.isEmpty()) {
            document.setParseNote("No medication lines were found. Paste the lines from the document or photo, then upload again or add them by hand.");
        } else {
            document.setParseNote("Added " + parsed.size() + " list entries for caregiver review.");
        }
        document = documentRepository.save(document);

        List<Map<String, Object>> added = new ArrayList<>();
        for (DocumentMedicationParser.ParsedMedication item : parsed) {
            ProfileMedication medication = newMedication(
                    profileId,
                    item.name(),
                    item.dosage(),
                    item.timing(),
                    item.prescriber(),
                    "DOCUMENT",
                    document.getId(),
                    "NEEDS_REVIEW",
                    user.getId()
            );
            medicationRepository.save(medication);
            added.add(medicationView(medication));
        }
        refreshFlags(profileId);

        Map<String, Object> result = documentView(document);
        result.put("addedMedications", added);
        result.put("flags", flagRepository.findByProfileIdAndStatusOrderByCreatedAtDesc(profileId, "OPEN").stream().map(this::flagView).toList());
        return result;
    }

    @Transactional
    public Map<String, Object> resolveFlag(User user, Long profileId, Long flagId, Map<String, String> request) {
        requireAccess(user, profileId);
        MedicationReviewFlag flag = flagRepository.findById(flagId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Flag not found"));
        if (!Objects.equals(flag.getProfileId(), profileId) || !"OPEN".equals(flag.getStatus())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Flag is not open on this profile");
        }
        String action = required(request.get("action"), "action").toUpperCase(Locale.ROOT);
        if ("DISMISS".equals(action)) {
            flag.setStatus("DISMISSED");
            flag.setResolutionNote("Caregiver dismissed this list comparison.");
        } else {
            Long keepId = parseLong(request.get("keepMedicationId"), "keepMedicationId");
            Long otherId = Objects.equals(keepId, flag.getLeftMedicationId())
                    ? flag.getRightMedicationId()
                    : flag.getLeftMedicationId();
            if (!Objects.equals(keepId, flag.getLeftMedicationId()) && !Objects.equals(keepId, flag.getRightMedicationId())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "keepMedicationId must be one of the flagged entries");
            }
            ProfileMedication keep = requireMedication(profileId, keepId);
            ProfileMedication other = requireMedication(profileId, otherId);
            if (!"ACTIVE".equals(keep.getStatus()) || !"ACTIVE".equals(other.getStatus())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Both flagged entries must still be active");
            }
            keep.setReviewStatus("CONFIRMED");
            keep.setStatus("ACTIVE");
            if ("CONFIRM_SAME".equals(action)) {
                other.setStatus("STOPPED");
                other.setReviewStatus("CONFIRMED");
                flag.setStatus("CONFIRMED");
                flag.setResolutionNote("Caregiver confirmed these entries are the same medication.");
            } else if ("CONFIRM_DOSE_CHANGE".equals(action) || "CONFIRM_REPLACEMENT".equals(action)) {
                other.setStatus("REPLACED");
                other.setReplacedById(keep.getId());
                other.setReviewStatus("CONFIRMED");
                flag.setStatus("CONFIRMED");
                flag.setResolutionNote("Caregiver confirmed the kept entry and marked the other as replaced.");
            } else {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown resolution action");
            }
            medicationRepository.save(keep);
            medicationRepository.save(other);
        }
        flag.setResolvedByUserId(user.getId());
        flag.setResolvedAt(LocalDateTime.now());
        flagRepository.save(flag);
        refreshFlags(profileId);
        return flagView(flag);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listVisits(User user, Long profileId) {
        requireAccess(user, profileId);
        return visitRepository.findByProfileIdOrderByScheduledAtAsc(profileId).stream().map(this::visitView).toList();
    }

    @Transactional
    public Map<String, Object> saveVisit(User user, Long profileId, Long visitId, Map<String, String> request) {
        requireAccess(user, profileId);
        CareVisit visit = visitId == null ? new CareVisit() : visitRepository.findById(visitId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Visit not found"));
        if (visit.getId() != null && !Objects.equals(visit.getProfileId(), profileId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Visit not found");
        }
        visit.setProfileId(profileId);
        visit.setTitle(required(request.get("title"), "title"));
        visit.setProviderName(blankToNull(request.get("providerName")));
        visit.setLocation(blankToNull(request.get("location")));
        visit.setScheduledAt(parseDateTime(required(request.get("scheduledAt"), "scheduledAt")));
        visit.setDurationMinutes(request.get("durationMinutes") == null || request.get("durationMinutes").isBlank()
                ? null : Integer.valueOf(request.get("durationMinutes")));
        visit.setReason(blankToNull(request.get("reason")));
        visit.setQuestionsToAsk(blankToNull(request.get("questionsToAsk")));
        visit.setNotes(blankToNull(request.get("notes")));
        visit.setStatus(request.getOrDefault("status", visit.getStatus() == null ? "SCHEDULED" : visit.getStatus()));
        if (visit.getCreatedByUserId() == null) {
            visit.setCreatedByUserId(user.getId());
        }
        return visitView(visitRepository.save(visit));
    }

    @Transactional
    public Map<String, Object> generateVisitPrep(User user, Long profileId, Long visitId) {
        requireAccess(user, profileId);
        CareProfile profile = requireProfile(profileId);
        CareVisit visit = null;
        if (visitId != null) {
            visit = visitRepository.findById(visitId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Visit not found"));
            if (!Objects.equals(visit.getProfileId(), profileId)) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Visit not found");
            }
        }

        List<FamilyUpdateComposer.MedicationLine> confirmed = medicationRepository.findByProfileIdAndStatus(profileId, "ACTIVE")
                .stream()
                .filter(med -> "CONFIRMED".equals(med.getReviewStatus()))
                .map(med -> new FamilyUpdateComposer.MedicationLine(med.getName(), med.getDosage(), med.getTiming(), med.getPrescriber()))
                .toList();
        int waiting = (int) medicationRepository.findByProfileIdOrderByNameAsc(profileId).stream()
                .filter(med -> "ACTIVE".equals(med.getStatus()) && "NEEDS_REVIEW".equals(med.getReviewStatus()))
                .count()
                + (int) flagRepository.countByProfileIdAndStatus(profileId, "OPEN");

        FamilyUpdateComposer.VisitLine visitLine = visit == null ? null : new FamilyUpdateComposer.VisitLine(
                visit.getTitle(),
                visit.getProviderName(),
                visit.getLocation(),
                visit.getScheduledAt(),
                visit.getReason(),
                visit.getQuestionsToAsk()
        );
        FamilyUpdateComposer.UpdateDraft draft = FamilyUpdateComposer.compose(
                profile.getDisplayName(),
                LocalDateTime.now(),
                visitLine,
                confirmed,
                waiting
        );

        FamilyUpdate update = new FamilyUpdate();
        update.setProfileId(profileId);
        update.setVisitId(visitId);
        update.setTitle(draft.title());
        update.setBody(draft.body());
        update.setCreatedByUserId(user.getId());
        return updateView(updateRepository.save(update));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listUpdates(User user, Long profileId) {
        requireAccess(user, profileId);
        return updateRepository.findByProfileIdOrderByCreatedAtDesc(profileId).stream().map(this::updateView).toList();
    }

    @Transactional
    public Map<String, Object> createShareLink(User user, Long profileId, Long updateId) {
        requireManager(user, profileId);
        FamilyUpdate update = requireUpdate(profileId, updateId);
        FamilyUpdateShareLink link = new FamilyUpdateShareLink();
        link.setProfileId(profileId);
        link.setUpdateId(update.getId());
        link.setToken(newToken());
        link.setCreatedByUserId(user.getId());
        link.setExpiresAt(LocalDateTime.now().plusDays(30));
        return shareView(shareLinkRepository.save(link));
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listShareLinks(User user, Long profileId, Long updateId) {
        requireManager(user, profileId);
        requireUpdate(profileId, updateId);
        return shareLinkRepository.findByUpdateIdOrderByCreatedAtDesc(updateId).stream().map(this::shareView).toList();
    }

    @Transactional
    public Map<String, Object> revokeShareLink(User user, Long profileId, Long linkId) {
        requireManager(user, profileId);
        FamilyUpdateShareLink link = shareLinkRepository.findById(linkId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Share link not found"));
        if (!Objects.equals(link.getProfileId(), profileId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Share link not found");
        }
        link.setRevokedAt(LocalDateTime.now());
        return shareView(shareLinkRepository.save(link));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> publicUpdate(String token) {
        FamilyUpdateShareLink link = requireActiveLink(token);
        FamilyUpdate update = updateRepository.findById(link.getUpdateId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Update not found"));
        CareProfile profile = requireProfile(update.getProfileId());
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("title", update.getTitle());
        view.put("body", update.getBody());
        view.put("profileName", profile.getDisplayName());
        view.put("createdAt", update.getCreatedAt());
        view.put("disclaimer", FamilyUpdateComposer.DISCLAIMER);
        return view;
    }

    @Transactional(readOnly = true)
    public byte[] publicPdf(String token) {
        Map<String, Object> update = publicUpdate(token);
        return PlainTextPdf.render(String.valueOf(update.get("title")), String.valueOf(update.get("body")));
    }

    private void ensureSelfProfile(User user) {
        selfCareProfileWriter.createIfMissing(user);
    }

    private void refreshFlags(Long profileId) {
        List<ProfileMedication> medications = medicationRepository.findByProfileIdAndStatus(profileId, "ACTIVE");
        List<MedicationReconciler.MedicationSnapshot> snapshots = medications.stream()
                .map(med -> new MedicationReconciler.MedicationSnapshot(
                        med.getId(), med.getName(), med.getDosage(), med.getTiming(), med.getPrescriber(), med.getSource(), med.getStatus()))
                .toList();
        List<MedicationReconciler.ReviewFlag> found = MedicationReconciler.findFlags(snapshots);
        for (MedicationReviewFlag openFlag : flagRepository.findByProfileIdAndStatusOrderByCreatedAtDesc(profileId, "OPEN")) {
            boolean stillPresent = found.stream().anyMatch(foundFlag ->
                    foundFlag.kind().name().equals(openFlag.getKind())
                            && Objects.equals(foundFlag.leftMedicationId(), openFlag.getLeftMedicationId())
                            && Objects.equals(foundFlag.rightMedicationId(), openFlag.getRightMedicationId()));
            if (!stillPresent) {
                openFlag.setStatus("CLOSED");
                openFlag.setResolutionNote("The compared entries no longer match this review.");
                openFlag.setResolvedAt(LocalDateTime.now());
                flagRepository.save(openFlag);
            }
        }
        for (MedicationReconciler.ReviewFlag foundFlag : found) {
            boolean exists = flagRepository.existsByProfileIdAndKindAndLeftMedicationIdAndRightMedicationIdAndStatusIn(
                    profileId,
                    foundFlag.kind().name(),
                    foundFlag.leftMedicationId(),
                    foundFlag.rightMedicationId(),
                    List.of("OPEN", "DISMISSED", "CONFIRMED")
            );
            if (!exists) {
                MedicationReviewFlag flag = new MedicationReviewFlag();
                flag.setProfileId(profileId);
                flag.setKind(foundFlag.kind().name());
                flag.setLeftMedicationId(foundFlag.leftMedicationId());
                flag.setRightMedicationId(foundFlag.rightMedicationId());
                flag.setSummary(foundFlag.summary());
                flag.setStatus("OPEN");
                flagRepository.save(flag);
            }
        }
    }

    private ProfileMedication newMedication(
            Long profileId,
            String name,
            String dosage,
            String timing,
            String prescriber,
            String source,
            Long documentId,
            String reviewStatus,
            Long userId
    ) {
        ProfileMedication medication = new ProfileMedication();
        medication.setProfileId(profileId);
        medication.setName(name.trim());
        medication.setNormalizedName(MedicationNameNormalizer.normalize(name));
        medication.setDosage(blankToNull(dosage));
        medication.setTiming(blankToNull(timing));
        medication.setPrescriber(blankToNull(prescriber));
        medication.setSource(source);
        medication.setSourceDocumentId(documentId);
        medication.setStatus("ACTIVE");
        medication.setReviewStatus(reviewStatus);
        medication.setCreatedByUserId(userId);
        return medication;
    }

    private Path storeFile(Long profileId, String originalFilename, byte[] bytes) {
        try {
            Path dir = Path.of(uploadDir, "caregiver", String.valueOf(profileId));
            Files.createDirectories(dir);
            String safeName = (originalFilename == null ? "upload" : originalFilename).replaceAll("[^a-zA-Z0-9._-]", "_");
            Path target = dir.resolve(System.currentTimeMillis() + "-" + safeName);
            Files.write(target, bytes);
            return target;
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Could not store the uploaded file");
        }
    }

    private void requireAccess(User user, Long profileId) {
        requireProfile(profileId);
        boolean allowed = !membershipRepository.findAllByProfileIdAndUserIdAndStatus(profileId, user.getId(), "ACTIVE").isEmpty()
                || profileRepository.findById(profileId).map(profile -> Objects.equals(profile.getOwnerUserId(), user.getId())).orElse(false);
        if (!allowed) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to this profile");
        }
    }

    private void requireManager(User user, Long profileId) {
        requireAccess(user, profileId);
        String role = membershipRepository.findAllByProfileIdAndUserIdAndStatus(profileId, user.getId(), "ACTIVE")
                .stream()
                .map(ProfileMembership::getRole)
                .reduce(CaregiverCoordinationService::strongerRole)
                .orElse("OWNER");
        if (!"OWNER".equals(role) && !"CAREGIVER".equals(role)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only an owner or caregiver can manage helpers");
        }
    }

    private static String strongerRole(String left, String right) {
        return roleRank(left) >= roleRank(right) ? left : right;
    }

    private static int roleRank(String role) {
        if ("OWNER".equals(role)) {
            return 3;
        }
        if ("CAREGIVER".equals(role)) {
            return 2;
        }
        if ("HELPER".equals(role)) {
            return 1;
        }
        return 0;
    }

    private CareProfile requireProfile(Long profileId) {
        return profileRepository.findById(profileId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Profile not found"));
    }

    private ProfileMedication requireMedication(Long profileId, Long medicationId) {
        ProfileMedication medication = medicationRepository.findById(medicationId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Medication not found"));
        if (!Objects.equals(medication.getProfileId(), profileId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Medication not found");
        }
        return medication;
    }

    private FamilyUpdate requireUpdate(Long profileId, Long updateId) {
        FamilyUpdate update = updateRepository.findById(updateId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Update not found"));
        if (!Objects.equals(update.getProfileId(), profileId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Update not found");
        }
        return update;
    }

    private FamilyUpdateShareLink requireActiveLink(String token) {
        FamilyUpdateShareLink link = shareLinkRepository.findByToken(token)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This family update link is not available"));
        if (!link.isActive(LocalDateTime.now())) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This family update link is not available");
        }
        return link;
    }

    private Map<String, Object> profileView(CareProfile profile, String role) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", profile.getId());
        view.put("kind", profile.getKind());
        view.put("displayName", profile.getDisplayName());
        view.put("relationship", profile.getRelationship());
        view.put("dateOfBirth", profile.getDateOfBirth());
        view.put("notes", profile.getNotes());
        view.put("role", role);
        return view;
    }

    private Map<String, Object> membershipView(ProfileMembership membership) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", membership.getId());
        view.put("profileId", membership.getProfileId());
        view.put("email", membership.getInviteEmail());
        view.put("role", membership.getRole());
        view.put("status", membership.getStatus());
        view.put("inviteToken", "PENDING".equals(membership.getStatus()) ? membership.getInviteToken() : null);
        view.put("acceptedAt", membership.getAcceptedAt());
        return view;
    }

    private Map<String, Object> medicationView(ProfileMedication medication) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", medication.getId());
        view.put("name", medication.getName());
        view.put("dosage", medication.getDosage());
        view.put("timing", medication.getTiming());
        view.put("prescriber", medication.getPrescriber());
        view.put("source", medication.getSource());
        view.put("sourceDocumentId", medication.getSourceDocumentId());
        view.put("status", medication.getStatus());
        view.put("reviewStatus", medication.getReviewStatus());
        view.put("replacedById", medication.getReplacedById());
        view.put("notes", medication.getNotes());
        return view;
    }

    private Map<String, Object> flagView(MedicationReviewFlag flag) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", flag.getId());
        view.put("kind", flag.getKind());
        view.put("leftMedicationId", flag.getLeftMedicationId());
        view.put("rightMedicationId", flag.getRightMedicationId());
        view.put("summary", flag.getSummary());
        view.put("status", flag.getStatus());
        view.put("resolutionNote", flag.getResolutionNote());
        return view;
    }

    private Map<String, Object> documentView(MedicationSourceDocument document) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", document.getId());
        view.put("originalFilename", document.getOriginalFilename());
        view.put("contentType", document.getContentType());
        view.put("parseNote", document.getParseNote());
        view.put("createdAt", document.getCreatedAt());
        return view;
    }

    private Map<String, Object> visitView(CareVisit visit) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", visit.getId());
        view.put("title", visit.getTitle());
        view.put("providerName", visit.getProviderName());
        view.put("location", visit.getLocation());
        view.put("scheduledAt", visit.getScheduledAt());
        view.put("durationMinutes", visit.getDurationMinutes());
        view.put("reason", visit.getReason());
        view.put("questionsToAsk", visit.getQuestionsToAsk());
        view.put("notes", visit.getNotes());
        view.put("status", visit.getStatus());
        return view;
    }

    private Map<String, Object> updateView(FamilyUpdate update) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", update.getId());
        view.put("visitId", update.getVisitId());
        view.put("title", update.getTitle());
        view.put("body", update.getBody());
        view.put("createdAt", update.getCreatedAt());
        view.put("disclaimer", FamilyUpdateComposer.DISCLAIMER);
        return view;
    }

    private Map<String, Object> shareView(FamilyUpdateShareLink link) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", link.getId());
        view.put("updateId", link.getUpdateId());
        view.put("token", link.getToken());
        view.put("path", "/family-update/" + link.getToken());
        view.put("expiresAt", link.getExpiresAt());
        view.put("revokedAt", link.getRevokedAt());
        view.put("active", link.isActive(LocalDateTime.now()));
        return view;
    }

    private static void requireVerifiedEmail(User user) {
        if (user == null || !user.isEmailVerified()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Verify your email before viewing or accepting family invites");
        }
    }

    private static String newToken() {
        byte[] bytes = new byte[24];
        RANDOM.nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    private static String required(String value, String field) {
        if (value == null || value.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, field + " is required");
        }
        return value.trim();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static Long parseLong(String value, String field) {
        try {
            return Long.valueOf(required(value, field));
        } catch (NumberFormatException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, field + " must be a number");
        }
    }

    private static LocalDateTime parseDateTime(String value) {
        try {
            return LocalDateTime.parse(value);
        } catch (Exception e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "scheduledAt must be an ISO local date-time");
        }
    }
}
