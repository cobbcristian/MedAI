package com.aitelemedicine.telemedicine.caregiver;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface CareVisitRepository extends JpaRepository<CareVisit, Long> {
    List<CareVisit> findByProfileIdOrderByScheduledAtAsc(Long profileId);
}
