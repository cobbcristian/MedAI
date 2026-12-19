package com.aitelemedicine.telemedicine.caregiver;

import com.aitelemedicine.telemedicine.model.User;
import com.aitelemedicine.telemedicine.repository.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
public class SelfCareProfileWriter {

    private final CareProfileRepository profileRepository;
    private final ProfileMembershipRepository membershipRepository;
    private final UserRepository userRepository;

    public SelfCareProfileWriter(
            CareProfileRepository profileRepository,
            ProfileMembershipRepository membershipRepository,
            UserRepository userRepository
    ) {
        this.profileRepository = profileRepository;
        this.membershipRepository = membershipRepository;
        this.userRepository = userRepository;
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void createIfMissing(User user) {
        userRepository.findByIdForUpdate(user.getId()).orElseThrow();
        if (profileRepository.findBySelfOwnerIdForUpdate(user.getId()).isPresent()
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
        profile = profileRepository.saveAndFlush(profile);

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
