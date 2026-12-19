package com.aitelemedicine.telemedicine.caregiver;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ProfileMedicationRepository extends JpaRepository<ProfileMedication, Long> {
    List<ProfileMedication> findByProfileIdOrderByNameAsc(Long profileId);

    List<ProfileMedication> findByProfileIdAndStatus(Long profileId, String status);
}
