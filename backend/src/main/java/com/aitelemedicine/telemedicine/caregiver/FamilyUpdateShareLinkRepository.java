package com.aitelemedicine.telemedicine.caregiver;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface FamilyUpdateShareLinkRepository extends JpaRepository<FamilyUpdateShareLink, Long> {
    Optional<FamilyUpdateShareLink> findByToken(String token);

    List<FamilyUpdateShareLink> findByUpdateIdOrderByCreatedAtDesc(Long updateId);

    List<FamilyUpdateShareLink> findByProfileIdAndCreatedByUserIdAndRevokedAtIsNull(Long profileId, Long createdByUserId);
}
