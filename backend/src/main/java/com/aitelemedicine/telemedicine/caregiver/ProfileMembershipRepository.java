package com.aitelemedicine.telemedicine.caregiver;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ProfileMembershipRepository extends JpaRepository<ProfileMembership, Long> {
    List<ProfileMembership> findByUserIdAndStatus(Long userId, String status);

    List<ProfileMembership> findByProfileIdOrderByCreatedAtAsc(Long profileId);

    Optional<ProfileMembership> findByProfileIdAndUserIdAndStatus(Long profileId, Long userId, String status);

    List<ProfileMembership> findAllByProfileIdAndUserIdAndStatus(Long profileId, Long userId, String status);

    List<ProfileMembership> findByProfileIdAndInviteEmailIgnoreCaseAndStatusIn(
            Long profileId, String inviteEmail, List<String> statuses);

    Optional<ProfileMembership> findByInviteToken(String inviteToken);

    List<ProfileMembership> findByInviteEmailIgnoreCaseAndStatus(String inviteEmail, String status);
}
