package com.aitelemedicine.telemedicine.repository;

import com.aitelemedicine.telemedicine.model.Prescription;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface PrescriptionRepository extends JpaRepository<Prescription, Long> {

    List<Prescription> findByPatientIdOrderByCreatedAtDesc(Long patientId);

    List<Prescription> findByDoctorIdOrderByCreatedAtDesc(Long doctorId);

    List<Prescription> findByStatus(Prescription.PrescriptionStatus status);

    long countByStatus(Prescription.PrescriptionStatus status);
}
