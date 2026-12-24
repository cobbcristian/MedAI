package com.aitelemedicine.telemedicine.repository;

import com.aitelemedicine.telemedicine.model.ReferralCode;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ReferralCodeRepository extends JpaRepository<ReferralCode, Long> {
    
    Optional<ReferralCode> findByCode(String code);
    
    Optional<ReferralCode> findByCodeAndIsActiveTrue(String code);
    
    Optional<ReferralCode> findByOwnerEmail(String ownerEmail);
    
    List<ReferralCode> findByOwnerPatientId(Long patientId);
    
    boolean existsByCode(String code);
}
