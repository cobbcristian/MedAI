package com.aitelemedicine.telemedicine.repository;

import com.aitelemedicine.telemedicine.model.AsyncRxIntake;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface AsyncRxIntakeRepository extends JpaRepository<AsyncRxIntake, Long> {
    
    Optional<AsyncRxIntake> findByIntakeId(String intakeId);
    
    List<AsyncRxIntake> findByEmail(String email);
    
    List<AsyncRxIntake> findByStatus(AsyncRxIntake.IntakeStatus status);
    
    List<AsyncRxIntake> findByCategory(AsyncRxIntake.IntakeCategory category);
    
    List<AsyncRxIntake> findByStatusOrderByCreatedAtDesc(AsyncRxIntake.IntakeStatus status);
    
    List<AsyncRxIntake> findByEmailAndStatusIn(String email, List<AsyncRxIntake.IntakeStatus> statuses);
    
    long countByReferralCodeUsed(String referralCode);
}
