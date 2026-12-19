package com.aitelemedicine.telemedicine.caregiver;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CareProfileRepository extends JpaRepository<CareProfile, Long> {
    Optional<CareProfile> findByOwnerUserIdAndKind(Long ownerUserId, String kind);

    Optional<CareProfile> findBySelfOwnerId(Long selfOwnerId);

    List<CareProfile> findByOwnerUserId(Long ownerUserId);
}
