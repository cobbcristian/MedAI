package com.aitelemedicine.telemedicine.caregiver;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface MedicationReviewFlagRepository extends JpaRepository<MedicationReviewFlag, Long> {
    List<MedicationReviewFlag> findByProfileIdAndStatusOrderByCreatedAtDesc(Long profileId, String status);

    Optional<MedicationReviewFlag> findByProfileIdAndKindAndLeftMedicationIdAndRightMedicationIdAndStatus(
            Long profileId, String kind, Long leftMedicationId, Long rightMedicationId, String status);

    boolean existsByProfileIdAndKindAndLeftMedicationIdAndRightMedicationIdAndStatusIn(
            Long profileId, String kind, Long leftMedicationId, Long rightMedicationId, List<String> statuses);

    long countByProfileIdAndStatus(Long profileId, String status);
}
