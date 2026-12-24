package com.aitelemedicine.telemedicine.repository;

import com.aitelemedicine.telemedicine.model.MedAIPassSubscription;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface MedAIPassSubscriptionRepository extends JpaRepository<MedAIPassSubscription, Long> {
    
    Optional<MedAIPassSubscription> findByEmail(String email);
    
    Optional<MedAIPassSubscription> findByEmailAndStatusIn(String email, List<MedAIPassSubscription.SubscriptionStatus> statuses);
    
    Optional<MedAIPassSubscription> findByStripeSubscriptionId(String stripeSubscriptionId);
    
    List<MedAIPassSubscription> findByStatus(MedAIPassSubscription.SubscriptionStatus status);
    
    boolean existsByEmailAndStatusIn(String email, List<MedAIPassSubscription.SubscriptionStatus> statuses);
}
