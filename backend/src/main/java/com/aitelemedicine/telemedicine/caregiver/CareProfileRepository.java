package com.aitelemedicine.telemedicine.caregiver;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface CareProfileRepository extends JpaRepository<CareProfile, Long> {
    Optional<CareProfile> findByOwnerUserIdAndKind(Long ownerUserId, String kind);

    Optional<CareProfile> findBySelfOwnerId(Long selfOwnerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM CareProfile p WHERE p.selfOwnerId = :selfOwnerId")
    Optional<CareProfile> findBySelfOwnerIdForUpdate(@Param("selfOwnerId") Long selfOwnerId);

    List<CareProfile> findByOwnerUserId(Long ownerUserId);
}
