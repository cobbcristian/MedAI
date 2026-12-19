package com.aitelemedicine.telemedicine.caregiver;

import com.aitelemedicine.telemedicine.model.User;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
public class SelfCareProfileWriter {

    private final CareProfileRepository profileRepository;
    private final ProfileMembershipRepository membershipRepository;

    public SelfCareProfileWriter(
            CareProfileRepository profileRepository,
            ProfileMembershipRepository membershipRepository
    ) {
        this.profileRepository = profileRepository;
        this.membershipRepository = membershipRepository;
    }

    @Transactional
    public void createIfMissing(User user) {
        if (profileRepository.findBySelfOwnerId(user.getId()).isPresent()
                || profileRepository.findByOwnerUserIdAndKind(user.getId(), "SELF").isPresent()) {
            return;
        }
        CareProfile profile = new CareProfile();
        profile.setOwnerUserId(user.getId());
        profile.setSelfOwnerId(user.getId());
        profile.setKind("SELF");
        profile.setDisplayName((user.getFirstName() + " " + user.getLastName()).trim());
        profile.setRelationship("Self");
        profile.setDateOfBirth(user.getDateOfBirth());
        try {
            profile = profileRepository.saveAndFlush(profile);
        } catch (DataIntegrityViolationException ex) {
            return;
        }

        ProfileMembership membership = new ProfileMembership();
        membership.setProfileId(profile.getId());
        membership.setUserId(user.getId());
        membership.setInviteEmail(user.getEmail());
        membership.setRole("OWNER");
        membership.setStatus("ACTIVE");
        membership.setAcceptedAt(LocalDateTime.now());
        membershipRepository.save(membership);
    }
}
