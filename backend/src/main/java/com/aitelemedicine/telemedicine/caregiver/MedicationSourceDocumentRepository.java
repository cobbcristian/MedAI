package com.aitelemedicine.telemedicine.caregiver;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MedicationSourceDocumentRepository extends JpaRepository<MedicationSourceDocument, Long> {
    List<MedicationSourceDocument> findByProfileIdOrderByCreatedAtDesc(Long profileId);
}
