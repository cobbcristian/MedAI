package com.aitelemedicine.telemedicine.caregiver;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface FamilyUpdateRepository extends JpaRepository<FamilyUpdate, Long> {
    List<FamilyUpdate> findByProfileIdOrderByCreatedAtDesc(Long profileId);
}
